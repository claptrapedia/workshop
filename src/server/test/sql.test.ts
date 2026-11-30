import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

tempStore('sql')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.CLAPTRAPEDIA_DATABASE_DIR = '/Users/keogh/Sites/claptrapedia/database'

const { literal } = await import('../sql/literal.ts')
const plan = await import('../sql/plan.ts')
const { renderFile, renderUp } = await import('../sql/emit.ts')
import type { ItemDraft } from '../../shared/draft.ts'

/** An in-memory catalogue: table name to rows. */
let catalogue: Record<string, Record<string, unknown>[]> = {}
beforeEach(() => {
  catalogue = {
    keywords: [{ keyword: 'ignite' }],
    game_manufacturers: [{ game_id: 'borderlands', manufacturer_id: 'maliwan' }, { game_id: 'borderlands', manufacturer_id: 'dahl' }, { game_id: 'borderlands', manufacturer_id: 'jakobs' }],
    game_rarities: [{ game_id: 'borderlands', rarity_id: 'legendary' }],
    game_elements: [{ game_id: 'borderlands', element_id: 'incendiary' }, { game_id: 'borderlands', element_id: 'shock' }],
    item_subtypes: [{ id: 'smg', item_type_id: 'weapon' }, { id: 'healing', item_type_id: 'shield' }],
    characters: [{ id: 'lilith', game_id: 'borderlands' }],
    item_type_card_stats: [{ item_type_id: 'weapon', card_stat_id: 'accuracy' }],
    pools: [{ id: 'smg', game_id: 'borderlands' }],
  }
  plan.planDeps.rows = async (table, where) => (catalogue[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v))
})

function hellfire(over: Partial<ItemDraft> = {}): ItemDraft {
  return {
    kind: 'item', id: 'hellfire', slug: 'hellfire', name: 'Hellfire', item_type_id: 'weapon', subtype_id: 'smg', character_id: null, dlc_id: null, plain: false,
    projectile_min: null, projectile_max: null, summary: 'A Maliwan SMG that sets every target alight.', description: null, notes: null,
    manufacturers: ['maliwan'], rarities: ['legendary'], elements: [{ element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }], action_skill_id: null,
    roll: null, stat_ranges: [], skills: [], abilities: [], flavours: [], prefixes: [], aliases: [], tags: [], keywords: [], part_slots: [], parts: [],
    drops: { enemies: [], locations: [], missions: [], pools: [] }, references: ['https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'], conflicts: [],
    ...over,
  }
}

const ctx = { image: 'borderlands/weapons/hellfire.png', candidateName: 'Hellfire' }

describe('SQL literals', () => {
  test('text is quoted with doubled quotes; null, booleans and numbers are bare', () => {
    assert.equal(literal("We don't need no water..."), "'We don''t need no water...'")
    assert.equal(literal(null), 'NULL')
    assert.equal(literal(false), 'false')
    assert.equal(literal(93.5), '93.5')
    assert.throws(() => literal(Number.NaN))
  })
})

