import fs from 'node:fs'
import path from 'node:path'
import { env } from '../config.ts'

/**
 * The database checkout. db/schema.sql is the current schema, with the COMMENT text on
 * tables and columns. It is read again whenever context is prepared for the agent and
 * before SQL is generated.
 */

export type CheckoutStatus = {
  dir: string
  schema: string
  migrations: string
  ok: boolean
  missing: string[]
}

export function checkout(): CheckoutStatus {
  const dir = env().databaseDir
  const schema = dir ? path.join(dir, 'db/schema.sql') : '(CLAPTRAPEDIA_DATABASE_DIR is not set)'
  const migrations = dir ? path.join(dir, 'db/migrations') : '(CLAPTRAPEDIA_DATABASE_DIR is not set)'
  const missing: string[] = []
  if (!dir) missing.push('CLAPTRAPEDIA_DATABASE_DIR is not set in the workshop .env. Expected /Users/keogh/Sites/claptrapedia/database.')
  else {
    if (!fs.existsSync(dir)) missing.push(`The database checkout is missing. Expected it at ${dir}.`)
    if (!fs.existsSync(schema)) missing.push(`db/schema.sql is missing. Expected ${schema}.`)
    if (!fs.existsSync(migrations)) missing.push(`db/migrations is missing. Expected ${migrations}.`)
  }
  return { dir, schema, migrations, ok: missing.length === 0, missing }
}

export class CheckoutMissing extends Error {}

export function requireCheckout(): CheckoutStatus {
  const status = checkout()
  if (!status.ok) throw new CheckoutMissing(status.missing.join(' '))
  return status
}

export type Column = { name: string; type: string; notNull: boolean; comment: string }
export type Table = { name: string; columns: Column[]; comment: string; block: string; keys: { kind: 'primary' | 'unique'; columns: string[]; nullsNotDistinct: boolean }[] }

let cache: { mtime: number; file: string; tables: Map<string, Table> } | null = null

function unquote(s: string): string {
  return s.replace(/''/g, "'")
}

export function parseSchema(sql: string): Map<string, Table> {
  const tables = new Map<string, Table>()
  for (const m of sql.matchAll(/CREATE TABLE catalogue\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
    const name = m[1]!
    const columns: Column[] = []
    for (const line of m[2]!.split('\n')) {
      const t = line.trim().replace(/,$/, '')
      if (!t || t.startsWith('CONSTRAINT')) continue
      const cm = /^"?(\w+)"?\s+(.+?)$/.exec(t)
      if (!cm) continue
      columns.push({ name: cm[1]!, type: cm[2]!.replace(/\s+NOT NULL.*$/, '').replace(/\s+DEFAULT.*$/, ''), notNull: /NOT NULL/.test(cm[2]!), comment: '' })
    }
    tables.set(name, { name, columns, comment: '', block: m[0], keys: [] })
  }
  for (const m of sql.matchAll(/COMMENT ON TABLE catalogue\.(\w+) IS '((?:[^']|'')*)';/g)) {
    const t = tables.get(m[1]!)
    if (t) t.comment = unquote(m[2]!)
  }
  for (const m of sql.matchAll(/COMMENT ON COLUMN catalogue\.(\w+)\.("?\w+"?) IS '((?:[^']|'')*)';/g)) {
    const t = tables.get(m[1]!)
    const col = t?.columns.find((c) => c.name === m[2]!.replace(/"/g, ''))
    if (col) col.comment = unquote(m[3]!)
  }
  for (const m of sql.matchAll(/ALTER TABLE ONLY catalogue\.(\w+)\s+ADD CONSTRAINT \w+ (PRIMARY KEY|UNIQUE)( NULLS NOT DISTINCT)? \(([^)]*)\)/g)) {
    const t = tables.get(m[1]!)
    if (t) t.keys.push({ kind: m[2] === 'PRIMARY KEY' ? 'primary' : 'unique', columns: m[4]!.split(',').map((c) => c.trim().replace(/"/g, '')), nullsNotDistinct: !!m[3] })
  }
  return tables
}

export type ForeignKey = { name: string; table: string; columns: string[]; references: string; refColumns: string[] }

/** Every FOREIGN KEY constraint in the schema: which table points at which. */
export function parseForeignKeys(sql: string): ForeignKey[] {
  const cols = (s: string) => s.split(',').map((c) => c.trim().replace(/"/g, ''))
  return [...sql.matchAll(/ALTER TABLE (?:ONLY )?catalogue\.(\w+)\s+ADD CONSTRAINT (\w+) FOREIGN KEY \(([^)]*)\) REFERENCES catalogue\.(\w+)\(([^)]*)\)/g)].map((m) => ({ name: m[2]!, table: m[1]!, columns: cols(m[3]!), references: m[4]!, refColumns: cols(m[5]!) }))
}

export function schemaForeignKeys(): ForeignKey[] {
  return parseForeignKeys(fs.readFileSync(requireCheckout().schema, 'utf8'))
}

export function schemaTables(): Map<string, Table> {
  const { schema } = requireCheckout()
  const mtime = fs.statSync(schema).mtimeMs
  if (cache && cache.file === schema && cache.mtime === mtime) return cache.tables
  const tables = parseSchema(fs.readFileSync(schema, 'utf8'))
  cache = { mtime, file: schema, tables }
  return tables
}

/** The schema text for the agent: the columns and the COMMENT text of the tables a prompt is about. */
export function schemaForPrompt(names: string[]): string {
  const tables = schemaTables()
  const out: string[] = []
  for (const name of names) {
    const t = tables.get(name)
    if (!t) continue
    out.push(`catalogue.${name}: ${t.comment}`)
    for (const c of t.columns) out.push(`  - ${c.name} ${c.type}${c.notNull ? ' NOT NULL' : ''}${c.comment ? `: ${c.comment}` : ''}`)
  }
  return out.join('\n')
}

export function hasColumn(table: string, column: string): boolean {
  return !!schemaTables().get(table)?.columns.some((c) => c.name === column)
}
