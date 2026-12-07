import fs from 'node:fs'
import path from 'node:path'
import { paths } from './config.ts'
import { all, now, one, run, tx } from './store/db.ts'
import { matchImage } from './images.ts'
import { topRarityOf } from './extract/rarity.ts'
import { baseAsRow } from './research/base.ts'
import { idProblems } from './research/ids.ts'
import { groupKey } from '../shared/groups.ts'
import type { CandidateDetail, GroupNode, ListRow, RawRecord } from '../shared/types.ts'
import {
  CHARACTERS,
  ITEM_TYPES,
  WORKING_GROUPS,
  characterLabel,
  groupLabel,
  itemType,
  slugify,
  subtypeLabel,
  takesCardImage,
  type Status,
} from '../shared/vocab.ts'

type Joined = {
  id: string
  path_key: string
  path_original: string
  extract_name: string
  auto_name: string
  class_name: string
  category: string
  grp: string
  item_type: string | null
  subtype: string | null
  character_id: string | null
  family: string | null
  named: number
  origin: string
  has_object: number
  auto_reason: string | null
  auto_stage: string | null
  c_state: string | null
  c_reason: string | null
  c_item_type: string | null
  c_subtype: string | null
  c_character: string | null
  type_set: number | null
  c_name: string | null
  c_image: string | null
  image_set: number | null
  draft_status: string | null
  attention_step: string | null
  found_at: string | null
}

export type Row = ListRow & {
  pathKey: string
  pathOriginal: string
  className: string
  hasObject: boolean
  typeCorrected: boolean
  imageChosen: boolean
  /** The draft has been approved (an exported draft was approved first), whatever needs attention says. */
  approved: boolean
}

const SELECT = `
SELECT c.id, c.path_key, c.path_original, c.extract_name, c.auto_name, c.class_name, c.category, c.grp,
       c.item_type, c.subtype, c.character_id, c.family, c.named, c.origin, c.has_object, c.auto_reason, c.auto_stage,
       k.state AS c_state, k.state_reason AS c_reason, k.item_type AS c_item_type, k.subtype AS c_subtype,
       k.character_id AS c_character, k.type_set, k.name AS c_name, k.image_path AS c_image, k.image_set,
       d.status AS draft_status, a.step AS attention_step, f.found_at
FROM candidates c
LEFT JOIN corrections k ON k.candidate_id = c.id
LEFT JOIN drafts d ON d.candidate_id = c.id
LEFT JOIN attention a ON a.candidate_id = c.id
LEFT JOIN finds f ON f.candidate_id = c.id`

function statusOf(row: Joined): Status {
  if (row.attention_step) return 'needs_attention'
  if (row.draft_status === 'exported') return 'exported'
  if (row.draft_status === 'approved') return 'approved'
  if (row.draft_status) return 'drafted'
  return 'not_started'
}

function toRow(j: Joined): Row {
  const typeCorrected = Number(j.type_set ?? 0) === 1
  const itemTypeId = typeCorrected ? j.c_item_type : j.item_type
  const subtype = typeCorrected ? j.c_subtype : j.subtype
  const characterId = typeCorrected ? j.c_character : j.character_id
  const group = typeCorrected && itemTypeId ? itemTypeId : j.grp
  const name = j.c_name ?? j.auto_name
  const removedByOperator = j.c_state === 'removed'
  const removedAutomatically = !!j.auto_reason && j.c_state !== 'restored'
  const imageChosen = Number(j.image_set ?? 0) === 1
  return {
    id: j.id,
    name,
    extractName: j.extract_name,
    slug: slugify(name),
    group,
    itemType: itemTypeId,
    subtype,
    characterId,
    family: j.family,
    named: j.named === 1,
    origin: j.origin,
    status: statusOf(j),
    approved: j.draft_status === 'approved' || j.draft_status === 'exported',
    found: !!j.found_at,
    image: takesCardImage(group) ? matchImage({ itemType: itemTypeId, name, characterId, group, family: j.family, chosen: imageChosen ? j.c_image : null }) : null,
    duplicates: [],
    removed: removedByOperator || removedAutomatically,
    removedReason: removedByOperator ? (j.c_reason ?? 'Deleted by the operator.') : removedAutomatically ? j.auto_reason : null,
    renamed: j.c_name !== null && j.c_name !== j.auto_name,
    pathKey: j.path_key,
    pathOriginal: j.path_original,
    className: j.class_name,
    hasObject: j.has_object === 1,
    typeCorrected,
    imageChosen,
  }
}

