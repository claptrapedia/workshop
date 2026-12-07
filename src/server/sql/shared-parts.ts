import { same, type Value } from './literal.ts'
import { TABLES } from './tables.ts'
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
 */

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
export function settleSharedParts(plans: Plan[]): number {
  const ordered = [...plans].sort((a, b) => a.entry.localeCompare(b.entry))
  let settled = 0

  // Part rows.
  const groups = new Map<string, { plan: Plan; op: RowOp }[]>()
  for (const plan of ordered) for (const op of plan.ops) if (op.table === 'parts' && op.kind !== 'delete') groups.set(keyOf(op), [...(groups.get(keyOf(op)) ?? []), { plan, op }])
  const map = TABLES.parts!
  for (const list of groups.values()) {
    if (new Set(list.map((l) => JSON.stringify(l.op.values))).size < 2) continue
    settled++
    const cols = map.columns.filter((c) => !map.key.includes(c))
    const value: Record<string, Value> = {}
    for (const c of cols) value[c] = pick(list.map((l) => l.op.values[c] ?? null), c === 'summary' ? 'shortest' : 'first')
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
  for (const entries of lists.values()) {
    const text = (ops: RowOp[]) => JSON.stringify(ops.map((o) => o.values.line))
    if (new Set(entries.map((e) => text(e.ops))).size < 2) continue
    settled++
    const counts = new Map<string, number>()
    for (const e of entries) counts.set(text(e.ops), (counts.get(text(e.ops)) ?? 0) + 1)
    const winner = [...entries].sort((a, b) => counts.get(text(b.ops))! - counts.get(text(a.ops))! || b.ops.length - a.ops.length)[0]!
    for (const e of entries) {
      if (e === winner) continue
      e.plan.ops = [...e.plan.ops.filter((o) => !e.ops.includes(o)), ...winner.ops.map((o) => ({ ...o, values: { ...o.values } }))]
    }
  }
  return settled
}
