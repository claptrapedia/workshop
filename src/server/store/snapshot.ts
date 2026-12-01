import fs from 'node:fs'
import { clearSourceImageFiles } from '../research/source-images.ts'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { unzipSync, zipSync } from 'fflate'
import { paths } from '../config.ts'
import { closeDb, getDb } from './db.ts'
import { manifestProblems } from '../extract/import.ts'
import { execFileSync } from 'node:child_process'
import { clearChunkCache, counts as libraryCounts } from '../library.ts'

/**
 * Snapshots are kept by the app under data/snapshots, outside the store, so reinstating one or
 * resetting the app leaves them. Each is a zip and a small JSON beside it with its name,
 * description and counts, so the list never opens a zip.
 *
 * A snapshot is the whole workshop store as a zip: the unzipped extract, the SQLite store
 * (working set, removals, corrections, drafts, sources, the page library, captures, change
 * signals, the queue, export history, manual names) and activity.jsonl.
 * It is not the app source, the card images, the catalogue database or the previous-store copy.
 */

export const MARKER = 'claptrapedia-workshop-snapshot.json'
export const SNAPSHOT_KIND = 'claptrapedia-workshop-snapshot'
const REQUIRED = ['workshop.sqlite', 'extract/manifest.json', 'activity.jsonl']
const REQUIRED_TABLES = ['candidates', 'corrections', 'drafts', 'sources', 'captures', 'queue', 'exports']

let stopHook: () => Promise<void> = async () => {}
export function setStopHook(fn: () => Promise<void>): void {
  stopHook = fn
}
export async function stopWork(): Promise<void> {
  await stopHook()
}

function addDir(out: Record<string, Uint8Array>, dir: string, base: string): void {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    const rel = base ? `${base}/${entry.name}` : entry.name
    if (entry.isDirectory()) addDir(out, full, rel)
    else out[rel] = new Uint8Array(fs.readFileSync(full))
  }
}

