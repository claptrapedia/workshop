import fs from 'node:fs'
import { clearSourceImageFiles } from '../research/source-images.ts'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { unzipSync, zipSync } from 'fflate'
import { paths } from '../config.ts'
import { closeDb, getDb } from './db.ts'
import { manifestProblems } from '../extract/import.ts'
import { clearChunkCache } from '../library.ts'

/**
 * A snapshot is the whole workshop store as a zip: the unzipped extract, the SQLite store
 * (working set, removals, corrections, drafts, sources, shared sources, captures, change
 * signals, the queue, export history, manual names) and activity.jsonl.
 * It is not the app source, the card images, the catalogue database or the previous-store copy.
 */

export const MARKER = 'claptrapedia-workshop-snapshot.json'
export const SNAPSHOT_KIND = 'claptrapedia-workshop-snapshot'
const REQUIRED = ['workshop.sqlite', 'extract/manifest.json', 'activity.jsonl']
const REQUIRED_TABLES = ['candidates', 'corrections', 'drafts', 'sources', 'shared_sources', 'captures', 'queue', 'exports']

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

export function exportSnapshot(): { fileName: string; bytes: Uint8Array } {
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
    JSON.stringify({ kind: SNAPSHOT_KIND, version: 1, created, parts: Object.keys(files).filter((k) => !k.startsWith('extract/data/')).concat(['extract/data/*']) }, null, 2),
  )
  const stamp = created.replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-')
  return { fileName: `claptrapedia-workshop-${stamp}.zip`, bytes: zipSync(files, { level: 1 }) }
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
