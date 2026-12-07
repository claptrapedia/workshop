import fs from 'node:fs'
import { HttpError, type Router } from '../http.ts'
import { all, now, one, run } from '../store/db.ts'
import { env } from '../config.ts'
import { checkout } from '../catalogue/schema.ts'
import { catalogueUp } from '../catalogue/db.ts'
import { findRow, findRows } from '../library.ts'
import { getDraft } from '../research/drafts.ts'
import { imagesDetail, imagesSummary } from '../migrate/site-images.ts'
import { applyLocally, exportMigration, exportState, exportsList, history, latestTest, previewEntry, selectedEntries, sharedBatch, sharedBatchRunning, testMigration } from '../migrate/pipeline.ts'
import { CONTAINER, IMAGE } from '../migrate/docker.ts'
import { invalidate, log, task } from '../work.ts'

export function addToQueue(candidateId: string): { name: string; revision: number } {
  const row = findRow(candidateId)
  const draft = getDraft(candidateId)
  if (!row || !draft) throw new HttpError(404, 'There is no draft for that candidate.')
  if (draft.status !== 'approved' || !draft.approvedData) throw new HttpError(409, `${row.name} is not approved. Approve the revision before queueing it.`)
  run(
    `INSERT INTO queue (candidate_id, revision, selected, added_at) VALUES (?, ?, 1, ?)
     ON CONFLICT(candidate_id) DO UPDATE SET revision = excluded.revision, selected = 1`,
    candidateId,
    draft.revision,
    now(),
  )
  return { name: row.name, revision: draft.revision }
}