/** The store as a zip. The marker inside carries the name and description, so an exported zip brings them back. */
export function buildSnapshot(label: { name?: string; description?: string } = {}): { created: string; fileName: string; bytes: Uint8Array } {
  const p = paths()
  const tmpDb = path.join(p.tmp, `snapshot-${Date.now()}.sqlite`)
  fs.mkdirSync(p.tmp, { recursive: true })
  getDb().exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`)
  const files: Record<string, Uint8Array> = {}
  addDir(files, p.extract, 'extract')
  files['workshop.sqlite'] = new Uint8Array(fs.readFileSync(tmpDb))
  fs.rmSync(tmpDb, { force: true })
  files['activity.jsonl'] = fs.existsSync(p.activity) ? new Uint8Array(fs.readFileSync(p.activity)) : new Uint8Array()
  const created = new Date().toISOString()
  files[MARKER] = new TextEncoder().encode(
    JSON.stringify({ kind: SNAPSHOT_KIND, version: 1, created, name: label.name ?? null, description: label.description ?? null, parts: Object.keys(files).filter((k) => !k.startsWith('extract/data/')).concat(['extract/data/*']) }, null, 2),
  )
  const stamp = created.replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-')
  return { created, fileName: `claptrapedia-workshop-${stamp}.zip`, bytes: zipSync(files, { level: 1 }) }
}

export function exportSnapshot(): { fileName: string; bytes: Uint8Array } {
  return buildSnapshot()
}

/* ------------------------------------------------------------------ */
/* Snapshots kept by the app                                           */
/* ------------------------------------------------------------------ */

export type SnapshotCounts = { working: number | null; candidates: number; drafts: number; approved: number; exported: number; queued: number; pages: number; library: number; captures: number }
export type SnapshotMeta = {
  id: string
  name: string
  description: string
  created: string
  /** How it got here: made in the app, made automatically before a reinstate, or added from a zip. */
  origin: 'created' | 'auto' | 'imported'
  size: number
  extract: string | null
  counts: SnapshotCounts
  app: { version: string | null; commit: string | null }
}

export function snapshotsDir(): string {
  return path.join(paths().data, 'snapshots')
}

const ID = /^[0-9]{8}-[0-9]{6}-[a-z0-9-]{1,48}$/

function fileOf(id: string, ext: 'zip' | 'json'): string {
  if (!ID.test(id)) throw new SnapshotRejected('That is not a snapshot id.')
  return path.join(snapshotsDir(), `${id}.${ext}`)
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'snapshot'
}

function appInfo(): SnapshotMeta['app'] {
  let version: string | null = null
  let commit: string | null = null
  try {
    version = (JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as { version?: string }).version ?? null
  } catch {
    /* no package.json where we run */
  }
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null
  } catch {
    /* not a git checkout */
  }
  return { version, commit }
}

/** What a store holds, read straight from its SQLite file. */
function storeCounts(db: DatabaseSync, working: number | null): { counts: SnapshotCounts; extract: string | null } {
  const n = (sql: string) => {
    try {
      return Number((db.prepare(sql).get() as { n: number }).n)
    } catch {
      return 0
    }
  }
  let extract: string | null = null
  try {
    const row = db.prepare(`SELECT value FROM meta WHERE key = 'extract'`).get() as { value: string } | undefined
    extract = row ? ((JSON.parse(row.value) as { name?: string }).name ?? null) : null
  } catch {
    /* an older store without the meta row */
  }
  return {
    extract,
    counts: {
      working,
      candidates: n('SELECT COUNT(*) AS n FROM candidates'),
      drafts: n('SELECT COUNT(*) AS n FROM drafts'),
      approved: n(`SELECT COUNT(*) AS n FROM drafts WHERE status = 'approved'`),
      exported: n('SELECT COUNT(*) AS n FROM drafts WHERE exported_revision IS NOT NULL'),
      queued: n('SELECT COUNT(*) AS n FROM queue'),
      pages: n(`SELECT COUNT(*) AS n FROM sources WHERE state = 'active'`),
      library: n('SELECT COUNT(*) AS n FROM library_pages'),
      captures: n('SELECT COUNT(*) AS n FROM captures'),
    },
  }
}

function writeMeta(meta: SnapshotMeta): void {
  fs.writeFileSync(fileOf(meta.id, 'json'), JSON.stringify(meta, null, 2))
}

function newId(created: string, name: string): string {
  const stamp = created.replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-')
  let id = `${stamp}-${slug(name)}`
  for (let i = 2; fs.existsSync(path.join(snapshotsDir(), `${id}.zip`)); i++) id = `${stamp}-${slug(name)}-${i}`
  return id
}

/** Snapshots the store as it is now and keeps it in the app. */
export function createSnapshot(name: string, description = '', origin: 'created' | 'auto' = 'created'): SnapshotMeta {
  const clean = name.trim()
  if (!clean) throw new SnapshotRejected('Give the snapshot a name.')
  const built = buildSnapshot({ name: clean, description: description.trim() })
  fs.mkdirSync(snapshotsDir(), { recursive: true })
  const id = newId(built.created, clean)
  fs.writeFileSync(fileOf(id, 'zip'), built.bytes)
  const { counts, extract } = storeCounts(getDb(), libraryCounts().working)
  const meta: SnapshotMeta = { id, name: clean, description: description.trim(), created: built.created, origin, size: built.bytes.length, extract, counts, app: appInfo() }
  writeMeta(meta)
  return meta
}

/** Every kept snapshot, newest first. */
export function listSnapshots(): SnapshotMeta[] {
  const dir = snapshotsDir()
  if (!fs.existsSync(dir)) return []
  const out: SnapshotMeta[] = []
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json')) continue
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as SnapshotMeta
      if (fs.existsSync(path.join(dir, `${meta.id}.zip`))) out.push(meta)
    } catch {
      /* a half-written file; the next list skips it too */
    }
  }
  return out.sort((a, b) => b.created.localeCompare(a.created))
}

export function getSnapshot(id: string): SnapshotMeta {
  const file = fileOf(id, 'json')
  if (!fs.existsSync(file) || !fs.existsSync(fileOf(id, 'zip'))) throw new SnapshotRejected('That snapshot is not kept any more.')
  return JSON.parse(fs.readFileSync(file, 'utf8')) as SnapshotMeta
}

export function snapshotZip(id: string): { fileName: string; file: string } {
  const meta = getSnapshot(id)
  return { fileName: `claptrapedia-workshop-${meta.id}.zip`, file: fileOf(id, 'zip') }
}

export function deleteSnapshot(id: string): SnapshotMeta {
  const meta = getSnapshot(id)
  fs.rmSync(fileOf(id, 'zip'), { force: true })
  fs.rmSync(fileOf(id, 'json'), { force: true })
  return meta
}

/**
 * Delete all: every kept snapshot, one by one. This and deleteSnapshot are the only code that
 * removes a snapshot; Reset app, reinstate and import never touch data/snapshots.
 */
export function deleteAllSnapshots(confirm: string): number {
  if (confirm !== 'DELETE ALL') throw new SnapshotRejected('Type DELETE ALL to delete every snapshot.')
  const all = listSnapshots()
  for (const meta of all) deleteSnapshot(meta.id)
  return all.length
}

/** Adds a snapshot zip from disk to the kept snapshots, after the same check a reinstate makes. */
export function addSnapshotZip(zipFile: string, fallbackName: string): SnapshotMeta {
  const checked = stageSnapshot(zipFile)
  const entry = staged.get(checked.token)!
  let found: { counts: SnapshotCounts; extract: string | null }
  try {
    const db = new DatabaseSync(path.join(entry.dir, 'workshop.sqlite'), { readOnly: true })
    found = storeCounts(db, null)
    db.close()
  } finally {
    cancelSnapshot(checked.token)
  }
  const marker = (JSON.parse(new TextDecoder().decode(unzipSync(new Uint8Array(fs.readFileSync(zipFile)), { filter: (f) => f.name === MARKER })[MARKER]!)) ?? {}) as { name?: string | null; description?: string | null; created?: string }
  const name = marker.name?.trim() || fallbackName.replace(/\.zip$/i, '') || 'Imported snapshot'
  const created = marker.created || new Date().toISOString()
  fs.mkdirSync(snapshotsDir(), { recursive: true })
  const id = newId(created, name)
  fs.copyFileSync(zipFile, fileOf(id, 'zip'))
  const meta: SnapshotMeta = { id, name, description: marker.description?.trim() ?? '', created, origin: 'imported', size: fs.statSync(fileOf(id, 'zip')).size, extract: found.extract, counts: found.counts, app: { version: null, commit: null } }
  writeMeta(meta)
  return meta
}

/**
 * Reinstate: the store becomes the kept snapshot. With keepCurrent, the store as it is now is
 * snapshotted first, so the reinstate can itself be undone from the list.
 */
export async function reinstateSnapshot(id: string, keepCurrent: boolean): Promise<{ meta: SnapshotMeta; saved: SnapshotMeta | null }> {
  const meta = getSnapshot(id)
  await stopWork()
  const saved = keepCurrent ? createSnapshot(`Before reinstating ${meta.name}`, `The store as it was just before "${meta.name}" was reinstated.`, 'auto') : null
  const staged = stageSnapshot(fileOf(id, 'zip'))
  await confirmSnapshot(staged.token)
  return { meta, saved }
}

export class SnapshotRejected extends Error {}

const staged = new Map<string, { dir: string; created: string }>()

/** Checks a snapshot zip without touching the store. Returns a token to confirm with. */
export function stageSnapshot(zipFile: string): { token: string; created: string } {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(new Uint8Array(fs.readFileSync(zipFile)))
  } catch {
    throw new SnapshotRejected('This file is not a zip archive, so it is not a workshop snapshot.')
  }
  const markerBytes = entries[MARKER]
  if (!markerBytes) throw new SnapshotRejected(`This zip is not a snapshot from this workshop. It has no ${MARKER}.`)
  let marker: { kind?: string; version?: number; created?: string }
  try {
    marker = JSON.parse(new TextDecoder().decode(markerBytes))
  } catch {
    throw new SnapshotRejected(`This zip is not a snapshot from this workshop. ${MARKER} is not JSON.`)
  }
  if (marker.kind !== SNAPSHOT_KIND || marker.version !== 1) throw new SnapshotRejected('This zip is not a snapshot from this workshop. Its marker names a different kind or version.')
  const missing = REQUIRED.filter((name) => !entries[name])
  if (!Object.keys(entries).some((k) => k.startsWith('extract/data/records-'))) missing.push('extract/data/records-*.json')
  if (missing.length) throw new SnapshotRejected(`This snapshot is missing a required part: ${missing.join(', ')}.`)
  for (const name of Object.keys(entries)) {
    if (name.startsWith('/') || name.split('/').includes('..')) throw new SnapshotRejected(`This snapshot has an unsafe path: ${name}.`)
  }
  let manifest: Record<string, unknown>
  try {
    manifest = JSON.parse(new TextDecoder().decode(entries['extract/manifest.json']!))
  } catch {
    throw new SnapshotRejected('The extract manifest inside this snapshot is not JSON.')
  }
  const problems = manifestProblems(manifest)
  if (problems.length) throw new SnapshotRejected(`The extract inside this snapshot is not the expected capture. ${problems.join(' ')}`)

  const token = `s${Date.now()}${Math.random().toString(36).slice(2, 8)}`
  const dir = path.join(paths().tmp, `snapshot-${token}`)
  fs.rmSync(dir, { recursive: true, force: true })
  for (const [name, data] of Object.entries(entries)) {
    if (name === MARKER || name.endsWith('/')) continue
    const dest = path.join(dir, name)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, data)
  }
  try {
    const check = new DatabaseSync(path.join(dir, 'workshop.sqlite'), { readOnly: true })
    const tables = new Set((check.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name))
    check.close()
    const absent = REQUIRED_TABLES.filter((t) => !tables.has(t))
    if (absent.length) throw new SnapshotRejected(`The store inside this snapshot is missing tables: ${absent.join(', ')}.`)
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true })
    if (error instanceof SnapshotRejected) throw error
    throw new SnapshotRejected(`The store inside this snapshot cannot be opened: ${(error as Error).message}`)
  }
  const created = marker.created ?? ''
  staged.set(token, { dir, created })
  return { token, created }
}

export function cancelSnapshot(token: string): void {
  const entry = staged.get(token)
  if (!entry) return
  fs.rmSync(entry.dir, { recursive: true, force: true })
  staged.delete(token)
}

/** Replaces the whole store with the staged snapshot. The store just replaced becomes the previous copy. */
export async function confirmSnapshot(token: string): Promise<void> {
  const entry = staged.get(token)
  if (!entry) throw new SnapshotRejected('That snapshot is no longer staged. Choose the file again.')
  await stopWork()
  const p = paths()
  closeDb()
  clearChunkCache()
  fs.rmSync(p.previous, { recursive: true, force: true })
  if (fs.existsSync(p.store)) fs.renameSync(p.store, p.previous)
  fs.renameSync(entry.dir, p.store)
  staged.delete(token)
  getDb()
}

/** Reset app. It deletes the store, the previous copy and tmp. Kept snapshots are never touched here. */
export async function resetStore(): Promise<void> {
  await stopWork()
  const p = paths()
  closeDb()
  clearChunkCache()
  fs.rmSync(p.store, { recursive: true, force: true })
  fs.rmSync(p.previous, { recursive: true, force: true })
  fs.rmSync(p.tmp, { recursive: true, force: true })
  clearSourceImageFiles()
  for (const token of [...staged.keys()]) staged.delete(token)
}

export function acceptsReset(text: string): boolean {
  return text === 'CONFIRM'
}

export async function clearGeneratedWork(): Promise<{ drafts: number; queue: number }> {
  await stopWork()
  const db = getDb()
  const drafts = Number((db.prepare('SELECT COUNT(*) AS n FROM drafts').get() as { n: number }).n)
  const queue = Number((db.prepare('SELECT COUNT(*) AS n FROM queue').get() as { n: number }).n)
  db.exec(`BEGIN;
    DELETE FROM drafts; DELETE FROM queue; DELETE FROM agent_cache; DELETE FROM exports; DELETE FROM migration_tests;
    DELETE FROM attention WHERE step IN ('draft', 'migration');
    COMMIT;`)
  return { drafts, queue }
}
