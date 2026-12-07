import { restoreManualRows } from '../manual-rows.ts'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'
import { paths } from '../config.ts'
import { all, getDb, metaGet, metaSet, now, tx } from '../store/db.ts'
import { buildCandidates, type Candidate } from './candidates.ts'
import { scanExtract } from './read.ts'
import { runRules } from './rules.ts'
import { EXTRACT_ID } from '../../shared/vocab.ts'
import { storeTopRarities } from './rarity.ts'

/** What the capture's manifest must say. Anything else is a different capture. */
export const EXPECTED = {
  name: EXTRACT_ID,
  formatVersion: 1,
  extractorVersion: '0.3.2',
  status: 'complete',
  createdDate: '2026-11-10',
  game: 'BL1E',
  identities: 9924,
}

type Loose = Record<string, unknown>

export class ExtractRejected extends Error {}

function safeRel(name: string): string {
  const rel = name.replaceAll('\\', '/')
  if (rel.startsWith('/') || rel.split('/').includes('..')) throw new ExtractRejected(`The zip entry "${name}" is not a safe path.`)
  return rel
}

export function manifestProblems(manifest: Loose): string[] {
  const problems: string[] = []
  if (manifest.format_version !== EXPECTED.formatVersion) problems.push(`The manifest format_version was ${String(manifest.format_version)}, not ${EXPECTED.formatVersion}.`)
  if (manifest.extractor_version !== EXPECTED.extractorVersion) problems.push(`The manifest extractor_version was ${String(manifest.extractor_version)}, not ${EXPECTED.extractorVersion}.`)
  if (manifest.status !== EXPECTED.status) problems.push(`The manifest status was ${String(manifest.status)}, not ${EXPECTED.status}.`)
  const created = typeof manifest.created_utc === 'string' ? manifest.created_utc : ''
  if (!created.startsWith(EXPECTED.createdDate)) problems.push(`The manifest was created ${created || 'on no date'}, not on ${EXPECTED.createdDate}.`)
  const session = (manifest.session ?? {}) as Loose
  if (session.game !== undefined && session.game !== EXPECTED.game) problems.push(`The manifest game was ${String(session.game)}, not ${EXPECTED.game} (Borderlands 1 Enhanced).`)
  const counts = (manifest.counts ?? {}) as Loose
  if (counts.catalogue_identity !== undefined && counts.catalogue_identity !== EXPECTED.identities) {
    problems.push(`The manifest counts ${String(counts.catalogue_identity)} catalogue identities, not ${EXPECTED.identities}.`)
  }
  const catalogue = (manifest.catalogue ?? {}) as Loose
  if (!catalogue.categories || typeof catalogue.categories !== 'object') problems.push('The manifest has no catalogue.categories counts.')
  return problems
}

/**
 * Unzips and checks the upload. Returns the directory that holds manifest.json and data/,
 * staged under the temp folder. Throws ExtractRejected with a reason the operator can read.
 */
export function stageZip(zipFile: string): { dir: string; manifest: Loose } {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(new Uint8Array(fs.readFileSync(zipFile)))
  } catch {
    throw new ExtractRejected(`This file is not a zip archive. Upload ${EXPECTED.name}.zip.`)
  }
  const names = Object.keys(entries).map(safeRel).filter((n) => !n.includes('__MACOSX'))
  const manifestKey = names.filter((n) => n.endsWith('manifest.json')).sort((a, b) => a.length - b.length)[0]
  if (!manifestKey) throw new ExtractRejected(`This zip is not ${EXPECTED.name}. It has no manifest.json.`)
  let manifest: Loose
  try {
    manifest = JSON.parse(Buffer.from(entries[manifestKey]!).toString('utf8')) as Loose
  } catch {
    throw new ExtractRejected(`This zip is not ${EXPECTED.name}. Its manifest.json is not JSON.`)
  }
  const problems = manifestProblems(manifest)
  if (problems.length) throw new ExtractRejected(`This zip is not ${EXPECTED.name}. ${problems.join(' ')}`)

  const prefix = path.posix.dirname(manifestKey)
  const chunks = Array.isArray(manifest.chunks) ? (manifest.chunks as Loose[]) : []
  for (const chunk of chunks) {
    const file = String(chunk.file ?? '')
    const key = prefix === '.' ? file : `${prefix}/${file}`
    const data = entries[key]
    if (!data) throw new ExtractRejected(`This zip is not a complete ${EXPECTED.name}. ${file} is missing.`)
    if (typeof chunk.sha256 === 'string') {
      const sha = crypto.createHash('sha256').update(data).digest('hex')
      if (sha !== chunk.sha256) throw new ExtractRejected(`This zip is damaged. ${file} does not match its checksum in the manifest.`)
    }
  }

  const dir = path.join(paths().tmp, `extract-${Date.now()}`)
  fs.rmSync(dir, { recursive: true, force: true })
  for (const name of names) {
    if (name.endsWith('/') || name.endsWith('.DS_Store')) continue
    const rel = prefix === '.' ? name : name.startsWith(`${prefix}/`) ? name.slice(prefix.length + 1) : null
    if (!rel) continue
    const dest = path.join(dir, rel)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, entries[name] ?? entries[name.replaceAll('/', '\\')] ?? new Uint8Array())
  }
  return { dir, manifest }
}