describe('the first migration for one weapon', () => {
  test('Hellfire is Maliwan, legendary and incendiary, with its card image and its references', async () => {
    const p = await plan.planItem(hellfire(), ctx, 5)
    const tables = p.ops.map((o) => o.table)
    assert.deepEqual([...new Set(tables)], ['items', 'item_images', 'item_manufacturers', 'item_rarities', 'item_elements', 'item_references'])
    const item = p.ops.find((o) => o.table === 'items')!
    assert.equal(item.kind, 'insert')
    assert.equal(item.values.dlc_id, null)
    assert.equal(item.values.plain, false)
    assert.equal(p.ops.find((o) => o.table === 'item_images')!.values.path, 'borderlands/weapons/hellfire.webp', 'the workshop PNG is published as the WebP the site serves')
    assert.equal(p.ops.find((o) => o.table === 'item_elements')!.values.multiplier_min, 4)
    const sql = renderUp(p.ops)
    assert.match(sql, /INSERT INTO catalogue\.items \(id, game_id, dlc_id, slug, name/)
    assert.match(sql, /ON CONFLICT \(id, game_id\) DO UPDATE SET/)
    assert.match(sql, /ON CONFLICT \(item_id, game_id, manufacturer_id\) DO NOTHING/)
  })

  test('no image row without a file, and a shared URL is never a reference', async () => {
    const p = await plan.planItem(hellfire(), { ...ctx, image: null }, 5)
    assert.ok(!p.ops.some((o) => o.table === 'item_images'))
    assert.equal(p.ops.filter((o) => o.table === 'item_references').length, 1)
  })

  test('a class mod lists every brand on the card; an artifact with no brand has none; a DLC item sets dlc_id', async () => {
    const catalyst = await plan.planItem(hellfire({ id: 'catalyst', slug: 'catalyst', name: 'Catalyst', item_type_id: 'class-mod', subtype_id: null, character_id: 'lilith', manufacturers: ['dahl', 'jakobs'], elements: [], dlc_id: 'general-knoxx' }), ctx, 5)
    assert.equal(catalyst.ops.filter((o) => o.table === 'item_manufacturers').length, 2)
    assert.equal(catalyst.ops.find((o) => o.table === 'items')!.values.dlc_id, 'general-knoxx')
    assert.ok(catalyst.refs.some((r) => r.table === 'dlcs'))
    const shock = await plan.planItem(hellfire({ id: 'shock', slug: 'shock', name: 'Shock', item_type_id: 'artifact', subtype_id: null, character_id: 'lilith', manufacturers: [], elements: [{ element_id: 'shock', multiplier_min: null, multiplier_max: null }] }), ctx, 5)
    assert.equal(shock.ops.filter((o) => o.table === 'item_manufacturers').length, 0)
  })

  test('the down section undoes the rows, children before the item', async () => {
    const p = await plan.planItem(hellfire(), ctx, 5)
    const file = renderFile(p.ops, ['test'])
    const down = file.split('-- migrate:down')[1]!
    assert.ok(down.indexOf('catalogue.item_references') < down.indexOf('catalogue.items\n'))
    assert.match(down, /DELETE FROM catalogue\.items\nWHERE id = 'hellfire' AND game_id = 'borderlands';/)
    assert.match(file, /^-- test\n\n-- migrate:up\n/)
  })

  test('the same revision gives the same bytes', async () => {
    const a = renderFile((await plan.planItem(hellfire(), ctx, 5)).ops, ['x'])
    const b = renderFile((await plan.planItem(hellfire(), ctx, 5)).ops, ['x'])
    assert.equal(a, b)
  })
})

describe('updates to a published row', () => {
  beforeEach(() => {
    catalogue.items = [{ id: 'hellfire', game_id: 'borderlands', dlc_id: null, slug: 'hellfire', name: 'Hellfire', item_type_id: 'weapon', subtype_id: 'smg', character_id: null, plain: false, projectile_min: null, projectile_max: null, summary: 'The published summary.', description: null, notes: null }]
    catalogue.item_manufacturers = [{ item_id: 'hellfire', game_id: 'borderlands', manufacturer_id: 'maliwan' }]
    catalogue.item_rarities = [{ item_id: 'hellfire', game_id: 'borderlands', rarity_id: 'legendary' }]
    catalogue.item_elements = [{ item_id: 'hellfire', game_id: 'borderlands', element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }]
    catalogue.item_references = [{ item_id: 'hellfire', game_id: 'borderlands', url: 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)' }]
    catalogue.item_images = [{ item_id: 'hellfire', game_id: 'borderlands', kind: 'card', path: 'borderlands/weapons/hellfire.webp' }]
  })

  test('a card published under its old .png path is updated to the .webp', async () => {
    catalogue.item_images = [{ item_id: 'hellfire', game_id: 'borderlands', kind: 'card', path: 'borderlands/weapons/hellfire.png' }]
    const p = await plan.planItem(hellfire({}), ctx, 5)
    const op = p.ops.find((o) => o.table === 'item_images')!
    assert.equal(op.kind, 'update')
    assert.equal(op.values.path, 'borderlands/weapons/hellfire.webp')
  })

  test('a reworded summary with the same facts stays out; nothing changed means already applied', async () => {
    const p = await plan.planItem(hellfire({ summary: 'A reworded sentence about the same gun.' }), ctx, 5)
    assert.equal(p.ops.length, 0)
  })

  test('a description that is still null is filled; the summary stays', async () => {
    const p = await plan.planItem(hellfire({ summary: 'Reworded.', description: 'How it works.' }), ctx, 5)
    const item = p.ops.find((o) => o.table === 'items')!
    assert.equal(item.kind, 'update')
    assert.deepEqual(item.changed, ['description'])
    assert.equal(item.values.summary, 'The published summary.')
    const sql = renderFile(p.ops, ['x'])
    assert.match(sql, /DO UPDATE SET\n {2}description = EXCLUDED\.description;/)
    assert.match(sql, /UPDATE catalogue\.items SET\n {2}description = NULL\nWHERE id = 'hellfire'/)
  })

  test('a summary that records a new fact replaces the published one; a wrong number is an update', async () => {
    const draft = hellfire({ summary: 'Corrected summary.', plain: true }) as ItemDraft & { changed: Record<string, string> }
    draft.changed = { summary: 'the published summary names the wrong element' }
    const p = await plan.planItem(draft, ctx, 5)
    const item = p.ops.find((o) => o.table === 'items')!
    assert.deepEqual(item.changed.sort(), ['plain', 'summary'])
  })

  test('a brand missing from the revision is not a deletion', async () => {
    const p = await plan.planItem(hellfire({ manufacturers: [] }), ctx, 5)
    assert.ok(!p.ops.some((o) => o.kind === 'delete'))
  })
})

describe('checks before export', () => {
  test('a reference absent from the catalogue and from the batch is reported', async () => {
    const p = await plan.planItem(hellfire({ manufacturers: ['vladof'] }), ctx, 5)
    const missing = await plan.missingReferences([p])
    assert.ok(missing.some((m) => /vladof/.test(m)))
  })

  test('two entries that change one row differently are reported', async () => {
    const a = await plan.planItem(hellfire(), ctx, 5)
    const b = await plan.planItem(hellfire({ summary: 'Another summary.' }), ctx, 5)
    b.entry = 'other'
    assert.ok(plan.conflictingEdits([a, b]).length > 0)
  })

  test('every table and column written is in db/schema.sql', async () => {
    const p = await plan.planItem(hellfire(), ctx, 99)
    assert.deepEqual(plan.checkAgainstSchema(p.ops), [])
    assert.ok(plan.checkAgainstSchema([{ ...p.ops[0]!, table: 'item_weapons' }]).length > 0)
  })
})
