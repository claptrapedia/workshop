import fs from 'node:fs'
import path from 'node:path'
import { requireCheckout } from '../catalogue/schema.ts'
import { findRow } from '../library.ts'
import { approveDraft, getDraft, markExported } from '../research/drafts.ts'
import { buildBatch, dbmateTest, newTimestamp, renderBatchFile, sha, type Entry } from './pipeline.ts'
import { now, run } from '../store/db.ts'
import { imagesDetail, imagesSummary, publishImages } from './site-images.ts'
import { log } from '../work.ts'

/**
 * A recapture whose facts changed: the new revision of an exported item is approved,
 * built, applied on the disposable database and written as a _DATA_ file only when that
 * apply succeeds. It is not applied to the catalogue database and it is not committed.
 * A difference that is only wording produces no file.
 */
export async function autoMigrate(candidateIds: string[]): Promise<{ file: string | null; ok: boolean }> {
  const { migrations } = requireCheckout()
  const entries: Entry[] = []
  for (const id of candidateIds) {
    const d = getDraft(id)
    if (!d) continue
    const approved = d.status === 'approved' ? d : approveDraft(id)
    const row = findRow(id)
    entries.push({ candidateId: id, revision: approved.revision, data: approved.approvedData ?? approved.data, name: row?.name ?? approved.data.name, image: row?.image ?? null })
  }
  if (!entries.length) return { file: null, ok: false }
  const batch = await buildBatch(entries)
  const names = entries.map((e) => e.name).join(', ')
  if (batch.alreadyApplied) {
    for (const e of entries) markExported(e.candidateId, e.revision, getDraft(e.candidateId)?.exportedFile ?? '')
    log({ level: 'note', action: 'update', message: `${names} · the new capture changed no catalogue value that is not already published. No migration file.` })
    return { file: null, ok: true }
  }
  if (batch.problems.length) {
    log({ level: 'error', action: 'update', message: `${names} · the update migration was not built.`, detail: batch.problems.join('\n') })
    return { file: null, ok: false }
  }
  let slug = `${batch.slug}_update`
  for (let n = 2; fs.readdirSync(migrations).some((f) => f.endsWith(`_DATA_${slug}.sql`)); n++) slug = `${batch.slug}_update_${n}`
  const fileName = `${newTimestamp()}_DATA_${slug}.sql`
  const sql = renderBatchFile(batch, fileName)
  const result = await dbmateTest(fileName, sql, batch.ops)
  if (!result.ok) {
    for (const e of entries) run(`INSERT INTO attention (candidate_id, step, message, detail, at) VALUES (?, 'migration', ?, ?, ?) ON CONFLICT(candidate_id) DO UPDATE SET step = excluded.step, message = excluded.message, detail = excluded.detail, at = excluded.at`, e.candidateId, `${e.name} · the update migration failed its test.`, result.output, now())
    log({ level: 'error', action: 'update', message: `${names} · the update migration failed its test on 127.0.0.1:5433. No file was written.`, detail: result.output })
    return { file: null, ok: false }
  }
  const dest = path.join(migrations, fileName)
  fs.writeFileSync(dest, sql, { flag: 'wx' })
  for (const e of entries) markExported(e.candidateId, e.revision, fileName)
  const images = await publishImages(batch.ops)
  run('INSERT INTO exports (file, path, sql_hash, selection, kind, images, at) VALUES (?, ?, ?, ?, ?, ?, ?)', fileName, dest, sha(sql), JSON.stringify(batch.entries), 'update', JSON.stringify(images), now())
  const models = entries.map((e) => getDraft(e.candidateId)?.proseModel).filter(Boolean).join(', ')
  log({ level: 'success', action: 'update', message: `${names} · facts changed. Tested update written: ${fileName}. Prose by ${models || 'the agent'}.${images.length ? ` ${imagesSummary(images)}` : ''} Not applied and not committed.`, detail: images.length ? `${result.output}\n${imagesDetail(images)}` : result.output })
  return { file: fileName, ok: true }
}
