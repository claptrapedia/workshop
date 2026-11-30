import fs from 'node:fs'
import path from 'node:path'
import { paths } from '../config.ts'
import { HttpError, MIME, sendFile, type Router } from '../http.ts'
import { metaGet, run } from '../store/db.ts'
import { AGENTS, getAgent, setAgent } from '../agents/choice.ts'
import { ExtractRejected, installExtract, stageZip, storeReady } from '../extract/import.ts'
import { imageList, imageSourceOnDisk, refreshImages } from '../images.ts'
import {
  chooseImage,
  clearTypeCorrection,
  correctType,
  counts,
  deleteCandidate,
  detail,
  groupTree,
  listRows,
  rawRecords,
  removedRows,
  renameCandidate,
  restoreCandidate,
  clearChunkCache,
} from '../library.ts'
import {
  SnapshotRejected,
  acceptsReset,
  cancelSnapshot,
  clearGeneratedWork,
  confirmSnapshot,
  exportSnapshot,
  resetStore,
  stageSnapshot,
} from '../store/snapshot.ts'
import { barState, invalidate, log, readActivity, task } from '../work.ts'
import type { AppState, ExtractInfo } from '../../shared/types.ts'

function requireReady(): void {
  if (!storeReady()) throw new HttpError(409, 'Upload the extract first.')
}

function extractInfo(): ExtractInfo | null {
  if (!storeReady()) return null
  const meta = JSON.parse(metaGet('extract') ?? '{}') as Partial<ExtractInfo>
  const c = counts()
  return {
    name: meta.name ?? '',
    created: meta.created ?? '',
    extractor: meta.extractor ?? '',
    format: meta.format ?? 0,
    status: meta.status ?? '',
    game: meta.game ?? '',
    candidates: c.candidates,
    working: c.working,
    removed: c.removed,
  }
}

async function saveUpload(buf: Buffer, name: string): Promise<string> {
  fs.mkdirSync(paths().tmp, { recursive: true })
  const file = path.join(paths().tmp, `${name}-${Date.now()}.zip`)
  fs.writeFileSync(file, buf)
  return file
}

