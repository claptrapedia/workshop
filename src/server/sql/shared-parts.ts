import { same, type Value } from './literal.ts'
import { TABLES } from './tables.ts'
import { query } from '../catalogue/db.ts'
import type { Plan, RowOp } from './plan.ts'

/**
 * A part row (shotgun sight 1, the Eridian body 1) is shared by every item of its type, but each
 * item's draft describes it from that item's pages: one page gives the manufacturer and the others
 * leave it blank, summaries are worded differently, and a stat line can be rounded differently
 * ("2.2x Zoom" on one page, "2.0x Zoom" on four others). Before the batch is checked, each shared
 * part settles on one version, so every entry writes the same row:
 * - each parts column takes the value most drafts give, blanks not counted; on a tie, a summary
 *   takes the shortest (a shared part wants the general wording), anything else the first entry's;
 * - a part's stat lines are settled as one list, the one most drafts give, so lines from different
 *   pages are never mixed; on a tie, the longer list, then the first entry's.
 * Entries are taken in id order, so the result never depends on queue order.
 *
 * A part already published was settled by the items that use it. Each published item outside the
 * batch counts as one vote for the published version (columns and stat list), so a small batch
 * (nine weapons re-exported for their flavour text) cannot outvote the items it leaves out.
 */

/** Published items outside the batch that use each part, and each part's published stat lines. Keyed id|item_type_id|slot_id. */
export type PublishedParts = { users: Map<string, number>; lines: Map<string, string[]> }

const partKey = (v: Record<string, Value>, id: 'id' | 'part_id') => `${v[id]}|${v.item_type_id}|${v.slot_id}`

export async function publishedParts(plans: Plan[]): Promise<PublishedParts> {
  const keys = [...new Set(plans.flatMap((p) => p.ops.flatMap((o) => (o.table === 'parts' ? [partKey(o.values, 'id')] : o.table === 'part_modifiers' ? [partKey(o.values, 'part_id')] : []))))]
  const users = new Map<string, number>()
  const lines = new Map<string, string[]>()
  if (!keys.length) return { users, lines }
  const items = [...new Set(plans.flatMap((p) => p.ops.filter((o) => o.table === 'items').map((o) => String(o.values.id))))]
  const used = await query<{ k: string; n: number }>(
    `SELECT part_id || '|' || item_type_id || '|' || slot_id AS k, count(DISTINCT item_id)::int AS n FROM catalogue.item_parts
     WHERE part_id || '|' || item_type_id || '|' || slot_id = ANY($1::text[]) AND NOT (item_id = ANY($2::text[])) GROUP BY 1`,
    [keys, items] as never,
  )
  for (const r of used) users.set(r.k, r.n)
  const mods = await query<{ k: string; line: string }>(
    `SELECT part_id || '|' || item_type_id || '|' || slot_id AS k, line FROM catalogue.part_modifiers
     WHERE part_id || '|' || item_type_id || '|' || slot_id = ANY($1::text[]) ORDER BY 1, position`,
    [keys] as never,
  )
  for (const r of mods) lines.set(r.k, [...(lines.get(r.k) ?? []), r.line])
  for (const k of keys) if (!lines.has(k)) lines.set(k, [])
  return { users, lines }
}

const keyOf = (op: RowOp) => `${op.table}:${op.key.map((c) => String(op.values[c])).join('|')}`

function pick(values: Value[], prefer: 'shortest' | 'first'): Value {
  const filled = values.filter((v) => v !== null && v !== '')
  if (!filled.length) return null
  const counts = new Map<string, { v: Value; n: number; at: number }>()
  filled.forEach((v, at) => {
    const k = JSON.stringify(v)
    const c = counts.get(k)
    if (c) c.n++
    else counts.set(k, { v, n: 1, at })
  })
  const best = Math.max(...[...counts.values()].map((c) => c.n))
  const top = [...counts.values()].filter((c) => c.n === best)
  if (prefer === 'shortest') top.sort((a, b) => String(a.v).length - String(b.v).length || a.at - b.at)
  else top.sort((a, b) => a.at - b.at)
  return top[0]!.v
}

