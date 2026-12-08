import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, env, paths } from '../config.ts'
import { all, now, one, run } from '../store/db.ts'
import { requireCheckout } from '../catalogue/schema.ts'
import { findRows } from '../library.ts'
import { getDraft, markExported } from '../research/drafts.ts'
import { checkAgainstSchema, conflictingEdits, missingReferences, planDraft, type Plan, type RowOp } from '../sql/plan.ts'
import { renderFile, renderUp } from '../sql/emit.ts'
import { publishedParts, settleSharedParts } from '../sql/shared-parts.ts'
import { sh, startTestDb, stopTestDb, testPsql, DockerProblem } from './docker.ts'
import { publishImages, type SiteImage } from './site-images.ts'
import type { Draft } from '../../shared/draft.ts'

/**
 * Build, test, export. One timestamped dbmate migration from the selected revisions,
 * applied with dbmate on the disposable database on top of the checkout's migrations.
 * Export writes exactly the tested bytes, only after that apply succeeded.
 */

export function sha(text: string | Buffer): string {
  return crypto.createHash('sha256').update(text).digest('hex')
}

/** The checkout's migration history: every file name and its bytes. */
export function history(): { files: string[]; hash: string } {
  const { migrations } = requireCheckout()
  const files = fs.readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()
  const h = crypto.createHash('sha256')
  for (const f of files) {
    h.update(f)
    h.update(fs.readFileSync(path.join(migrations, f)))
  }
  return { files, hash: h.digest('hex') }
}

export type Entry = { candidateId: string; revision: number; data: Draft; name: string; image: string | null }

/** The approved revision of each queued candidate that is selected. */
export function selectedEntries(onlySelected = true, only?: string): Entry[] {
  const rows = only
    ? all<{ candidate_id: string; revision: number; selected: number }>('SELECT candidate_id, revision, selected FROM queue WHERE candidate_id = ?', only)
    : all<{ candidate_id: string; revision: number; selected: number }>('SELECT candidate_id, revision, selected FROM queue ORDER BY added_at, candidate_id')
  const out: Entry[] = []
  const byId = findRows(rows.filter((r) => !onlySelected || r.selected).map((r) => r.candidate_id))
  for (const r of rows) {
    if (onlySelected && !r.selected) continue
    const draft = getDraft(r.candidate_id)
    if (!draft?.approvedData) continue
    const row = byId.get(r.candidate_id)
    out.push({ candidateId: r.candidate_id, revision: draft.revision, data: draft.approvedData, name: row?.name ?? draft.approvedData.name, image: row?.image ?? null })
  }
  return out.sort((a, b) => a.candidateId.localeCompare(b.candidateId))
}

export function fileSlug(entries: Entry[]): string {
  // Items name the file first, then enemies, places and missions, then published rows.
  const rank = (e: Entry) => ({ item: 0, enemy: 1, location: 2, mission: 3, base: 4 })[e.data.kind] ?? 5
  const ids = [...entries].sort((a, b) => rank(a) - rank(b) || a.data.id.localeCompare(b.data.id)).map((e) => e.data.id.replace(/-/g, '_'))
  if (ids.length === 1) return `bl1_${ids[0]}`
  const joined = `bl1_${ids.join('_')}`
  return joined.length <= 60 ? joined : `bl1_${ids[0]}_and_${ids.length - 1}_more`
}

export type Batch = {
  entries: { candidateId: string; revision: number; name: string; id: string }[]
  plans: Plan[]
  ops: RowOp[]
  up: string
  slug: string
  problems: string[]
  notes: string[]
  alreadyApplied: boolean
  selectionHash: string
}

export async function buildBatch(entries = selectedEntries(), onProgress?: (done: number, total: number, name: string) => void): Promise<Batch> {
  requireCheckout()
  const plans: Plan[] = []
  for (const e of entries) {
    onProgress?.(plans.length, entries.length, e.name)
    plans.push(await planDraft(e.data, { image: e.image, candidateName: e.name }))
  }
  onProgress?.(plans.length, entries.length, 'the references')
  // A part every item of a type shares is described by each item's pages: one version is written.
  const settled = settleSharedParts(plans, await publishedParts(plans))
  const ops = plans.flatMap((p) => p.ops)
  const problems = [...sameIds(entries), ...itemProblems(ops), ...rollProblems(ops), ...checkAgainstSchema(ops), ...conflictingEdits(plans), ...(await missingReferences(plans))]
  return {
    entries: entries.map((e) => ({ candidateId: e.candidateId, revision: e.revision, name: e.name, id: e.data.id })),
    plans,
    ops,
    up: renderUp(ops),
    slug: fileSlug(entries),
    problems,
    notes: [...(settled ? [`${settled} shared part${settled === 1 ? ' was' : 's were'} described differently by different drafts. Each is written once: the value most drafts give, and for a summary the shortest of the most common.`] : []), ...plans.flatMap((p) => p.notes.map((n) => `${p.entry}: ${n}`))],
    alreadyApplied: entries.length > 0 && ops.length === 0,
    selectionHash: sha(JSON.stringify(entries.map((e) => [e.candidateId, e.revision, e.data]))),
  }
}