/** Every candidate, with corrections applied. The working set is the rows not removed. */
export function loadRows(): Row[] {
  const rows = all<Joined>(SELECT).map(toRow)
  const working = rows.filter((r) => !r.removed)
  const byKey = new Map<string, Row[]>()
  for (const r of working) {
    const key = `${r.name.trim().toLowerCase()}\0${r.className}`
    const list = byKey.get(key) ?? []
    list.push(r)
    byKey.set(key, list)
  }
  for (const list of byKey.values()) {
    if (list.length < 2) continue
    for (const r of list) {
      r.duplicates = list
        .filter((o) => o.id !== r.id)
        .map((o) => ({ id: o.id, name: o.name, group: groupKey(o), groupLabel: groupPathLabel(o) }))
    }
  }
  return rows
}

export function workingRows(rows = loadRows()): Row[] {
  return rows.filter((r) => !r.removed)
}

export { groupKey }

export function groupPathLabel(r: Pick<ListRow, 'group' | 'subtype' | 'characterId' | 'family'>): string {
  const type = itemType(r.group)
  if (type && type.subtypes.length) return `${type.plural} · ${subtypeLabel(r.group, r.subtype)}`
  if (r.group === 'class-mod' || r.group === 'artifact') return `${groupLabel(r.group)} · ${characterLabel(r.characterId)}`
  if (r.group === 'enemy') return `Enemies · ${r.family ?? 'No family'}`
  return groupLabel(r.group)
}

function isDone(r: Row): boolean {
  return r.status === 'exported'
}