export function migrateRoutes(router: Router): void {
  router.get('/api/database', async () => {
    const status = checkout()
    const hist = status.ok ? history() : null
    const up = await catalogueUp()
    return {
      checkout: status,
      history: hist ? { count: hist.files.length, last: hist.files[hist.files.length - 1] ?? null } : null,
      catalogue: { url: env().databaseUrl.replace(/:[^:@/]+@/, ':***@'), ...up },
      test: { url: env().testDatabaseUrl.replace(/:[^:@/]+@/, ':***@'), image: IMAGE, container: CONTAINER },
      site: { dir: env().siteDir, ok: !!env().siteDir && fs.existsSync(env().siteDir), img: env().siteDir ? `${env().siteDir}/public/img` : null },
    }
  })

  // The list is quick: no SQL is worked out for it. A row's SQL comes from /api/queue/preview when it is
  // opened, and the batch check (statements, problems, export state) from /api/queue/batch.
  router.get('/api/queue', () => {
    const rows = all<{ candidate_id: string; revision: number; selected: number; added_at: string }>('SELECT * FROM queue ORDER BY added_at')
    const byId = findRows(rows.map((r) => r.candidate_id))
    const entries = rows.map((r) => {
      const row = byId.get(r.candidate_id)
      const draft = getDraft(r.candidate_id)
      return {
        candidateId: r.candidate_id,
        name: row?.name ?? r.candidate_id,
        id: draft?.approvedData?.id ?? null,
        kind: draft?.approvedData?.kind ?? null,
        table: draft?.approvedData?.kind === 'item' ? 'items' : draft?.approvedData?.kind === 'base' ? draft.approvedData.table : `${draft?.approvedData?.kind}s`,
        change: draft?.published ? 'update' : 'insert',
        revision: r.revision,
        selected: r.selected === 1,
        stale: !!draft && draft.revision !== r.revision,
      }
    })
    return { entries, exports: exportsList() }
  })

  router.get('/api/queue/preview', async (ctx) => {
    const id = ctx.query.get('id') ?? ''
    try {
      return { preview: await previewEntry(id), error: null }
    } catch (e) {
      return { preview: null, error: (e as Error).message }
    }
  })

  // The batch check plans every selected entry, so it goes on the bar with its progress. A second
  // request while it is being worked out shares it.
  router.get('/api/queue/batch', async () => {
    try {
      const b = sharedBatchRunning()
        ? await sharedBatch()
        : await task('Checking the queue', (bar) =>
            sharedBatch((done, total, name) => {
              bar.label(done < total ? `Checking the queue: working out the SQL for ${name} (${done + 1} of ${total})` : 'Checking the queue: the references and the export state')
              bar.progress(total ? done / total : null)
            }),
          )
      const state = await exportState(b)
      return { state, batch: { statements: b.ops.length, problems: b.problems, notes: b.notes, slug: b.slug, alreadyApplied: b.alreadyApplied } }
    } catch (e) {
      return { state: { ready: false, reason: (e as Error).message, test: latestTest(), destination: checkout().migrations, existing: null }, batch: null }
    }
  })

  router.post('/api/queue/add', async (ctx) => {
    const { candidateId } = (await ctx.body()) as { candidateId?: string }
    const out = addToQueue(String(candidateId))
    log({ level: 'success', action: 'queue', candidate_id: candidateId, message: `${out.name} revision ${out.revision} added to the migration queue.` })
    invalidate('queue', 'candidate')
    return out
  })

  router.post('/api/queue/select', async (ctx) => {
    const { candidateId, selected } = (await ctx.body()) as { candidateId?: string; selected?: boolean }
    run('UPDATE queue SET selected = ? WHERE candidate_id = ?', selected ? 1 : 0, String(candidateId))
    invalidate('queue')
    return { ok: true }
  })

  router.post('/api/queue/remove', async (ctx) => {
    const { candidateId } = (await ctx.body()) as { candidateId?: string }
    const name = findRow(String(candidateId))?.name ?? candidateId
    run('DELETE FROM queue WHERE candidate_id = ?', String(candidateId))
    log({ level: 'note', action: 'queue', candidate_id: candidateId, message: `${name} taken out of the queue. Its approved revision stays.` })
    invalidate('queue')
    return { ok: true }
  })

  router.post('/api/queue/clear', () => {
    run('DELETE FROM queue')
    log({ level: 'note', action: 'queue', message: 'The queue is empty. Approved revisions stay approved.' })
    invalidate('queue')
    return { ok: true }
  })

  router.post('/api/migration/test', () =>
    task('Testing the migration on 127.0.0.1:5433', async (bar) => {
      try {
        const result = await testMigration((label) => bar.label(label))
        log({
          level: result.ok ? 'success' : 'error',
          action: 'migration',
          message: result.ok ? `Migration test passed: ${result.fileName} applied and rolled back on the test database.` : `Migration test failed for ${result.fileName}. The file is not exported.`,
          detail: result.output,
        })
        if (!result.ok) {
          for (const e of selectedEntries()) {
            run(`INSERT INTO attention (candidate_id, step, message, detail, at) VALUES (?, 'migration', ?, ?, ?) ON CONFLICT(candidate_id) DO UPDATE SET step = excluded.step, message = excluded.message, detail = excluded.detail, at = excluded.at`, e.candidateId, `${e.name} · the migration test failed.`, result.output, now())
          }
        } else {
          run(`DELETE FROM attention WHERE step = 'migration'`)
        }
        invalidate('queue', 'list', 'groups', 'candidate')
        return result
      } catch (error) {
        log({ level: 'error', action: 'migration', message: `The migration was not tested. ${(error as Error).message.split('\n')[0]}`, detail: (error as Error).message })
        throw new HttpError(409, (error as Error).message)
      }
    }),
  )

  router.post('/api/migration/export', () =>
    task('Exporting the tested migration', async () => {
      try {
        const out = await exportMigration()
        log({ level: 'success', action: 'export', message: `${out.entries.join(', ')} exported · ${out.file}. ${imagesSummary(out.images)} Nothing was migrated; commit the file in the database repo.`, detail: `${out.path}\n${imagesDetail(out.images)}` })
        invalidate('queue', 'list', 'groups', 'candidate', 'draft')
        return out
      } catch (error) {
        log({ level: 'error', action: 'export', message: `Export refused. ${(error as Error).message}` })
        throw new HttpError(409, (error as Error).message)
      }
    }),
  )

  router.post('/api/migration/apply-local', () =>
    task('Applying pending migrations to the catalogue database on 127.0.0.1:5432', async () => {
      const out = await applyLocally()
      log({ level: out.ok ? 'success' : 'error', action: 'apply', message: out.ok ? 'Apply locally finished: pnpm migrate applied pending migrations to 127.0.0.1:5432 and refreshed db/schema.sql.' : 'Apply locally failed. The catalogue database is unchanged by the failed statement.', detail: out.output })
      invalidate('queue', 'database', 'preview')
      if (!out.ok) throw new HttpError(500, 'pnpm migrate failed.', out.output)
      return out
    }),
  )

  router.get('/api/migration/latest', () => {
    const t = latestTest()
    return t ? { ...t, sql: t.sql } : null
  })

  router.get('/api/exports', () => exportsList())

  router.get('/api/exports/one', (ctx) => {
    const file = ctx.query.get('file') ?? ''
    const row = one<{ path: string }>('SELECT path FROM exports WHERE file = ?', file)
    if (!row || !fs.existsSync(row.path)) throw new HttpError(404, 'That file is not in db/migrations any more.')
    return { file, sql: fs.readFileSync(row.path, 'utf8') }
  })
}