/** The rows the operator restored. They are never removed or folded again by a rule. */
function restoredIds(): Set<string> {
  const rows = all<{ candidate_id: string }>(`SELECT candidate_id FROM corrections WHERE state = 'restored'`)
  return new Set(rows.map((r) => r.candidate_id))
}

export type ImportSummary = { candidates: number; removedAutomatically: number; working: number; counts: Record<string, number> }

/** Builds the candidates from an unzipped extract and writes them, keeping every manual correction. */
export function indexExtract(root: string): ImportSummary {
  getDb()
  const candidates = buildCandidates(scanExtract(root))
  const restored = restoredIds()
  const result = runRules(candidates, restored)

  // A folded row's records sit on the row it folded onto.
  const byId = new Map(candidates.map((c) => [c.id, c]))
  const folded = new Map<string, Candidate['records']>()
  for (const [id, removal] of result.removals) {
    if (!removal.keeperId) continue
    const keeper = byId.get(removal.keeperId)
    const copy = byId.get(id)
    if (!keeper || !copy) continue
    const list = folded.get(keeper.id) ?? []
    for (const ref of copy.records) list.push({ ...ref, role: 'folded' })
    folded.set(keeper.id, list)
  }

  tx(() => {
    const db = getDb()
    db.exec('DELETE FROM candidates; DELETE FROM candidate_records;')
    const insert = db.prepare(`INSERT INTO candidates (id, path_key, path_original, extract_name, auto_name, class_name, category, grp,
      item_type, subtype, character_id, family, named, origin, has_object, auto_reason, auto_stage, auto_keeper, position)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    const insertRecord = db.prepare('INSERT INTO candidate_records (candidate_id, sort, record_type, record_id, file, role) VALUES (?, ?, ?, ?, ?, ?)')
    let position = 0
    for (const c of candidates) {
      const removal = result.removals.get(c.id)
      insert.run(
        c.id, c.pathKey, c.pathOriginal, c.extractName, result.renames.get(c.id) ?? c.name, c.className, c.category, c.group,
        c.itemType, c.subtype, c.characterId, c.family, c.named ? 1 : 0, c.origin, c.hasObject ? 1 : 0,
        removal?.reason ?? null, removal?.stage ?? null, removal?.keeperId ?? null, position++,
      )
      const seen = new Set<string>()
      let sort = 0
      for (const ref of [...c.records, ...(folded.get(c.id) ?? [])]) {
        if (seen.has(ref.recordId)) continue
        seen.add(ref.recordId)
        insertRecord.run(c.id, sort++, ref.recordType, ref.recordId, ref.file, ref.role)
      }
    }
  })
  // Rows added by hand are not in the extract: put them back.
  restoreManualRows()
  const working = candidates.length - result.removals.size
  return { candidates: candidates.length, removedAutomatically: result.removals.size, working, counts: result.counts }
}

/** Moves the staged extract into the store and indexes it. A failure leaves the old store in place. */
export function installExtract(staged: { dir: string; manifest: Loose }): ImportSummary {
  const target = paths().extract
  fs.mkdirSync(paths().store, { recursive: true })
  const backup = `${target}.old`
  fs.rmSync(backup, { recursive: true, force: true })
  if (fs.existsSync(target)) fs.renameSync(target, backup)
  fs.renameSync(staged.dir, target)
  try {
    const summary = indexExtract(target)
    storeTopRarities(target)
    const m = staged.manifest
    metaSet('extract', JSON.stringify({
      name: EXPECTED.name,
      created: String(m.created_utc ?? ''),
      extractor: String(m.extractor_version ?? ''),
      format: Number(m.format_version ?? 0),
      status: String(m.status ?? ''),
      game: String(((m.session ?? {}) as Loose).game ?? ''),
    }))
    metaSet('ready', '1')
    metaSet('imported_at', now())
    fs.rmSync(backup, { recursive: true, force: true })
    return summary
  } catch (error) {
    fs.rmSync(target, { recursive: true, force: true })
    if (fs.existsSync(backup)) fs.renameSync(backup, target)
    throw error
  }
}

export function storeReady(): boolean {
  if (!fs.existsSync(path.join(paths().extract, 'manifest.json'))) return false
  try {
    return metaGet('ready') === '1'
  } catch {
    return false
  }
}