/** Settles shared part rows across the batch's plans, in place. Returns how many parts were settled. */
export function settleSharedParts(plans: Plan[], published: PublishedParts = { users: new Map(), lines: new Map() }): number {
  const ordered = [...plans].sort((a, b) => a.entry.localeCompare(b.entry))
  let settled = 0

  // Part rows.
  const groups = new Map<string, { plan: Plan; op: RowOp }[]>()
  for (const plan of ordered) for (const op of plan.ops) if (op.table === 'parts' && op.kind !== 'delete') groups.set(keyOf(op), [...(groups.get(keyOf(op)) ?? []), { plan, op }])
  const map = TABLES.parts!
  for (const list of groups.values()) {
    const cols = map.columns.filter((c) => !map.key.includes(c))
    const prevRow = list.find((l) => l.op.previous)?.op.previous ?? null
    const others = prevRow ? (published.users.get(partKey(list[0]!.op.values, 'id')) ?? 0) : 0
    const differs = (v: Record<string, Value>) => others > 0 && cols.some((c) => !same(v[c] ?? null, prevRow![c] ?? null) && (prevRow![c] ?? null) !== null)
    if (new Set(list.map((l) => JSON.stringify(l.op.values))).size < 2 && !list.some((l) => differs(l.op.values))) continue
    settled++
    const value: Record<string, Value> = {}
    // The published version's votes come first, so a tie keeps what is published.
    for (const c of cols) value[c] = pick([...Array<Value>(others).fill(prevRow?.[c] ?? null), ...list.map((l) => l.op.values[c] ?? null)], c === 'summary' ? 'shortest' : 'first')
    for (const { plan, op } of list) {
      if (op.kind === 'insert') {
        op.values = { ...op.values, ...value }
        continue
      }
      // An update of a published part: only what differs from the published row.
      const prev = op.previous ?? {}
      op.values = { ...prev, ...value }
      op.changed = cols.filter((c) => !same(op.values[c] ?? null, prev[c] ?? null))
      if (!op.changed.length) plan.ops.splice(plan.ops.indexOf(op), 1)
    }
  }

  // Stat lines, one list per part.
  const lists = new Map<string, { plan: Plan; ops: RowOp[] }[]>()
  for (const plan of ordered) {
    const mine = new Map<string, RowOp[]>()
    for (const op of plan.ops) {
      if (op.table !== 'part_modifiers' || op.kind === 'delete') continue
      const part = `${op.values.part_id}|${op.values.item_type_id}|${op.values.slot_id}`
      mine.set(part, [...(mine.get(part) ?? []), op])
    }
    for (const [part, ops] of mine) lists.set(part, [...(lists.get(part) ?? []), { plan, ops: ops.sort((a, b) => Number(a.values.position) - Number(b.values.position)) }])
  }
  for (const [part, entries] of lists) {
    const text = (ops: RowOp[]) => JSON.stringify(ops.map((o) => o.values.line))
    const others = published.users.get(part) ?? 0
    const kept = published.lines.get(part)
    const keptText = others > 0 && kept ? JSON.stringify(kept) : null
    if (new Set(entries.map((e) => text(e.ops))).size < 2 && (keptText === null || keptText === text(entries[0]!.ops))) continue
    settled++
    const counts = new Map<string, number>()
    for (const e of entries) counts.set(text(e.ops), (counts.get(text(e.ops)) ?? 0) + 1)
    const winner = [...entries].sort((a, b) => counts.get(text(b.ops))! - counts.get(text(a.ops))! || b.ops.length - a.ops.length)[0]!
    if (keptText !== null && others + (counts.get(keptText) ?? 0) >= counts.get(text(winner.ops))!) {
      // The published list stands: no entry writes this part's stat lines.
      const [id, type, slot] = part.split('|')
      for (const e of entries) e.plan.ops = e.plan.ops.filter((o) => !(o.table === 'part_modifiers' && o.values.part_id === id && o.values.item_type_id === type && o.values.slot_id === slot))
      continue
    }
    for (const e of entries) {
      if (e === winner) continue
      e.plan.ops = [...e.plan.ops.filter((o) => !e.ops.includes(o)), ...winner.ops.map((o) => ({ ...o, values: { ...o.values } }))]
    }
  }
  return settled
}
