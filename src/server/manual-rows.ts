import { all, getDb, now, one, run, tx } from './store/db.ts'
import { workingRows } from './library.ts'
import { slugify } from '../shared/vocab.ts'

/**
 * Rows the operator adds by hand: an enemy, location or mission the pages name but the extract
 * has no record of (Craw's Lair, Rust Commons East). They have no extract evidence; Find pages and
 * Write draft work from the name and the captured pages. Their DLC comes from the pages, since
 * there is no extract to say otherwise. Importing an extract rebuilds every candidate, so these
 * live in manual_rows as well and are put back after each import.
 */

export const MANUAL_KINDS = ['enemy', 'location', 'mission'] as const
export type ManualKind = (typeof MANUAL_KINDS)[number]

export class ManualRowRefused extends Error {}

const idOf = (kind: ManualKind, name: string) => `manual:${kind}:${slugify(name)}`

function insertCandidate(id: string, kind: ManualKind, name: string): void {
  const position = (one<{ n: number | null }>('SELECT MAX(position) AS n FROM candidates')?.n ?? 0) + 1
  run(
    `INSERT OR IGNORE INTO candidates (id, path_key, path_original, extract_name, auto_name, class_name, category, grp, item_type, subtype, character_id, family, named, origin, has_object, auto_reason, auto_stage, auto_keeper, position)
     VALUES (?, ?, ?, ?, ?, 'manual', 'manual', ?, NULL, NULL, NULL, NULL, 0, 'manual', 0, NULL, NULL, NULL, ?)`,
    id, id, name, name, name, kind, position,
  )
}

/** Adds a row by hand. Refused when the name is empty or the Library already has that kind and name. */
export function addManualRow(kind: ManualKind, rawName: string): { id: string; name: string } {
  const name = rawName.trim().replace(/\s+/g, ' ')
  if (!MANUAL_KINDS.includes(kind)) throw new ManualRowRefused('A row added by hand is an enemy, a location or a mission.')
  if (!name || !slugify(name)) throw new ManualRowRefused('Give the row a name.')
  const clash = workingRows().find((r) => r.group === kind && r.name.toLowerCase() === name.toLowerCase())
  if (clash) throw new ManualRowRefused(`The Library already has the ${kind} ${clash.name}.`)
  const id = idOf(kind, name)
  if (one('SELECT 1 FROM manual_rows WHERE id = ?', id)) throw new ManualRowRefused(`${name} was added by hand before. Restore it from the deleted rows instead.`)
  tx(() => {
    run('INSERT INTO manual_rows (id, kind, name, added_at) VALUES (?, ?, ?, ?)', id, kind, name, now())
    insertCandidate(id, kind, name)
  })
  return { id, name }
}

/** Puts the rows added by hand back after an import rebuilt the candidates. */
export function restoreManualRows(): number {
  getDb()
  const rows = all<{ id: string; kind: ManualKind; name: string }>('SELECT id, kind, name FROM manual_rows ORDER BY added_at, id')
  tx(() => {
    for (const r of rows) insertCandidate(r.id, r.kind, r.name)
  })
  return rows.length
}
