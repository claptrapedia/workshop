import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { MigrationView } from '../shared/types.ts'
import { slug } from './classify.ts'
import { getDb } from './db.ts'
import { autoImage, imageFiles } from './images.ts'
import { imgDir, root } from './paths.ts'
import { researchView } from './research.ts'

const CONTAINER = 'claptrapedia-workshop-test'
const VOLUME = 'claptrapedia-workshop-test'
const CATALOGUE = 'claptrapedia'

type PublishedItem = {
  dlc_id: string | null
  slug: string
  name: string
  item_type_id: string
  subtype_id: string | null
  character_id: string | null
  plain: boolean
  projectile_min: number | null
  projectile_max: number | null
  summary: string
  description: string | null
  notes: string | null
}

type Catalogue = {
  item: PublishedItem | null
  manufacturerId: string | null
  elementId: string | null
  rarityId: string | null
  subtypeId: string | null
  manufacturers: string[]
  elements: string[]
  rarities: string[]
  references: string[]
  imagePath: string | null
}

type RunOptions = {
  cwd?: string
  env?: NodeJS.ProcessEnv
}

export type MigrationIO = {
  catalogue?: Catalogue
  exec?: (command: string, args: string[], options?: RunOptions) => string
}

type TestRecord = {
  candidateId: string
  filename: string
  sql: string
  history: string
  draftHash: string
  testedAt: string
  exportedAt: string | null
  exportedPath: string | null
  result: string | null
}

type Plan = {
  sql: string
  notes: string[]
  draftHash: string
  imagePath: string | null
  changed: boolean
  fileKey: string
  label: string
}

let envLoaded = false

export function migrationView(candidateId: string, io?: MigrationIO): MigrationView {
  loadEnv()
  const config = workshopConfig()
  const plan = buildPlan(candidateId, io)
  const tested = readTest(candidateId)
  const onDisk = namedFile(config.migrationsDir, plan.fileKey)
  if (!plan.changed) {
    const filename = onDisk ?? 'already-applied'
    const exportedPath = onDisk ? path.join(config.migrationsDir, onDisk) : null
    return {
      candidateId,
      databaseDir: config.databaseDir,
      destination: exportedPath ?? config.migrationsDir,
      filename,
      sql: plan.sql,
      notes: [...plan.notes, `${plan.label} is already in the catalogue. This migration changes nothing.`],
      queued: queued(candidateId),
      tested: true,
      changed: false,
      exportedPath,
      result: null,
    }
  }
  const history = historyFingerprint(config.migrationsDir, onDisk ? { filename: onDisk, sql: plan.sql } : tested)
  const fresh = matches(tested, plan, history)
  const filename = onDisk ?? (fresh ? tested.filename : freeName(config.migrationsDir, plan.fileKey))
  const exportedPath = onDisk ? path.join(config.migrationsDir, onDisk) : null
  return {
    candidateId,
    databaseDir: config.databaseDir,
    destination: path.join(config.migrationsDir, filename),
    filename,
    sql: plan.sql,
    notes: plan.notes,
    queued: queued(candidateId),
    tested: fresh,
    changed: true,
    exportedPath,
    result: fresh ? tested.result : null,
  }
}

