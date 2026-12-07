import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { paths } from '../config.ts'

/**
 * The workshop's own SQLite store. Drafts, source evidence, change signals, corrections,
 * the queue and export history live here. PostgreSQL is the catalogue; this is not.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY,
  path_key TEXT NOT NULL,
  path_original TEXT NOT NULL,
  extract_name TEXT NOT NULL,
  auto_name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  category TEXT NOT NULL,
  grp TEXT NOT NULL,
  item_type TEXT,
  subtype TEXT,
  character_id TEXT,
  family TEXT,
  named INTEGER NOT NULL DEFAULT 0,
  origin TEXT NOT NULL DEFAULT '',
  has_object INTEGER NOT NULL DEFAULT 0,
  auto_reason TEXT,
  auto_stage TEXT,
  auto_keeper TEXT,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS candidates_grp ON candidates (grp, item_type, subtype);

CREATE TABLE IF NOT EXISTS candidate_records (
  candidate_id TEXT NOT NULL,
  sort INTEGER NOT NULL,
  record_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  file TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (candidate_id, sort)
);

CREATE TABLE IF NOT EXISTS corrections (
  candidate_id TEXT PRIMARY KEY,
  state TEXT,
  state_reason TEXT,
  state_at TEXT,
  item_type TEXT,
  subtype TEXT,
  character_id TEXT,
  type_set INTEGER NOT NULL DEFAULT 0,
  name TEXT,
  name_at TEXT,
  image_path TEXT,
  image_set INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS attention (
  candidate_id TEXT PRIMARY KEY,
  step TEXT NOT NULL,
  message TEXT NOT NULL,
  detail TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY,
  candidate_id TEXT NOT NULL,
  url TEXT NOT NULL,
  site TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'active',
  added_by TEXT NOT NULL,
  note TEXT,
  added_at TEXT NOT NULL,
  UNIQUE (candidate_id, url)
);

CREATE TABLE IF NOT EXISTS library_pages (
  id INTEGER PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  site TEXT NOT NULL,
  added_from TEXT,
  added_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS library_links (
  id INTEGER PRIMARY KEY,
  page_id INTEGER NOT NULL,
  target_kind TEXT NOT NULL,
  target_value TEXT NOT NULL,
  added_at TEXT NOT NULL,
  UNIQUE (page_id, target_kind, target_value)
);

CREATE TABLE IF NOT EXISTS captures (
  url TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  html TEXT,
  title TEXT,
  method TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  facts TEXT,
  facts_hash TEXT,
  signal TEXT,
  needs_recapture INTEGER NOT NULL DEFAULT 0,
  recapture_reason TEXT,
  checked_at TEXT
);

CREATE TABLE IF NOT EXISTS proofs (kind TEXT PRIMARY KEY, data TEXT NOT NULL, at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS drafts (
  candidate_id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  revision INTEGER NOT NULL DEFAULT 1,
  approved_data TEXT,
  approved_at TEXT,
  agent TEXT,
  model TEXT,
  written_at TEXT,
  edited_at TEXT,
  facts_hash TEXT,
  exported_revision INTEGER,
  exported_file TEXT,
  exported_at TEXT
);

CREATE TABLE IF NOT EXISTS queue (
  candidate_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  selected INTEGER NOT NULL DEFAULT 1,
  added_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS migration_tests (
  id INTEGER PRIMARY KEY,
  sql_hash TEXT NOT NULL,
  history_hash TEXT NOT NULL,
  selection TEXT NOT NULL,
  ok INTEGER NOT NULL,
  output TEXT NOT NULL,
  file_name TEXT NOT NULL,
  sql TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exports (
  id INTEGER PRIMARY KEY,
  file TEXT NOT NULL,
  path TEXT NOT NULL,
  sql_hash TEXT NOT NULL,
  selection TEXT NOT NULL,
  kind TEXT NOT NULL,
  images TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY,
  job TEXT NOT NULL,
  scope TEXT NOT NULL,
  label TEXT NOT NULL,
  refetch INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  items TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  shared_done TEXT NOT NULL DEFAULT '[]',
  current TEXT,
  step TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`

let db: DatabaseSync | null = null

export function getDb(): DatabaseSync {
  if (db) return db
  const file = paths().sqlite
  fs.mkdirSync(paths().store, { recursive: true })
  db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = OFF;')
  db.exec(SCHEMA)
  copyOldShared(db)
  dropMaps(db)
  ensureColumns(db, 'drafts', { prose_model: 'TEXT', published: 'TEXT', facts: 'TEXT', inputs_hash: 'TEXT' })
  ensureColumns(db, 'sources', { checked_at: 'TEXT' })
  // A completed Find pages, per candidate. The first time, a candidate the agent already found pages for counts as found.
  const hadFinds = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'finds'").get()
  db.exec('CREATE TABLE IF NOT EXISTS finds (candidate_id TEXT PRIMARY KEY, found_at TEXT NOT NULL, pages INTEGER NOT NULL)')
  if (!hadFinds) db.exec("INSERT OR IGNORE INTO finds SELECT candidate_id, MIN(added_at), COUNT(*) FROM sources WHERE added_by = 'agent' GROUP BY candidate_id")
  ensureColumns(db, 'captures', { card_src: 'TEXT', card_file: 'TEXT', card_hash: 'TEXT', card_reading: 'TEXT' })
  // The legendary and pearlescent rarities the extract states, by asset path (extract/rarity.ts).
  db.exec('CREATE TABLE IF NOT EXISTS extract_rarities (path_key TEXT PRIMARY KEY, rarity TEXT NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS extract_rarity_ranges (path_key TEXT PRIMARY KEY, min_level INTEGER NOT NULL, max_level INTEGER NOT NULL, by_stats INTEGER NOT NULL DEFAULT 0)')
  // Rows the operator added by hand (manual-rows.ts), put back after each extract import.
  db.exec('CREATE TABLE IF NOT EXISTS manual_rows (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, added_at TEXT NOT NULL)')
  // Source images were collected here once; that feature is gone.
  db.exec('DROP TABLE IF EXISTS source_images')
  return db
}

/**
 * Shared pages used to sit in shared_sources, one row per page and place. They go into the page
 * library once: each URL becomes a library page, each place a link. The oldest stores had
 * item_type, subtype and character places; a character becomes its class mods and artifacts.
 */
