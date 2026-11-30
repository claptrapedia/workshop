/** PostgreSQL literals for the exported file. Every value in the SQL goes through here. */

export type Value = string | number | boolean | null

export function literal(value: Value | undefined): string {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Cannot write ${value} as a SQL number.`)
    return String(value)
  }
  if (value.includes('\0')) throw new Error('A text value contains a NUL byte.')
  return `'${value.replace(/'/g, "''")}'`
}

export function ident(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Not a plain identifier: ${name}`)
  return name === 'position' ? '"position"' : name
}

/** Two values are the same catalogue fact. Numbers from PostgreSQL may arrive as strings. */
export function same(a: unknown, b: unknown): boolean {
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true
  if (a === null || a === undefined || b === null || b === undefined) return false
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b)
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b)
  return String(a) === String(b)
}