export function queueMigration(candidateId: string, io?: MigrationIO): MigrationView {
  migrationView(candidateId, io)
  getDb()
    .prepare(
      `INSERT INTO queue (id, body) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
    )
    .run(candidateId, JSON.stringify({ candidateId, queuedAt: new Date().toISOString() }))
  return migrationView(candidateId, io)
}

export async function testMigration(candidateId: string, io?: MigrationIO): Promise<MigrationView> {
  loadEnv()
  const config = workshopConfig()
  const plan = buildPlan(candidateId, io)
  if (!plan.changed) return migrationView(candidateId, io)
  if (!queued(candidateId)) throw new Error('Add the approved draft to the queue before testing it.')
  const previous = readTest(candidateId)
  const existingName = migrationNamed(config.migrationsDir, plan.sql)
  const history = historyFingerprint(config.migrationsDir, existingName ? { filename: existingName, sql: plan.sql } : null)
  const filename =
    existingName ??
    (matches(previous, plan, history) && !existsSync(path.join(config.migrationsDir, previous.filename))
      ? previous.filename
      : freeName(config.migrationsDir, plan.fileKey))
  const dir = mkdtempSync(path.join(tmpdir(), 'workshop-migrate-'))
  removeTestDatabase(io)
  try {
    cpSync(config.migrationsDir, dir, { recursive: true })
    const file = path.join(dir, filename)
    if (!existingName) {
      if (existsSync(file)) throw new Error(`A migration named ${filename} is already in ${config.migrationsDir}.`)
      writeFileSync(file, plan.sql)
    }
    startTestDatabase(io)
    await waitReady(io)
    run(config.dbmate, ['--url', withSsl(config.testUrl), '--migrations-dir', dir, '--no-dump-schema', 'up'], io)
    const result = appliedRows(plan.fileKey, io)
    writeTest({
      candidateId,
      filename,
      sql: plan.sql,
      history,
      draftHash: plan.draftHash,
      testedAt: new Date().toISOString(),
      exportedAt: existingName ? new Date().toISOString() : null,
      exportedPath: existingName ? path.join(config.migrationsDir, existingName) : null,
      result,
    })
    return migrationView(candidateId, io)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    removeTestDatabase(io)
  }
}

export function exportMigration(candidateId: string, io?: MigrationIO): MigrationView {
  loadEnv()
  const config = workshopConfig()
  const plan = buildPlan(candidateId, io)
  if (!plan.changed) throw new Error(`This migration changes nothing. ${plan.label} is already in the catalogue.`)
  const tested = readTest(candidateId)
  const history = historyFingerprint(config.migrationsDir, tested)
  const onDisk = namedFile(config.migrationsDir, plan.fileKey)
  if (onDisk) throw new Error(`A ${plan.label} migration is already in ${path.join(config.migrationsDir, onDisk)}.`)
  if (!matches(tested, plan, history)) {
    throw new Error('Test this migration before exporting it. A change since the last test needs a new test.')
  }
  const destination = path.join(config.migrationsDir, tested.filename)
  if (existsSync(destination)) throw new Error(`${destination} already exists. The tested file was not written.`)
  writeFileSync(destination, tested.sql)
  if (plan.imagePath) copyImage(plan.imagePath, config.siteDir)
  const exported = { ...tested, exportedAt: new Date().toISOString(), exportedPath: destination }
  writeTest(exported)
  getDb()
    .prepare(
      `INSERT INTO export_history (id, body) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
    )
    .run(`export:${candidateId}`, JSON.stringify(exported))
  getDb().prepare('DELETE FROM queue WHERE id = ?').run(candidateId)
  return migrationView(candidateId, io)
}