function copyOldShared(d: DatabaseSync): void {
  if (!d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'shared_sources'").get()) return
  const old = d.prepare('SELECT url, site, scope_kind, scope_value, added_at FROM shared_sources ORDER BY id').all() as { url: string; site: string; scope_kind: string; scope_value: string; added_at: string }[]
  const page = d.prepare('INSERT OR IGNORE INTO library_pages (url, site, added_from, added_at) VALUES (?, ?, NULL, ?)')
  const idOf = d.prepare('SELECT id FROM library_pages WHERE url = ?')
  const link = d.prepare('INSERT OR IGNORE INTO library_links (page_id, target_kind, target_value, added_at) VALUES (?, ?, ?, ?)')
  const dropOwn = d.prepare("DELETE FROM sources WHERE url = ? AND state = 'active' RETURNING candidate_id")
  for (const r of old) {
    page.run(r.url, r.site, r.added_at)
    const id = (idOf.get(r.url) as { id: number }).id
    const scopes: [string, string][] =
      r.scope_kind === 'item_type' || r.scope_kind === 'subtype' ? [['group', r.scope_value]]
      : r.scope_kind === 'character' ? [['group', `class-mod/${r.scope_value}`], ['group', `artifact/${r.scope_value}`]]
      : [[r.scope_kind, r.scope_value]]
    for (const [kind, value] of scopes) link.run(id, kind, value, r.added_at)
    // A row that still had the page as its own links to it instead.
    for (const o of dropOwn.all(r.url) as { candidate_id: string }[]) link.run(id, 'item', o.candidate_id, r.added_at)
  }
  d.exec('DROP TABLE shared_sources')
}

/**
 * Maps were a group once: the game's internal level names, one row per name. No catalogue
 * table holds them, so an older store's map rows go, with anything kept against them.
 */
function dropMaps(d: DatabaseSync): void {
  if (!d.prepare("SELECT 1 FROM candidates WHERE grp = 'map' LIMIT 1").get()) return
  d.exec(`
    DELETE FROM candidate_records WHERE candidate_id IN (SELECT id FROM candidates WHERE grp = 'map');
    DELETE FROM corrections WHERE candidate_id IN (SELECT id FROM candidates WHERE grp = 'map');
    DELETE FROM attention WHERE candidate_id IN (SELECT id FROM candidates WHERE grp = 'map');
    DELETE FROM candidates WHERE grp = 'map';
  `)
}

/** A later build adds a column to a table an older store already has. */
function ensureColumns(d: DatabaseSync, table: string, columns: Record<string, string>): void {
  const have = new Set((d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((r) => r.name))
  for (const [name, type] of Object.entries(columns)) if (!have.has(name)) d.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
}

export function closeDb(): void {
  if (!db) return
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } catch {
    /* closing anyway */
  }
  db.close()
  db = null
}

export function now(): string {
  return new Date().toISOString()
}

export function tx<T>(fn: () => T): T {
  const d = getDb()
  d.exec('BEGIN')
  try {
    const out = fn()
    d.exec('COMMIT')
    return out
  } catch (error) {
    d.exec('ROLLBACK')
    throw error
  }
}

export function metaGet(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? null
}

export function metaSet(key: string, value: string): void {
  getDb().prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

export function settingGet(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? null
}

export function settingSet(key: string, value: string): void {
  getDb().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

export function all<T>(sql: string, ...params: (string | number | null)[]): T[] {
  return getDb().prepare(sql).all(...params) as T[]
}

export function one<T>(sql: string, ...params: (string | number | null)[]): T | undefined {
  return getDb().prepare(sql).get(...params) as T | undefined
}

export function run(sql: string, ...params: (string | number | null)[]): { changes: number } {
  const result = getDb().prepare(sql).run(...params)
  return { changes: Number(result.changes) }
}