export function coreRoutes(router: Router): void {
  router.get('/api/state', (): AppState => {
    const ready = storeReady()
    return {
      ready,
      agent: ready ? getAgent() : 'claude',
      extract: extractInfo(),
      bar: barState(),
      recent: readActivity(30).reverse(),
    }
  })

  router.get('/api/agents', () => ({ selected: getAgent(), agents: AGENTS }))
  router.post('/api/agent', async (ctx) => {
    requireReady()
    const { agent } = (await ctx.body()) as { agent?: string }
    const chosen = setAgent(String(agent))
    log({ level: 'note', action: 'agent', message: `The primary agent is now ${AGENTS[chosen].label} (${AGENTS[chosen].modelLabel}, ${AGENTS[chosen].effort}).` })
    invalidate('state')
    return { agent: chosen }
  })

  router.post('/api/upload', async (ctx) => {
    const buf = await ctx.raw(2 * 1024 * 1024 * 1024)
    const fileName = ctx.query.get('name') ?? 'upload.zip'
    return task(`Reading ${fileName}`, async (bar) => {
      const zip = await saveUpload(buf, 'upload')
      try {
        bar.label(`Checking the manifest in ${fileName}`)
        await new Promise((r) => setImmediate(r))
        const staged = stageZip(zip)
        bar.label('Unzipping the extract into the workshop store')
        await new Promise((r) => setImmediate(r))
        bar.label('Building the working set from the extract')
        await new Promise((r) => setImmediate(r))
        const summary = installExtract(staged)
        clearChunkCache()
        const now = counts()
        const manual = now.working - summary.working
        log({
          level: 'success',
          action: 'upload',
          message: `Extract loaded. ${summary.candidates.toLocaleString('en-GB')} candidates, ${now.working.toLocaleString('en-GB')} in the working set, ${summary.removedAutomatically.toLocaleString('en-GB')} moved to Removed by the automatic pass${manual ? `, ${manual > 0 ? '+' : ''}${manual} from your earlier removals and restores` : ''}.`,
        })
        invalidate('state', 'groups', 'list')
        return summary
      } catch (error) {
        const message = error instanceof ExtractRejected ? error.message : `The upload failed: ${(error as Error).message}`
        log({ level: 'error', action: 'upload', message, detail: error instanceof ExtractRejected ? undefined : (error as Error).stack })
        throw new HttpError(error instanceof ExtractRejected ? 400 : 500, message)
      } finally {
        fs.rmSync(zip, { force: true })
      }
    })
  })

  router.get('/api/groups', () => {
    requireReady()
    return groupTree()
  })

  router.get('/api/list', (ctx) => {
    requireReady()
    const rows = listRows({
      group: ctx.query.get('group') ?? undefined,
      q: ctx.query.get('q') ?? undefined,
      status: ctx.query.get('status') ?? undefined,
      removed: ctx.query.get('removed') === '1',
      noImage: ctx.query.get('noImage') === '1',
    })
    return rows
  })

  router.get('/api/removed', () => {
    requireReady()
    return removedRows()
  })

  router.get('/api/candidates/:id', (ctx) => {
    requireReady()
    const d = detail(ctx.params.id!)
    if (!d) throw new HttpError(404, `There is no candidate ${ctx.params.id}.`)
    return d
  })

  router.get('/api/candidates/:id/raw', (ctx) => {
    requireReady()
    return rawRecords(ctx.params.id!)
  })

  router.post('/api/candidates/:id/delete', async (ctx) => {
    requireReady()
    const { reason } = (await ctx.body()) as { reason?: string }
    const row = deleteCandidate(ctx.params.id!, reason)
    log({ level: 'success', action: 'delete', candidate_id: row.id, message: `${row.name} deleted from the working set. Its draft and sources stay stored.` })
    invalidate('groups', 'list', 'candidate', 'state')
    return row
  })

  router.post('/api/candidates/:id/restore', (ctx) => {
    requireReady()
    const row = restoreCandidate(ctx.params.id!)
    log({ level: 'success', action: 'restore', candidate_id: row.id, message: `${row.name} restored to the working set.` })
    invalidate('groups', 'list', 'candidate', 'state')
    return row
  })

  router.post('/api/candidates/:id/type', async (ctx) => {
    requireReady()
    const body = (await ctx.body()) as { itemType?: string; subtype?: string | null; characterId?: string | null; clear?: boolean }
    const row = body.clear
      ? clearTypeCorrection(ctx.params.id!)
      : correctType(ctx.params.id!, { itemType: String(body.itemType ?? ''), subtype: body.subtype ?? null, characterId: body.characterId ?? null })
    log({
      level: 'success',
      action: 'type',
      candidate_id: row.id,
      message: body.clear ? `${row.name} is back in the bucket the extract supports.` : `${row.name} moved to ${row.itemType}${row.subtype ? ` · ${row.subtype}` : ''}${row.characterId ? ` · ${row.characterId}` : ''}.`,
    })
    invalidate('groups', 'list', 'candidate')
    return row
  })

  router.post('/api/candidates/:id/rename', async (ctx) => {
    requireReady()
    const { name } = (await ctx.body()) as { name?: string }
    const current = detail(ctx.params.id!)
    if (!current) throw new HttpError(404, `There is no candidate ${ctx.params.id}.`)
    return task(`Renaming ${current.name}`, async () => {
      await new Promise((r) => setTimeout(r, 150))
      try {
        const row = renameCandidate(ctx.params.id!, String(name ?? ''))
        log({ level: 'success', action: 'rename', candidate_id: row.id, message: `${current.name} renamed to ${row.name}. Slug ${row.slug}.` })
        invalidate('groups', 'list', 'candidate')
        return row
      } catch (error) {
        log({ level: 'error', action: 'rename', candidate_id: current.id, message: `${current.name} was not renamed. ${(error as Error).message}` })
        throw new HttpError(400, (error as Error).message)
      }
    })
  })

  router.post('/api/candidates/:id/image', async (ctx) => {
    requireReady()
    const { path: rel } = (await ctx.body()) as { path?: string | null }
    const row = chooseImage(ctx.params.id!, rel ?? null)
    log({ level: 'success', action: 'image', candidate_id: row.id, message: rel ? `${row.name} now uses ${rel}.` : `${row.name} uses the image that matches its bucket and slug.` })
    invalidate('list', 'candidate')
    return row
  })

  router.get('/api/images', () => imageList())

  router.post('/api/images/refresh', () =>
    task('Reloading the card images', async () => {
      const result = refreshImages()
      const missing = storeReady() ? listRows({ noImage: true }).length : 0
      log({ level: 'success', action: 'images', message: `Card images reloaded. ${result.count} files, ${missing} working items without one.` })
      invalidate('list', 'candidate', 'images')
      return { ...result, missing }
    }),
  )

  router.get('/img/:rel*', (ctx) => {
    // A catalogue path names the site's .webp; the workshop shows the file it came from.
    const file = imageSourceOnDisk(ctx.params.rel!)
    if (!file) throw new HttpError(404, 'No such image.')
    sendFile(ctx.res, file, MIME[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream')
  })

  router.get('/api/activity', () => readActivity().reverse())

  router.post('/api/log', async (ctx) => {
    const { level, message, detail } = (await ctx.body()) as { level?: string; message?: string; detail?: string }
    const lvl = level === 'success' || level === 'warning' || level === 'error' ? level : 'note'
    return log({ level: lvl, action: 'client', message: String(message ?? ''), detail: detail ?? null })
  })

  router.post('/api/candidates/:id/attention/clear', (ctx) => {
    requireReady()
    run('DELETE FROM attention WHERE candidate_id = ?', ctx.params.id!)
    invalidate('groups', 'list', 'candidate')
    return { ok: true }
  })

  router.get('/api/snapshot/export', async (ctx) => {
    requireReady()
    const out = await task('Writing the snapshot zip', async () => {
      await new Promise((r) => setImmediate(r))
      return exportSnapshot()
    })
    log({ level: 'success', action: 'snapshot', message: `Snapshot exported as ${out.fileName}.` })
    ctx.res.writeHead(200, {
      'content-type': 'application/zip',
      'content-length': out.bytes.length,
      'content-disposition': `attachment; filename="${out.fileName}"`,
    })
    ctx.res.end(Buffer.from(out.bytes))
  })

  router.post('/api/snapshot/stage', async (ctx) => {
    requireReady()
    const buf = await ctx.raw(4 * 1024 * 1024 * 1024)
    return task('Checking the snapshot', async () => {
      const zip = await saveUpload(buf, 'snapshot')
      try {
        const staged = stageSnapshot(zip)
        log({ level: 'note', action: 'snapshot', message: `Snapshot from ${staged.created} passed its check. Waiting for confirmation.` })
        return staged
      } catch (error) {
        const message = error instanceof SnapshotRejected ? `Snapshot refused. ${error.message} The current store is unchanged.` : `The snapshot check failed: ${(error as Error).message}`
        log({ level: 'error', action: 'snapshot', message })
        throw new HttpError(400, message)
      } finally {
        fs.rmSync(zip, { force: true })
      }
    })
  })

  router.post('/api/snapshot/confirm', async (ctx) => {
    const { token } = (await ctx.body()) as { token?: string }
    await task('Replacing the workshop store with the snapshot', async () => {
      await confirmSnapshot(String(token))
    })
    log({ level: 'success', action: 'snapshot', message: 'Snapshot imported. The workshop is back to that snapshot. The store it replaced is kept as the previous copy.' })
    invalidate('state', 'groups', 'list', 'candidate')
    return { ok: true }
  })

  router.post('/api/snapshot/cancel', async (ctx) => {
    const { token } = (await ctx.body()) as { token?: string }
    cancelSnapshot(String(token))
    log({ level: 'note', action: 'snapshot', message: 'Snapshot import cancelled. The store is unchanged.' })
    return { ok: true }
  })

  router.post('/api/clear-generated', async () => {
    requireReady()
    const out = await task('Clearing generated work', async () => clearGeneratedWork())
    log({ level: 'success', action: 'clear', message: `Generated work cleared: ${out.drafts} drafts and ${out.queue} queued entries, agent caches and export history. The extract, captures and manual corrections stay.` })
    invalidate('state', 'groups', 'list', 'candidate', 'queue')
    return out
  })

  router.post('/api/reset', async (ctx) => {
    const { text } = (await ctx.body()) as { text?: string }
    if (!acceptsReset(String(text ?? ''))) return { ok: false }
    await task('Resetting the app', async () => resetStore())
    invalidate('state', 'groups', 'list')
    return { ok: true }
  })
}
