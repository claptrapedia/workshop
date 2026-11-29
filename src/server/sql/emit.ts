import { ident, literal, type Value } from './literal.ts'
import { TABLES } from './tables.ts'
import { sortOps, type RowOp } from './plan.ts'

/**
 * The SQL text. The same function renders one entry's preview and the whole batch, so a
 * preview is exactly that entry's part of the file. Same input, same bytes.
 */

function where(op: RowOp, values: Record<string, Value>): string {
  return op.key.map((k) => (values[k] === null || values[k] === undefined ? `${ident(k)} IS NULL` : `${ident(k)} = ${literal(values[k])}`)).join(' AND ')
}

export function upStatement(op: RowOp): string {
  const table = `catalogue.${op.table}`
  if (op.kind === 'delete') return `-- ${op.label} · remove\nDELETE FROM ${table}\nWHERE ${where(op, op.values)};`
  const cols = Object.keys(op.values)
  const head = `-- ${op.label}${op.kind === 'update' ? ` · update ${op.changed.join(', ')}` : ''}\nINSERT INTO ${table} (${cols.map(ident).join(', ')})\nVALUES (${cols.map((c) => literal(op.values[c])).join(', ')})`
  const map = TABLES[op.table]!
  const conflict = `ON CONFLICT (${map.key.map(ident).join(', ')})`
  const set = op.kind === 'update' ? op.changed : cols.filter((c) => !map.key.includes(c))
  if (!set.length) return `${head}\n${conflict} DO NOTHING;`
  return `${head}\n${conflict} DO UPDATE SET\n${set.map((c) => `  ${ident(c)} = EXCLUDED.${ident(c)}`).join(',\n')};`
}

export function downStatement(op: RowOp): string {
  const table = `catalogue.${op.table}`
  if (op.kind === 'insert') return `-- ${op.label}\nDELETE FROM ${table}\nWHERE ${where(op, op.values)};`
  if (op.kind === 'update') {
    return `-- ${op.label}\nUPDATE ${table} SET\n${op.changed.map((c) => `  ${ident(c)} = ${literal(op.previous![c] ?? null)}`).join(',\n')}\nWHERE ${where(op, op.values)};`
  }
  const cols = Object.keys(op.values)
  return `-- ${op.label}\nINSERT INTO ${table} (${cols.map(ident).join(', ')})\nVALUES (${cols.map((c) => literal(op.values[c])).join(', ')});`
}

export function renderUp(ops: RowOp[]): string {
  return sortOps(ops).map(upStatement).join('\n\n')
}

/** Children before the item: the reverse of the up order. */
export function renderDown(ops: RowOp[]): string {
  return sortOps(ops).reverse().map(downStatement).join('\n\n')
}

export function renderFile(ops: RowOp[], header: string[]): string {
  const up = renderUp(ops)
  const down = renderDown(ops)
  return `${header.map((h) => `-- ${h}`).join('\n')}\n\n-- migrate:up\n\n${up}\n\n-- migrate:down\n\n${down}\n`
}