export function groupTree(rows = workingRows()): GroupNode[] {
  const tally = (list: Row[]) => ({
    total: list.length,
    found: list.filter((r) => r.found).length,
    approved: list.filter((r) => r.approved).length,
    done: list.filter(isDone).length,
    attention: list.filter((r) => r.status === 'needs_attention').length,
    images: list.filter((r) => r.image).length,
  })
  const nodes: GroupNode[] = []
  const base = { itemType: null, subtype: null, characterId: null, family: null }
  for (const type of ITEM_TYPES) {
    const list = rows.filter((r) => r.group === type.id)
    const children: GroupNode[] = []
    if (type.subtypes.length) {
      const subs = [...type.subtypes.map((s) => s.id), null]
      for (const sub of subs) {
        const sl = list.filter((r) => (r.subtype ?? null) === sub)
        if (!sl.length && sub === null) continue
        if (!sl.length) continue
        children.push({ ...base, key: `${type.id}/${sub ?? '-'}`, label: subtypeLabel(type.id, sub), group: type.id, itemType: type.id, subtype: sub, children: [], ...tally(sl) })
      }
    } else {
      for (const ch of [...CHARACTERS.map((c) => c.id), null]) {
        const cl = list.filter((r) => (r.characterId ?? null) === ch)
        if (!cl.length) continue
        children.push({ ...base, key: `${type.id}/${ch ?? '-'}`, label: characterLabel(ch), group: type.id, itemType: type.id, characterId: ch, children: [], ...tally(cl) })
      }
    }
    nodes.push({ ...base, key: type.id, label: type.plural, group: type.id, itemType: type.id, children, ...tally(list) })
  }
  const enemies = rows.filter((r) => r.group === 'enemy')
  const families = [...new Set(enemies.map((r) => r.family ?? '-'))].sort((a, b) => a.localeCompare(b))
  nodes.push({
    ...base,
    key: 'enemy',
    label: 'Enemies',
    group: 'enemy',
    children: families.map((f) => {
      const fl = enemies.filter((r) => (r.family ?? '-') === f)
      return { ...base, key: `enemy/${f}`, label: f === '-' ? 'No family' : f, group: 'enemy', family: f === '-' ? null : f, children: [], ...tally(fl) }
    }),
    ...tally(enemies),
  })
  for (const id of ['character', 'location', 'mission', 'skill', 'manufacturer']) {
    const list = rows.filter((r) => r.group === id)
    nodes.push({ ...base, key: id, label: groupLabel(id), group: id, children: [], ...tally(list) })
  }
  // A row the operator restored from a culled bucket still needs a place on the list.
  const other = rows.filter((r) => !WORKING_GROUPS.has(r.group))
  if (other.length) nodes.push({ ...base, key: 'other', label: 'Other', group: 'other', children: [], ...tally(other) })
  // Every leaf group carries its rows, so the rail can list each one under it.
  const inGroup = (key: string) =>
    (key === 'other' ? other : rows.filter((r) => r.group === key || groupKey(r) === key))
      .map((r) => ({ id: r.id, name: r.name, status: r.status }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const fill = (n: GroupNode) => {
    if (n.children.length) n.children.forEach(fill)
    else n.items = inGroup(n.key)
  }
  nodes.forEach(fill)
  return nodes
}

export type ListQuery = { group?: string; q?: string; status?: string; removed?: boolean; noImage?: boolean }

function matchesStatus(r: Row, status: string): boolean {
  if (status === 'drafted') return r.status === 'drafted' || r.status === 'approved'
  return r.status === status
}

export function listRows(query: ListQuery): Row[] {
  const rows = loadRows()
  let list = query.removed ? rows.filter((r) => r.removed) : workingRows(rows)
  if (query.group) {
    const g = query.group
    list = g === 'other'
      ? list.filter((r) => !WORKING_GROUPS.has(r.group))
      : list.filter((r) => r.group === g || groupKey(r) === g || groupKey(r).startsWith(`${g}/`))
  }
  if (query.q?.trim()) {
    const q = query.q.trim().toLowerCase()
    list = list.filter((r) => r.name.toLowerCase().includes(q) || r.extractName.toLowerCase().includes(q) || r.pathOriginal.toLowerCase().includes(q))
  }
  if (query.status) list = list.filter((r) => matchesStatus(r, query.status!))
  if (query.noImage) list = list.filter((r) => takesCardImage(r.group) && !r.image)
  return list.sort((a, b) => groupKey(a).localeCompare(groupKey(b)) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

/* ------------------------------------------------------------------ */
/* Raw records                                                         */
/* ------------------------------------------------------------------ */

const chunkCache = new Map<string, Map<string, unknown>>()

function chunkIndex(file: string): Map<string, unknown> {
  const cached = chunkCache.get(file)
  if (cached) return cached
  const full = path.join(paths().extract, file)
  const map = new Map<string, unknown>()
  if (fs.existsSync(full)) {
    for (const row of JSON.parse(fs.readFileSync(full, 'utf8')) as Record<string, unknown>[]) map.set(String(row.id), row)
  }
  if (chunkCache.size > 64) chunkCache.delete(chunkCache.keys().next().value!)
  chunkCache.set(file, map)
  return map
}

export function clearChunkCache(): void {
  chunkCache.clear()
}

export function rawRecords(candidateId: string): RawRecord[] {
  const refs = all<{ role: string; record_type: string; record_id: string; file: string }>(
    'SELECT role, record_type, record_id, file FROM candidate_records WHERE candidate_id = ? ORDER BY sort',
    candidateId,
  )
  return refs.map((ref) => ({
    role: ref.role,
    recordType: ref.record_type,
    recordId: ref.record_id,
    file: ref.file,
    body: chunkIndex(ref.file).get(ref.record_id) ?? null,
  }))
}

export function findRow(id: string): Row | null {
  if (id.startsWith('base:')) {
    const row = baseAsRow(id)
    if (!row) return null
    const d = one<{ status: string }>('SELECT status FROM drafts WHERE candidate_id = ?', id)
    const a = one<{ step: string }>('SELECT step FROM attention WHERE candidate_id = ?', id)
    row.found = !!one('SELECT 1 FROM finds WHERE candidate_id = ?', id)
    row.status = a ? 'needs_attention' : d?.status === 'exported' ? 'exported' : d?.status === 'approved' ? 'approved' : d ? 'drafted' : 'not_started'
    return row
  }
  return loadRows().find((r) => r.id === id) ?? null
}

/** Many rows at once: the list is loaded once, not once per row (the queue has hundreds). */
export function findRows(ids: string[]): Map<string, Row> {
  const out = new Map<string, Row>()
  const wanted = new Set(ids.filter((id) => !id.startsWith('base:')))
  if (wanted.size) for (const r of loadRows()) if (wanted.has(r.id)) out.set(r.id, r)
  for (const id of ids) if (id.startsWith('base:')) {
    const r = findRow(id)
    if (r) out.set(id, r)
  }
  return out
}

/** The rarities an item's draft gives it: the approved revision when there is one, else the working text. */
export function draftRarities(id: string): string[] {
  const d = one<{ data: string; approved_data: string | null }>('SELECT data, approved_data FROM drafts WHERE candidate_id = ?', id)
  if (!d) return []
  try {
    const draft = JSON.parse(d.approved_data ?? d.data) as { kind?: string; rarities?: unknown }
    return draft.kind === 'item' && Array.isArray(draft.rarities) ? draft.rarities.filter((r): r is string => typeof r === 'string') : []
  } catch {
    return []
  }
}

export function detail(id: string): CandidateDetail | null {
  const row = findRow(id)
  if (!row) return null
  const records = all<{ role: string; record_type: string; record_id: string; file: string }>(
    'SELECT role, record_type, record_id, file FROM candidate_records WHERE candidate_id = ? ORDER BY sort',
    id,
  ).map((r) => ({ role: r.role, recordType: r.record_type, recordId: r.record_id, file: r.file }))
  const attention = one<{ step: string; message: string; detail: string | null; at: string }>(
    'SELECT step, message, detail, at FROM attention WHERE candidate_id = ?',
    id,
  )
  const c = one<{ category: string }>('SELECT category FROM candidates WHERE id = ?', id)
  return {
    ...row,
    category: c?.category ?? '',
    records,
    attention: attention ?? null,
    rarities: draftRarities(id),
    extractRarity: topRarityOf(row.pathKey),
    idProblems: idProblems(id),
  }
}

/* ------------------------------------------------------------------ */
/* Manual corrections                                                  */
/* ------------------------------------------------------------------ */

function ensureCorrection(id: string): void {
  run('INSERT INTO corrections (candidate_id) VALUES (?) ON CONFLICT(candidate_id) DO NOTHING', id)
}

function requireRow(id: string): Row {
  const row = findRow(id)
  if (!row) throw new Error(`There is no candidate ${id}.`)
  return row
}

export function deleteCandidate(id: string, reason?: string): Row {
  requireRow(id)
  ensureCorrection(id)
  run(`UPDATE corrections SET state = 'removed', state_reason = ?, state_at = ? WHERE candidate_id = ?`, reason?.trim() || 'Deleted by the operator.', now(), id)
  return requireRow(id)
}

export function restoreCandidate(id: string): Row {
  requireRow(id)
  ensureCorrection(id)
  const auto = one<{ auto_reason: string | null }>('SELECT auto_reason FROM candidates WHERE id = ?', id)
  // A restore of an automatic removal is remembered so a later upload does not take the row away again.
  const state = auto?.auto_reason ? 'restored' : null
  run('UPDATE corrections SET state = ?, state_reason = NULL, state_at = ? WHERE candidate_id = ?', state, now(), id)
  return requireRow(id)
}

export function correctType(id: string, input: { itemType: string; subtype: string | null; characterId: string | null }): Row {
  const row = requireRow(id)
  const type = itemType(input.itemType)
  if (!type) throw new Error(`${input.itemType} is not an item type.`)
  let subtype = input.subtype || null
  let characterId = input.characterId || null
  if (subtype && !type.subtypes.some((s) => s.id === subtype)) throw new Error(`${subtype} is not a ${type.label.toLowerCase()} subtype.`)
  if (!type.subtypes.length) subtype = null
  if (type.id !== 'class-mod' && type.id !== 'artifact') characterId = null
  if (characterId && !CHARACTERS.some((c) => c.id === characterId)) throw new Error(`${characterId} is not a character.`)
  ensureCorrection(row.id)
  run('UPDATE corrections SET item_type = ?, subtype = ?, character_id = ?, type_set = 1 WHERE candidate_id = ?', type.id, subtype, characterId, row.id)
  return requireRow(id)
}

export function clearTypeCorrection(id: string): Row {
  ensureCorrection(id)
  run('UPDATE corrections SET item_type = NULL, subtype = NULL, character_id = NULL, type_set = 0 WHERE candidate_id = ?', id)
  return requireRow(id)
}

export function renameCandidate(id: string, name: string): Row {
  const row = requireRow(id)
  const clean = name.trim().replace(/\s+/g, ' ')
  if (!clean) throw new Error('A name cannot be blank.')
  if (!slugify(clean)) throw new Error(`"${clean}" has no letters or numbers for a slug.`)
  ensureCorrection(row.id)
  run('UPDATE corrections SET name = ?, name_at = ? WHERE candidate_id = ?', clean, now(), row.id)
  return requireRow(id)
}

export function chooseImage(id: string, rel: string | null): Row {
  requireRow(id)
  ensureCorrection(id)
  if (rel === null) run('UPDATE corrections SET image_path = NULL, image_set = 0 WHERE candidate_id = ?', id)
  else run('UPDATE corrections SET image_path = ?, image_set = 1 WHERE candidate_id = ?', rel, id)
  return requireRow(id)
}

export function removedRows(): Row[] {
  return loadRows()
    .filter((r) => r.removed)
    .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name))
}

export function counts(rows = loadRows()): { candidates: number; working: number; removed: number; byGroup: Record<string, number> } {
  const working = workingRows(rows)
  const byGroup: Record<string, number> = {}
  for (const r of working) byGroup[r.group] = (byGroup[r.group] ?? 0) + 1
  return { candidates: rows.length, working: working.length, removed: rows.filter((r) => r.removed).length, byGroup }
}

export { tx }