export function applyLocally(io?: MigrationIO): string {
  loadEnv()
  const config = workshopConfig()
  const script = path.join(config.databaseDir, 'scripts', 'migrate.js')
  if (!existsSync(script)) throw new Error(`The database migrate script is missing: ${script}`)
  const bin = path.join(config.databaseDir, 'node_modules', '.bin')
  return run(process.execPath, [script, 'migrate'], io, {
    cwd: config.databaseDir,
    env: {
      ...process.env,
      DATABASE_URL: withSsl(config.databaseUrl),
      PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}`,
    },
  })
}

function buildPlan(candidateId: string, io?: MigrationIO): Plan {
  const view = researchView(candidateId)
  const draft = view.draft
  if (!draft?.approved) throw new Error('Approve the draft before building a migration.')
  if (/[\n\r]/.test(draft.summary)) throw new Error('The summary has to stay on one line.')
  const summary = draft.summary.trim()
  if (!summary) throw new Error('The draft needs a one-line summary before it can be exported.')
  const description = draft.description.trim()
  const itemNotes = draft.notes.trim()
  const name = draft.name.trim()
  if (!name) throw new Error('The draft has no name.')
  const id = slug(name)
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(`“${name}” is not a catalogue slug.`)
  const catalogue = readCatalogue(
    id,
    {
      manufacturer: token(draft.manufacturer),
      element: token(draft.element),
      rarity: token(draft.rarity),
    },
    view.itemType,
    view.subtype,
    io,
  )
  if (view.subtype && !catalogue.subtypeId) throw new Error(`The catalogue has no ${view.itemType} subtype ${view.subtype}.`)
  if ((view.itemType === 'class-mod' || view.itemType === 'artifact') && !view.characterId) {
    throw new Error('This item needs a character before it can be exported.')
  }
  const notes: string[] = []
  const imagePath = cardImage(candidateId, name, view.itemType)
  if (!imagePath) notes.push('No card image is selected, so the migration has no image row.')
  if (draft.damage.trim()) {
    notes.push(
      view.itemType === 'shield'
        ? 'Capacity stays off this migration. A shield roll also needs recharge rate and recharge delay.'
        : 'Damage stays off this migration. A card roll also needs accuracy, fire rate and magazine.',
    )
  }
  const item: PublishedItem = {
    dlc_id: null,
    slug: id,
    name,
    item_type_id: view.itemType,
    subtype_id: view.subtype,
    character_id: view.characterId,
    plain: false,
    projectile_min: null,
    projectile_max: null,
    summary,
    description: description || null,
    notes: itemNotes || null,
  }
  const lines = [`-- ${id}`, insertItem(id, item, catalogue.item)]
  const undo: string[] = []
  const itemUndo = catalogue.item ? restoreItem(id, catalogue.item, item) : deleteItem(id)
  if (itemUndo) undo.push(itemUndo)
  const manufacturer = link(draft.manufacturer, catalogue.manufacturerId, 'manufacturer', notes)
  if (manufacturer && !catalogue.manufacturers.includes(manufacturer)) {
    lines.push(insertLink('item_manufacturers', 'manufacturer_id', id, manufacturer))
    undo.push(deleteLink('item_manufacturers', 'manufacturer_id', id, manufacturer))
  }
  const element = link(draft.element, catalogue.elementId, 'element', notes)
  if (element && !catalogue.elements.includes(element)) {
    lines.push(insertLink('item_elements', 'element_id', id, element))
    undo.push(deleteLink('item_elements', 'element_id', id, element))
  }
  const rarity = link(draft.rarity, catalogue.rarityId, 'rarity', notes)
  if (rarity && !catalogue.rarities.includes(rarity)) {
    lines.push(insertLink('item_rarities', 'rarity_id', id, rarity))
    undo.push(deleteLink('item_rarities', 'rarity_id', id, rarity))
  }
  if (imagePath && imagePath !== catalogue.imagePath) {
    lines.push(insertImage(id, imagePath, catalogue.imagePath))
    undo.push(catalogue.imagePath ? restoreImage(id, catalogue.imagePath) : deleteImage(id))
  }
  for (const source of view.sources.filter((row) => !row.rejected)) {
    if (catalogue.references.includes(source.url)) continue
    lines.push(insertReference(id, source.url))
    undo.push(deleteReference(id, source.url))
  }
  undo.reverse()
  const sql = `-- migrate:up\n\n${lines.join('\n\n')}\n\n-- migrate:down\n${undo.length ? `\n${undo.join('\n\n')}\n` : ''}`
  const draftHash = createHash('sha256')
    .update(
      JSON.stringify({
        name,
        summary,
        description,
        notes: itemNotes,
        manufacturer: token(draft.manufacturer),
        element: token(draft.element),
        rarity: token(draft.rarity),
        imagePath,
        urls: view.sources.filter((row) => !row.rejected).map((row) => row.url).sort(),
        catalogue,
      }),
    )
    .digest('hex')
  return { sql, notes, draftHash, imagePath, changed: undo.length > 0, fileKey: id, label: name }
}

function insertItem(id: string, item: PublishedItem, published: PublishedItem | null): string {
  const columns = [
    'id',
    'game_id',
    'dlc_id',
    'slug',
    'name',
    'item_type_id',
    'subtype_id',
    'character_id',
    'plain',
    'projectile_min',
    'projectile_max',
    'summary',
    'description',
    'notes',
  ]
  const values: Record<string, string | number | boolean | null> = {
    id,
    game_id: 'borderlands',
    ...item,
  }
  const updates = columns.filter((column) => column !== 'id' && column !== 'game_id' && differs(published, column, values[column] ?? null))
  const update = updates.length
    ? `ON CONFLICT ("id", "game_id") DO UPDATE SET\n  ${updates.map((column) => `"${column}" = EXCLUDED."${column}"`).join(',\n  ')}`
    : 'ON CONFLICT ("id", "game_id") DO NOTHING'
  return `INSERT INTO catalogue.items (${columns.map((column) => `"${column}"`).join(', ')})\nVALUES (${columns.map((column) => literal(values[column] ?? null)).join(', ')})\n${update};`
}

function insertLink(table: string, column: string, id: string, value: string): string {
  return `INSERT INTO catalogue.${table} ("item_id", "game_id", "${column}")\nVALUES (${literal(id)}, 'borderlands', ${literal(value)})\nON CONFLICT ("item_id", "game_id", "${column}") DO NOTHING;`
}

function insertImage(id: string, imagePath: string, published: string | null): string {
  const update = published
    ? `ON CONFLICT ("item_id", "game_id", "kind") DO UPDATE SET\n  "path" = EXCLUDED."path"`
    : 'ON CONFLICT ("item_id", "game_id", "kind") DO NOTHING'
  return `INSERT INTO catalogue.item_images ("item_id", "game_id", "kind", "path")\nVALUES (${literal(id)}, 'borderlands', 'card', ${literal(imagePath)})\n${update};`
}

function insertReference(id: string, url: string): string {
  return `INSERT INTO catalogue.item_references ("item_id", "game_id", "url")\nVALUES (${literal(id)}, 'borderlands', ${literal(url)})\nON CONFLICT ("item_id", "game_id", "url") DO NOTHING;`
}

function restoreItem(id: string, published: PublishedItem, item: PublishedItem): string | null {
  const columns = [
    'dlc_id',
    'slug',
    'name',
    'item_type_id',
    'subtype_id',
    'character_id',
    'plain',
    'projectile_min',
    'projectile_max',
    'summary',
    'description',
    'notes',
  ]
  const values: Record<string, string | number | boolean | null> = { ...item }
  const restores = columns.filter((column) => differs(published, column, values[column] ?? null))
  if (!restores.length) return null
  const sets = restores.map((column) => `"${column}" = ${literal(published[column as keyof PublishedItem])}`)
  return `UPDATE catalogue.items SET\n  ${sets.join(',\n  ')}\nWHERE "id" = ${literal(id)} AND "game_id" = 'borderlands';`
}

function deleteItem(id: string): string {
  return `DELETE FROM catalogue.items WHERE "id" = ${literal(id)} AND "game_id" = 'borderlands';`
}

function deleteLink(table: string, column: string, id: string, value: string): string {
  return `DELETE FROM catalogue.${table} WHERE "item_id" = ${literal(id)} AND "game_id" = 'borderlands' AND "${column}" = ${literal(value)};`
}

function deleteImage(id: string): string {
  return `DELETE FROM catalogue.item_images WHERE "item_id" = ${literal(id)} AND "game_id" = 'borderlands' AND "kind" = 'card';`
}

function restoreImage(id: string, imagePath: string): string {
  return `UPDATE catalogue.item_images SET\n  "path" = ${literal(imagePath)}\nWHERE "item_id" = ${literal(id)} AND "game_id" = 'borderlands' AND "kind" = 'card';`
}

function deleteReference(id: string, url: string): string {
  return `DELETE FROM catalogue.item_references WHERE "item_id" = ${literal(id)} AND "game_id" = 'borderlands' AND "url" = ${literal(url)};`
}

function differs(published: PublishedItem | null, column: string, value: string | number | boolean | null): boolean {
  if (!published) return true
  const current = published[column as keyof PublishedItem]
  return current !== value
}

function link(label: string, id: string | null, kind: string, notes: string[]): string | null {
  if (!label.trim()) return null
  if (!id) {
    notes.push(`${kind[0]?.toUpperCase()}${kind.slice(1)} “${label.trim()}” is not a catalogue id, so that row was left out.`)
    return null
  }
  return id
}

function readCatalogue(
  id: string,
  wanted: { manufacturer: string; element: string; rarity: string },
  itemType: string,
  subtype: string | null,
  io?: MigrationIO,
): Catalogue {
  if (io?.catalogue) return io.catalogue
  const subtypeSql = subtype
    ? `(SELECT s.id FROM catalogue.item_subtypes s WHERE s.id = ${literal(subtype)} AND s.item_type_id = ${literal(itemType)})`
    : 'NULL'
  const sql = `SELECT json_build_object(
    'item', (SELECT row_to_json(i) FROM catalogue.items i WHERE i.id = ${literal(id)} AND i.game_id = 'borderlands'),
    'manufacturerId', (SELECT m.id FROM catalogue.manufacturers m WHERE m.id = ${literal(wanted.manufacturer)} OR lower(m.name) = ${literal(wanted.manufacturer)} LIMIT 1),
    'elementId', (SELECT e.id FROM catalogue.elements e WHERE e.id = ${literal(wanted.element)} OR lower(e.name) = ${literal(wanted.element)} LIMIT 1),
    'rarityId', (SELECT r.id FROM catalogue.rarities r WHERE r.id = ${literal(wanted.rarity)} OR lower(r.name) = ${literal(wanted.rarity)} LIMIT 1),
    'subtypeId', ${subtypeSql},
    'manufacturers', COALESCE((SELECT json_agg(manufacturer_id ORDER BY manufacturer_id) FROM catalogue.item_manufacturers WHERE item_id = ${literal(id)} AND game_id = 'borderlands'), '[]'::json),
    'elements', COALESCE((SELECT json_agg(element_id ORDER BY element_id) FROM catalogue.item_elements WHERE item_id = ${literal(id)} AND game_id = 'borderlands'), '[]'::json),
    'rarities', COALESCE((SELECT json_agg(rarity_id ORDER BY rarity_id) FROM catalogue.item_rarities WHERE item_id = ${literal(id)} AND game_id = 'borderlands'), '[]'::json),
    'references', COALESCE((SELECT json_agg(url ORDER BY url) FROM catalogue.item_references WHERE item_id = ${literal(id)} AND game_id = 'borderlands'), '[]'::json),
    'imagePath', (SELECT path FROM catalogue.item_images WHERE item_id = ${literal(id)} AND game_id = 'borderlands' AND kind = 'card')
  );`
  const text = run('docker', [
    'exec',
    CATALOGUE,
    'psql',
    '-U',
    'claptrapedia',
    '-d',
    'claptrapedia',
    '-v',
    'ON_ERROR_STOP=1',
    '-At',
    '-c',
    sql,
  ])
  return JSON.parse(text) as Catalogue
}

function appliedRows(id: string, io?: MigrationIO): string {
  const text = run('docker', [
    'exec',
    CONTAINER,
    'psql',
    '-U',
    'claptrapedia',
    '-d',
    'claptrapedia',
    '-v',
    'ON_ERROR_STOP=1',
    '-At',
    '-c',
    `SELECT json_build_object(
      'item', (SELECT name || ' · ' || summary FROM catalogue.items WHERE id = ${literal(id)} AND game_id = 'borderlands'),
      'manufacturer', (SELECT manufacturer_id FROM catalogue.item_manufacturers WHERE item_id = ${literal(id)} AND game_id = 'borderlands'),
      'element', (SELECT element_id FROM catalogue.item_elements WHERE item_id = ${literal(id)} AND game_id = 'borderlands'),
      'rarity', (SELECT rarity_id FROM catalogue.item_rarities WHERE item_id = ${literal(id)} AND game_id = 'borderlands'),
      'image', (SELECT path FROM catalogue.item_images WHERE item_id = ${literal(id)} AND game_id = 'borderlands' AND kind = 'card'),
      'references', (SELECT count(*) FROM catalogue.item_references WHERE item_id = ${literal(id)} AND game_id = 'borderlands')
    );`,
  ], io)
  return text.trim()
}

function cardImage(candidateId: string, name: string, itemType: string): string | null {
  const row = getDb()
    .prepare(
      `SELECT c.path AS path, c.character_id AS characterId,
              r.character_set AS characterSet, r.character_id AS overrideCharacter,
              r.image_set AS imageSet, r.image_path AS imagePath
       FROM candidates c
       LEFT JOIN corrections r ON r.candidate_id = c.id
       WHERE c.id = ?`,
    )
    .get(candidateId) as
    | {
        path: string
        characterId: string | null
        characterSet: number | bigint | null
        overrideCharacter: string | null
        imageSet: number | bigint | null
        imagePath: string | null
      }
    | undefined
  if (Number(row?.imageSet ?? 0) === 1) {
    return row?.imagePath && imageFiles().has(row.imagePath) ? row.imagePath : null
  }
  const characterId = Number(row?.characterSet ?? 0) === 1 ? row?.overrideCharacter : row?.characterId
  return autoImage(itemType, name, { characterId, path: row?.path })
}

function copyImage(imagePath: string, siteDir: string): void {
  const source = path.join(imgDir, imagePath)
  if (!existsSync(source)) return
  const destination = path.join(siteDir, 'public', 'img', imagePath)
  if (existsSync(destination) && readFileSync(source).equals(readFileSync(destination))) return
  mkdirSync(path.dirname(destination), { recursive: true })
  writeFileSync(destination, readFileSync(source))
}

function workshopConfig(): {
  databaseDir: string
  migrationsDir: string
  siteDir: string
  databaseUrl: string
  testUrl: string
  dbmate: string
} {
  loadEnv()
  const databaseDir = requireDir('CLAPTRAPEDIA_DATABASE_DIR')
  const siteDir = requireDir('CLAPTRAPEDIA_SITE_DIR')
  const migrationsDir = path.join(databaseDir, 'db', 'migrations')
  const schema = path.join(databaseDir, 'db', 'schema.sql')
  if (!existsSync(migrationsDir)) throw new Error(`The migrations directory is missing: ${migrationsDir}`)
  if (!existsSync(schema)) throw new Error(`db/schema.sql is missing: ${schema}`)
  const dbmate = path.join(databaseDir, 'node_modules', '.bin', 'dbmate')
  if (!existsSync(dbmate)) throw new Error(`dbmate is missing: ${dbmate}`)
  return {
    databaseDir,
    migrationsDir,
    siteDir,
    databaseUrl: requirePort('CLAPTRAPEDIA_DATABASE_URL', '5432'),
    testUrl: requirePort('CLAPTRAPEDIA_TEST_DATABASE_URL', '5433'),
    dbmate,
  }
}

function requireDir(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set. The workshop expected that path in the environment.`)
  const resolved = path.resolve(value)
  if (!existsSync(resolved)) throw new Error(`${name} does not exist: ${resolved}`)
  return resolved
}

function requirePort(name: string, port: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set. The workshop expected postgres://claptrapedia:claptrapedia@127.0.0.1:${port}/claptrapedia`)
  if (!value.includes(`127.0.0.1:${port}`) && !value.includes(`localhost:${port}`)) {
    throw new Error(`${name} must point at 127.0.0.1:${port}.`)
  }
  return value
}

function loadEnv(): void {
  if (envLoaded) return
  envLoaded = true
  const file = path.join(root, '.env')
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 1) continue
    const key = trimmed.slice(0, eq)
    if (process.env[key] === undefined) process.env[key] = trimmed.slice(eq + 1)
  }
}