const blank = (v: unknown) => v === null || v === undefined

/**
 * The card rules catalogue.item_rolls checks (item_rolls_type_check and item_rolls_value_check),
 * so a card that breaks one is a problem before Test rather than a failed test.
 */
export function rollProblems(ops: RowOp[]): string[] {
  const out: string[] = []
  for (const o of ops) {
    if (o.table !== 'item_rolls' || o.kind === 'delete') continue
    const v = o.values
    const need = (cols: string[]) => cols.filter((c) => blank(v[c]))
    const must = (cols: string[]) => cols.filter((c) => !blank(v[c]))
    const t = String(v.item_type_id)
    const missing = t === 'weapon' ? need(['damage', 'accuracy', 'fire_rate']) : t === 'shield' ? need(['capacity', 'recharge_rate']) : t === 'grenade-mod' ? need(['damage']) : []
    const extra = t === 'weapon' ? must(['capacity', 'recharge_rate', 'recharge_delay']) : t === 'shield' ? must(['accuracy', 'fire_rate', 'magazine', 'projectiles', 'multiplier']) : t === 'grenade-mod' ? must(['accuracy', 'fire_rate', 'magazine', 'capacity', 'recharge_rate', 'recharge_delay', 'projectiles', 'multiplier']) : []
    const low = [['level', 0, false], ['damage', 0, false], ['accuracy', 0, true], ['fire_rate', 0, false], ['magazine', 0, false], ['capacity', 0, false], ['recharge_rate', 0, false], ['recharge_delay', 0, true]]
      .filter(([c, min, orEqual]) => !blank(v[c as string]) && (orEqual ? Number(v[c as string]) < (min as number) : Number(v[c as string]) <= (min as number)))
      .map(([c]) => c as string)
    if (!['weapon', 'shield', 'grenade-mod'].includes(t)) out.push(`${v.item_id}: a ${t} has no card row.`)
    if (missing.length) out.push(`${v.item_id}: its ${t} card has no ${missing.join(', ').replace(/_/g, ' ')}. Fix the card on the item page, or clear it.`)
    if (extra.length) out.push(`${v.item_id}: its ${t} card fills ${extra.join(', ').replace(/_/g, ' ')}, which a ${t} card leaves empty.`)
    if (low.length) out.push(`${v.item_id}: its card has ${low.map((c) => `${c.replace(/_/g, ' ')} ${v[c]}`).join(', ')}, which is too low.`)
    if (!blank(v.projectiles) && Number(v.projectiles) < 1) out.push(`${v.item_id}: its card has projectiles ${v.projectiles}, below 1.`)
    if (!blank(v.multiplier) && (blank(v.element_id) || Number(v.multiplier) < 1 || Number(v.multiplier) > 4)) out.push(`${v.item_id}: its card has an element multiplier ${v.multiplier} ${blank(v.element_id) ? 'but no element' : 'outside 1 to 4'}.`)
    // The card's element must be one of the item's elements (item_rolls_element_fkey). Checked when the item is new in this batch.
    const newItem = ops.some((x) => x.table === 'items' && x.kind === 'insert' && x.values.id === v.item_id)
    if (!blank(v.element_id) && newItem && !ops.some((x) => x.table === 'item_elements' && x.kind !== 'delete' && x.values.item_id === v.item_id && x.values.element_id === v.element_id)) out.push(`${v.item_id}: its card shows ${v.element_id}, which is not one of its elements.`)
  }
  return out
}

/**
 * The item rules catalogue.items checks (items_subtype_check, items_character_check,
 * items_projectile_check), so an item that breaks one is a problem before Test.
 */