function namedFile(dir: string, fileKey: string): string | null {
  const names = readdirSync(dir)
    .filter((name) => new RegExp(`^\\d{14}_DATA_bl1_${fileKey}\\.sql$`).test(name))
    .sort()
  return names.at(-1) ?? null
}

function migrationNamed(dir: string, sql: string): string | null {
  const found = readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .find((name) => readFileSync(path.join(dir, name), 'utf8') === sql)
  return found ?? null
}

function historyFingerprint(dir: string, aside?: { filename: string; sql: string } | null): string {
  const hash = createHash('sha256')
  for (const name of readdirSync(dir).filter((entry) => entry.endsWith('.sql')).sort()) {
    const bytes = readFileSync(path.join(dir, name))
    if (aside && name === aside.filename && bytes.toString('utf8') === aside.sql) continue
    hash.update(name)
    hash.update(bytes)
  }
  return hash.digest('hex')
}

function freeName(dir: string, fileKey: string): string {
  let stamp = utcStamp(new Date())
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const filename = `${stamp}_DATA_bl1_${fileKey}.sql`
    const taken = readdirSync(dir).some((entry) => entry.startsWith(`${stamp}_`))
    if (!taken) return filename
    stamp = String(Number(stamp) + 1)
  }
  throw new Error(`A ${fileKey} migration version is already in ${dir}.`)
}

function utcStamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
}

function matches(record: TestRecord | null, plan: Plan, history: string): record is TestRecord {
  return Boolean(record && record.sql === plan.sql && record.history === history && record.draftHash === plan.draftHash)
}

function queued(candidateId: string): boolean {
  const row = getDb().prepare('SELECT id FROM queue WHERE id = ?').get(candidateId)
  return Boolean(row)
}

function readTest(candidateId: string): TestRecord | null {
  const row = getDb().prepare('SELECT body FROM export_history WHERE id = ?').get(`test:${candidateId}`) as
    | { body: string }
    | undefined
  if (!row) return null
  try {
    return JSON.parse(row.body) as TestRecord
  } catch {
    return null
  }
}

function writeTest(record: TestRecord): void {
  getDb()
    .prepare(
      `INSERT INTO export_history (id, body) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
    )
    .run(`test:${record.candidateId}`, JSON.stringify(record))
}

function startTestDatabase(io?: MigrationIO): void {
  run('docker', [
    'run',
    '-d',
    '--name',
    CONTAINER,
    '--publish',
    '127.0.0.1:5433:5432',
    '--env',
    'POSTGRES_USER=claptrapedia',
    '--env',
    'POSTGRES_PASSWORD=claptrapedia',
    '--env',
    'POSTGRES_DB=claptrapedia',
    '--volume',
    `${VOLUME}:/var/lib/postgresql/data`,
    'claptrapedia-postgres:17.2',
  ], io)
}

function removeTestDatabase(io?: MigrationIO): void {
  const remove = (args: string[]) => {
    try {
      if (io?.exec) io.exec('docker', args)
      else execFileSync('docker', args, { stdio: 'ignore' })
    } catch {
      // The test container or its volume is already gone.
    }
  }
  remove(['rm', '-f', '-v', CONTAINER])
  remove(['volume', 'rm', VOLUME])
}

async function waitReady(io?: MigrationIO): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const args = ['exec', CONTAINER, 'pg_isready', '-U', 'claptrapedia', '-d', 'claptrapedia']
      if (io?.exec) io.exec('docker', args)
      else execFileSync('docker', args, { stdio: 'ignore' })
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
  throw new Error('The test database on 127.0.0.1:5433 did not become ready.')
}

function run(command: string, args: string[], io?: MigrationIO, options?: RunOptions): string {
  try {
    const output = io?.exec
      ? io.exec(command, args, options)
      : execFileSync(command, args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, cwd: options?.cwd, env: options?.env })
    return output.trim()
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string; message?: string }
    throw new Error([failed.stdout, failed.stderr, failed.message].map((part) => part?.trim()).filter(Boolean).join('\n'))
  }
}

function withSsl(url: string): string {
  return url.includes('sslmode=') ? url : `${url}${url.includes('?') ? '&' : '?'}sslmode=disable`
}

function literal(value: string | number | boolean | null): string {
  if (value === null) return 'NULL'
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'number') return String(value)
  return `'${value.replaceAll("'", "''")}'`
}

function token(value: string): string {
  return value.trim().toLowerCase()
}