export function itemProblems(ops: RowOp[]): string[] {
  const out: string[] = []
  for (const o of ops) {
    if (o.table !== 'items' || o.kind === 'delete') continue
    const v = o.values
    const byCharacter = v.item_type_id === 'class-mod' || v.item_type_id === 'artifact'
    if (byCharacter && !blank(v.subtype_id)) out.push(`${v.id}: a ${v.item_type_id} has no subtype, but this one has ${v.subtype_id}.`)
    if (!byCharacter && blank(v.subtype_id)) out.push(`${v.id}: a ${v.item_type_id} needs a subtype. Choose one on the item page.`)
    if (byCharacter && blank(v.character_id)) out.push(`${v.id}: a ${v.item_type_id} needs its character.`)
    if (!byCharacter && !blank(v.character_id)) out.push(`${v.id}: a ${v.item_type_id} has no character, but this one has ${v.character_id}.`)
    const pmin = v.projectile_min, pmax = v.projectile_max
    if (!(blank(pmin) && blank(pmax)) && !(v.item_type_id === 'weapon' && !blank(pmin) && !blank(pmax) && Number(pmax) >= Number(pmin) && Number(pmin) >= 1)) out.push(`${v.id}: its projectile spread ${pmin ?? '–'} to ${pmax ?? '–'} is not allowed (weapons only, both set, at least 1, lowest first).`)
  }
  return out
}

const TABLE_OF: Record<string, string> = { item: 'items', enemy: 'enemies', location: 'locations', mission: 'missions' }

/** Two entries that would write the same row: the second would replace the first, with no error. */
export function sameIds(entries: Entry[]): string[] {
  const by = new Map<string, Entry[]>()
  for (const e of entries) {
    const table = TABLE_OF[e.data.kind]
    if (!table) continue
    const k = `${table}:${e.data.id}`
    by.set(k, [...(by.get(k) ?? []), e])
  }
  return [...by.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([k, list]) => `${list.map((e) => e.name).join(' and ')} ${list.length === 2 ? 'both use' : 'all use'} the id ${k.split(':')[1]} in catalogue.${k.split(':')[0]}, so only one row would be written. Write draft again on them so each gets its own id.`)
}

/** The preview of one entry: exactly its contribution to the batch. */
export async function previewEntry(candidateId: string): Promise<{ sql: string; statements: number; notes: string[] }> {
  const entry = selectedEntries(false, candidateId)[0]
  if (!entry) throw new Error('That entry is not in the queue.')
  const plan = await planDraft(entry.data, { image: entry.image, candidateName: entry.name })
  return { sql: renderUp(plan.ops), statements: plan.ops.length, notes: plan.notes }
}

function timestamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`
}

export function renderBatchFile(batch: Batch, fileName: string): string {
  return renderFile(batch.ops, [
    fileName,
    'Generated by Claptrapedia Workshop from approved revisions:',
    ...batch.entries.map((e) => `  ${e.id} (revision ${e.revision})`),
    ...batch.notes.map((n) => `note: ${n}`),
  ])
}

export type TestRecord = { id: number; fileName: string; sql: string; sqlHash: string; historyHash: string; selection: string; ok: boolean; output: string; at: string }

export function latestTest(): TestRecord | null {
  const r = one<{ id: number; file_name: string; sql: string; sql_hash: string; history_hash: string; selection: string; ok: number; output: string; at: string }>('SELECT * FROM migration_tests ORDER BY id DESC LIMIT 1')
  return r ? { id: r.id, fileName: r.file_name, sql: r.sql, sqlHash: r.sql_hash, historyHash: r.history_hash, selection: r.selection, ok: r.ok === 1, output: r.output, at: r.at } : null
}

function dbmateBin(): string {
  const local = path.join(ROOT, 'node_modules/.bin/dbmate')
  if (fs.existsSync(local)) return local
  return 'dbmate'
}

/** Applies one candidate file with dbmate on 5433, on top of a copy of the checkout's migrations, then rolls it back. */
export async function dbmateTest(fileName: string, sql: string, ops: RowOp[], onStep?: (label: string) => void): Promise<{ ok: boolean; output: string }> {
  const { dir, migrations } = requireCheckout()
  const hist = history()
  const tmp = path.join(paths().tmp, `migrations-${Date.now()}`)
  fs.mkdirSync(tmp, { recursive: true })
  for (const f of hist.files) fs.copyFileSync(path.join(migrations, f), path.join(tmp, f))
  fs.writeFileSync(path.join(tmp, fileName), sql)
  let ok = false
  const log: string[] = [`File: ${fileName}`, `History: ${hist.files.length} migrations in ${migrations}`, '']
  try {
    onStep?.('Testing the migration: starting the test database on 127.0.0.1:5433')
    const url = await startTestDb(dir)
    onStep?.(`Testing the migration: applying ${hist.files.length + 1} migrations with dbmate`)
    const out = await sh(dbmateBin(), ['--url', url, '--migrations-dir', tmp, '--no-dump-schema', 'migrate'], { timeoutMs: 300_000 })
    log.push('$ dbmate --url postgres://…@127.0.0.1:5433/… --migrations-dir <copy> --no-dump-schema migrate', out.stdout.trim(), out.stderr.trim())
    ok = out.code === 0
    if (ok) {
      onStep?.('Testing the migration: counting the rows it wrote')
      log.push('', 'Rows in the test database for the entries in this file:')
      const counts = new Map<string, Set<string>>()
      for (const op of ops) {
        const keyCol = op.key[0]!
        const set = counts.get(`${op.table}.${keyCol}`) ?? new Set()
        set.add(String(op.values[keyCol]))
        counts.set(`${op.table}.${keyCol}`, set)
      }
      const q = [...counts].map(([tk, ids]) => {
        const [table, col] = tk.split('.')
        return `SELECT '${table}', COUNT(*) FROM catalogue.${table} WHERE ${col === 'position' ? '"position"' : col} IN (${[...ids].map((i) => `'${i.replace(/'/g, "''")}'`).join(', ')});`
      })
      if (q.length) {
        const res = await testPsql(q.join('\n'))
        log.push(res.stdout.trim() || res.stderr.trim())
      }
      log.push('', `Changes: ${ops.filter((o) => o.kind === 'insert').length} inserted rows, ${ops.filter((o) => o.kind === 'update').length} updated rows, ${ops.filter((o) => o.kind === 'delete').length} removed rows.`)
      const rollback = await sh(dbmateBin(), ['--url', url, '--migrations-dir', tmp, '--no-dump-schema', 'rollback'], { timeoutMs: 120_000 })
      log.push('', '$ dbmate rollback (checks the down section)', rollback.stdout.trim(), rollback.stderr.trim())
      if (rollback.code !== 0) {
        ok = false
        log.push('The down section failed, so the file cannot be exported.')
      }
    }
  } catch (error) {
    log.push(error instanceof DockerProblem ? `${error.message}\n${error.detail}` : String((error as Error).stack ?? error))
    ok = false
  } finally {
    await stopTestDb()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  return { ok, output: log.join('\n') }
}

/** Tests the queue's selection: builds the file, applies it on 5433 and records the result. */
export async function testMigration(onStep?: (label: string) => void): Promise<TestRecord> {
  requireCheckout()
  const batch = await buildBatch(selectedEntries(), (done, total, name) => onStep?.(done < total ? `Testing the migration: working out the SQL for ${name} (${done + 1} of ${total})` : 'Testing the migration: checking the references'))
  if (!batch.entries.length) throw new Error('Nothing is selected in the queue.')
  if (batch.alreadyApplied) throw new Error('Already applied: the selected revisions change nothing that is not already in the catalogue.')
  if (batch.problems.length) throw new Error(`The batch has problems:\n${batch.problems.join('\n')}`)
  const hist = history()
  const fileName = `${timestamp()}_DATA_${batch.slug}.sql`
  const sql = renderBatchFile(batch, fileName)
  const result = await dbmateTest(fileName, sql, batch.ops, onStep)
  run('INSERT INTO migration_tests (sql_hash, history_hash, selection, ok, output, file_name, sql, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', sha(sql), hist.hash, batch.selectionHash, result.ok ? 1 : 0, result.output, fileName, sql, now())
  return latestTest()!
}

export function newTimestamp(): string {
  return timestamp()
}

export type ExportState = { ready: boolean; reason: string | null; test: TestRecord | null; destination: string; existing: string | null }

/** Whether Export may run: a successful test of the same selection, SQL and history, and no clash. */
/*
 * The Queue screen's batch check plans every selected entry against the catalogue, which takes a
 * while for a big queue. Requests that arrive while one is being worked out for the same queue
 * share it, rather than each starting another.
 */
let shared: { key: string; promise: Promise<Batch> } | null = null

function queueKey(): string {
  return JSON.stringify(all('SELECT candidate_id, revision, selected FROM queue ORDER BY candidate_id'))
}

/** Whether the batch for the queue as it is now is already being worked out. */
export function sharedBatchRunning(): boolean {
  return !!shared && shared.key === queueKey()
}

export function sharedBatch(onProgress?: (done: number, total: number, name: string) => void): Promise<Batch> {
  const key = queueKey()
  if (shared && shared.key === key) return shared.promise
  const mine = { key, promise: null as unknown as Promise<Batch> }
  mine.promise = (async () => {
    try {
      return await buildBatch(selectedEntries(), onProgress)
    } finally {
      // Cleared before anyone sees the result, so a request after this one checks again.
      if (shared === mine) shared = null
    }
  })()
  shared = mine
  return mine.promise
}

export async function exportState(prebuilt?: Batch): Promise<ExportState> {
  const status = requireCheckout()
  const test = latestTest()
  const batch = prebuilt ?? (await buildBatch())
  const destination = status.migrations
  if (!batch.entries.length) return { ready: false, reason: 'Nothing is selected in the queue.', test, destination, existing: null }
  if (batch.alreadyApplied) return { ready: false, reason: 'Already applied. The selected revisions change nothing in the catalogue.', test, destination, existing: null }
  const existing = fs.readdirSync(destination).find((f) => f.endsWith(`_DATA_${batch.slug}.sql`)) ?? null
  if (existing) return { ready: false, reason: `${existing} is already in db/migrations. Export stays off while it is there.`, test, destination, existing }
  if (!test) return { ready: false, reason: 'Test the migration first.', test, destination, existing }
  if (!test.ok) return { ready: false, reason: 'The last test failed. Fix the entry and test again.', test, destination, existing }
  if (test.selection !== batch.selectionHash) return { ready: false, reason: 'The selected revisions changed after the test. Test again.', test, destination, existing }
  if (test.historyHash !== history().hash) return { ready: false, reason: 'The migration history in the checkout changed after the test. Test again.', test, destination, existing }
  const regenerated = renderBatchFile(batch, test.fileName)
  if (sha(regenerated) !== test.sqlHash) return { ready: false, reason: 'The generated SQL changed after the test (the catalogue or the schema moved). Test again.', test, destination, existing }
  return { ready: true, reason: null, test, destination, existing }
}

export type ExportResult = { file: string; path: string; images: SiteImage[]; entries: string[] }

export async function exportMigration(): Promise<ExportResult> {
  const state = await exportState()
  if (!state.ready || !state.test) throw new Error(state.reason ?? 'Export is not ready.')
  const test = state.test
  const dest = path.join(state.destination, test.fileName)
  const version = test.fileName.split('_')[0]!
  const clash = fs.readdirSync(state.destination).find((f) => f.startsWith(`${version}_`))
  if (clash || fs.existsSync(dest)) throw new Error(`A migration with version ${version} is already in db/migrations (${clash ?? test.fileName}).`)
  fs.writeFileSync(dest, test.sql, { flag: 'wx' })
  const batch = await buildBatch()
  const images = await publishImages(batch.ops)
  for (const e of batch.entries) {
    markExported(e.candidateId, e.revision, test.fileName)
    run('DELETE FROM queue WHERE candidate_id = ?', e.candidateId)
  }
  run('INSERT INTO exports (file, path, sql_hash, selection, kind, images, at) VALUES (?, ?, ?, ?, ?, ?, ?)', test.fileName, dest, test.sqlHash, JSON.stringify(batch.entries), 'export', JSON.stringify(images), now())
  return { file: test.fileName, path: dest, images, entries: batch.entries.map((e) => e.name) }
}

/** Apply locally: the checkout's own `pnpm migrate` against 5432, only when the operator clicks it. */
export async function applyLocally(): Promise<{ ok: boolean; output: string }> {
  const { dir } = requireCheckout()
  const url = new URL(env().databaseUrl)
  if (!url.searchParams.has('sslmode')) url.searchParams.set('sslmode', 'disable')
  const out = await sh('pnpm', ['migrate'], { cwd: dir, timeoutMs: 300_000, env: { DATABASE_URL: url.toString() } })
  return { ok: out.code === 0, output: `$ pnpm migrate (in ${dir})\n${out.stdout}\n${out.stderr}`.trim() }
}

export function exportsList(): { file: string; path: string; at: string; entries: { name: string; id: string; revision: number }[]; images: unknown; exists: boolean }[] {
  return all<{ file: string; path: string; at: string; selection: string; images: string | null }>('SELECT file, path, at, selection, images FROM exports ORDER BY id DESC').map((r) => ({
    file: r.file,
    path: r.path,
    at: r.at,
    entries: JSON.parse(r.selection),
    images: r.images ? JSON.parse(r.images) : [],
    exists: fs.existsSync(r.path),
  }))
}
