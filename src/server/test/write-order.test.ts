import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

/**
 * The migration file must never insert a row before the row it points at, nor delete a row
 * while another still points at it. These tests read the foreign keys from db/schema.sql, so a
 * new table or a new foreign key that the write order does not respect fails here, not in
 * the test database.
 */

tempStore('write-order')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.CLAPTRAPEDIA_DATABASE_DIR = '/Users/keogh/Sites/claptrapedia/database'

const { ORDER, TABLES, BASE_TABLES } = await import('../sql/tables.ts')
const { schemaForeignKeys, schemaTables, parseForeignKeys } = await import('../catalogue/schema.ts')
const plan = await import('../sql/plan.ts')
const { planOther } = await import('../sql/plan-other.ts')
const { renderFile, renderUp, renderDown } = await import('../sql/emit.ts')
const { resolveDeps } = await import('../sql/resolve.ts')
import type { ForeignKey } from '../catalogue/schema.ts'
import type { EnemyDraft, ItemDraft, LocationDraft, MissionDraft } from '../../shared/draft.ts'
import type { RowOp } from '../sql/plan.ts'

const FKS = schemaForeignKeys()
const WRITTEN = new Set(Object.keys(TABLES))
/** Foreign keys between two tables the workshop writes. The others point at rows it never writes. */
const INNER = FKS.filter((f) => WRITTEN.has(f.table) && WRITTEN.has(f.references) && f.table !== f.references)

/**
 * Walks a rendered section statement by statement and returns every foreign key it breaks:
 * an INSERT before an INSERT of a table it points at, or a DELETE of a row's table after the
 * DELETE of a table that row points at. Table level, so it is stricter than the rows need.
 */
function orderProblems(sql: string, fks: ForeignKey[]): string[] {
  const statements = [...sql.matchAll(/^(INSERT INTO|DELETE FROM|UPDATE) catalogue\.(\w+)/gm)].map((m) => ({ verb: m[1]!.split(' ')[0]!, table: m[2]! }))
  const out: string[] = []
  statements.forEach((s, i) => {
    for (const fk of fks) {
      if (s.verb === 'INSERT' && fk.table === s.table) {
        const later = statements.findIndex((o, j) => j > i && o.verb === 'INSERT' && o.table === fk.references)
        if (later >= 0) out.push(`INSERT ${s.table} (#${i}) comes before INSERT ${fk.references} (#${later}), which ${fk.name} needs first`)
      }
      if (s.verb === 'DELETE' && fk.references === s.table) {
        const later = statements.findIndex((o, j) => j > i && o.verb === 'DELETE' && o.table === fk.table)
        if (later >= 0) out.push(`DELETE ${s.table} (#${i}) comes before DELETE ${fk.table} (#${later}), which still points at it through ${fk.name}`)
      }
    }
  })
  return [...new Set(out)]
}

let catalogue: Record<string, Record<string, unknown>[]> = {}
beforeEach(() => {
  catalogue = {
    game_manufacturers: [{ game_id: 'borderlands', manufacturer_id: 'maliwan' }],
    game_rarities: [{ game_id: 'borderlands', rarity_id: 'legendary' }],
    game_elements: [{ game_id: 'borderlands', element_id: 'incendiary' }],
    item_subtypes: [{ id: 'smg', item_type_id: 'weapon' }],
    pools: [{ id: 'smg', game_id: 'borderlands' }],
    families: [{ id: 'bandit' }],
  }
  plan.planDeps.rows = async (table, where) => (catalogue[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v))
  resolveDeps.published = async () => null
})

const hellfire = (over: Partial<ItemDraft> = {}): ItemDraft => ({
  kind: 'item', id: 'hellfire', slug: 'hellfire', name: 'Hellfire', item_type_id: 'weapon', subtype_id: 'smg', character_id: null, dlc_id: null, plain: false,
  projectile_min: null, projectile_max: null, summary: 'A Maliwan SMG that sets every target alight.', description: null, notes: null,
  manufacturers: ['maliwan'], rarities: ['legendary'], elements: [{ element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }], action_skill_id: null,
  roll: null, stat_ranges: [], skills: [], abilities: [], flavours: [], prefixes: [], aliases: [], tags: [], keywords: [], part_slots: [], parts: [],
  drops: { enemies: [{ id: 'bone-head', candidate_id: null, name: 'Bone Head' }], locations: [{ id: 'skag-gully', candidate_id: null, name: 'Skag Gully' }], missions: [{ id: 'bone-heads-theft', candidate_id: null, name: "Bone Head's Theft" }], pools: ['smg'] },
  references: ['https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'], conflicts: [],
  ...over,
})
const boneHead: EnemyDraft = { kind: 'enemy', id: 'bone-head', slug: 'bone-head', name: 'Bone Head', dlc_id: null, enemy_kind: 'named', family_id: 'bandit', rank_id: null, summary: 'A bandit leader.', description: null, locations: [], missions: [], conflicts: [] }
const skagGully: LocationDraft = { kind: 'location', id: 'skag-gully', slug: 'skag-gully', name: 'Skag Gully', dlc_id: null, summary: 'A gully.', description: null, conflicts: [] }
const theft: MissionDraft = { kind: 'mission', id: 'bone-heads-theft', slug: 'bone-heads-theft', name: "Bone Head's Theft", dlc_id: null, story: true, summary: 'Get the part back.', description: null, enemies: [{ id: 'bone-head', candidate_id: null, name: 'Bone Head' }], conflicts: [] }

/** One batch with a weapon that drops from an enemy, a place and a mission, all new, the weapon planned first. */
async function mixedBatch() {
  const plans = [
    await plan.planItem(hellfire(), { image: 'borderlands/weapons/hellfire.png', candidateName: 'Hellfire' }),
    await planOther(theft),
    await planOther(skagGully),
    await planOther(boneHead, 99, { image: 'borderlands/enemies/bandits/bone-head.png', candidateName: 'Bone Head' }),
  ]
  return { plans, ops: plans.flatMap((p) => p.ops) }
}

describe('the write order matches the schema', () => {
  test('the schema has foreign keys to check against', () => {
    assert.ok(FKS.length > 20, `read ${FKS.length} foreign keys from db/schema.sql`)
    assert.ok(INNER.some((f) => f.table === 'drops' && f.references === 'enemies'), 'drops points at enemies')
  })

  test('every table the workshop writes is in the write order once, and nothing else is', () => {
    assert.deepEqual([...ORDER].sort(), Object.keys(TABLES).sort())
    assert.equal(new Set(ORDER).size, ORDER.length)
  })

  test('every table comes after each table it points at', () => {
    const bad = INNER.filter((f) => ORDER.indexOf(f.references) > ORDER.indexOf(f.table)).map((f) => `${f.table} is written before ${f.references}, but ${f.name} points at it`)
    assert.deepEqual(bad, [])
  })

  test('base tables are written before any new row', () => {
    // Base tables are only updated in place, never inserted, but they still go first.
    for (const t of BASE_TABLES) assert.ok(ORDER.indexOf(t) < ORDER.indexOf('enemies'), `${t} is written before the new rows`)
  })

  test('every ON CONFLICT target is a primary key or unique constraint; nullable columns need NULLS NOT DISTINCT', () => {
    const tables = schemaTables()
    const bad: string[] = []
    for (const [name, map] of Object.entries(TABLES)) {
      const t = tables.get(name)
      const key = t?.keys.find((k) => k.columns.length === map.key.length && map.key.every((c) => k.columns.includes(c)))
      if (!key) {
        bad.push(`${name}: no key on (${map.key.join(', ')})`)
        continue
      }
      const nullable = map.key.filter((c) => !t!.columns.find((col) => col.name === c)?.notNull)
      if (nullable.length && key.kind === 'unique' && !key.nullsNotDistinct) bad.push(`${name}: ${nullable.join(', ')} can be null, so the key must be NULLS NOT DISTINCT`)
    }
    assert.deepEqual(bad, [])
  })

  test('the checker itself catches a wrong order', () => {
    const fks = parseForeignKeys('ALTER TABLE ONLY catalogue.drops\n    ADD CONSTRAINT drops_enemy_fkey FOREIGN KEY (enemy_id, game_id) REFERENCES catalogue.enemies(id, game_id);')
    assert.deepEqual(fks, [{ name: 'drops_enemy_fkey', table: 'drops', columns: ['enemy_id', 'game_id'], references: 'enemies', refColumns: ['id', 'game_id'] }])
    assert.equal(orderProblems('INSERT INTO catalogue.drops\nINSERT INTO catalogue.enemies', fks).length, 1)
    assert.equal(orderProblems('DELETE FROM catalogue.enemies\nDELETE FROM catalogue.drops', fks).length, 1)
    assert.deepEqual(orderProblems('INSERT INTO catalogue.enemies\nINSERT INTO catalogue.drops\n\nDELETE FROM catalogue.drops\nDELETE FROM catalogue.enemies', fks), [])
  })
})

describe('a batch that depends on itself', () => {
  test('a weapon dropped by a new enemy, place and mission: the parents are inserted first, whatever order the entries were planned in', async () => {
    const { ops } = await mixedBatch()
    const up = renderUp(ops)
    assert.deepEqual(orderProblems(up, FKS), [])
    for (const parent of ['enemies', 'locations', 'missions']) assert.ok(up.indexOf(`INSERT INTO catalogue.${parent}`) < up.indexOf('INSERT INTO catalogue.drops'), `${parent} before drops`)
    assert.ok(up.indexOf('INSERT INTO catalogue.items ') < up.indexOf('INSERT INTO catalogue.item_manufacturers'))
    assert.ok(up.indexOf('INSERT INTO catalogue.enemies') < up.indexOf('INSERT INTO catalogue.mission_enemies'))
    assert.ok(up.indexOf('INSERT INTO catalogue.missions') < up.indexOf('INSERT INTO catalogue.mission_enemies'))
  })

  test('the down section removes the children before the rows they point at', async () => {
    const { ops } = await mixedBatch()
    const down = renderDown(ops)
    assert.deepEqual(orderProblems(down, FKS), [])
    assert.ok(down.indexOf('DELETE FROM catalogue.drops') < down.indexOf('DELETE FROM catalogue.enemies'))
    assert.ok(down.indexOf('DELETE FROM catalogue.mission_enemies') < down.indexOf('DELETE FROM catalogue.missions'))
  })

  test('the order does not depend on the order the entries were selected in', async () => {
    const { plans } = await mixedBatch()
    const a = renderFile(plans.flatMap((p) => p.ops), ['x'])
    const b = renderFile([...plans].reverse().flatMap((p) => p.ops), ['x'])
    assert.equal(a, b)
  })

  test('the whole batch refers only to rows that are in the batch or the catalogue', async () => {
    const { plans } = await mixedBatch()
    assert.deepEqual(await plan.missingReferences(plans), [])
  })

  test('a drop source that is neither in the batch nor the catalogue is reported, so the test never runs', async () => {
    const lone = await plan.planItem(hellfire(), { image: null, candidateName: 'Hellfire' })
    const missing = await plan.missingReferences([lone])
    for (const what of ['enemy bone-head', 'location skag-gully', 'mission bone-heads-theft']) assert.ok(missing.some((m) => m.includes(what)), what)
    catalogue.enemies = [{ id: 'bone-head', game_id: 'borderlands' }]
    assert.ok(!(await plan.missingReferences([lone])).some((m) => m.includes('enemy bone-head')), 'a published enemy is enough')
  })

  test('removing a drop source deletes the drop row, and its down puts it back after the rows it points at exist', async () => {
    catalogue.enemies = [{ id: 'bone-head', game_id: 'borderlands' }]
    catalogue.drops = [{ game_id: 'borderlands', item_id: 'hellfire', enemy_id: 'bone-head', location_id: null, mission_id: null, pool_id: null }]
    const p = await plan.planItem(hellfire({ drops: { enemies: [], locations: [], missions: [], pools: [] }, drops_removed: [{ enemy_id: 'bone-head' }] }), { image: null, candidateName: 'Hellfire' })
    assert.ok(p.ops.some((o: RowOp) => o.table === 'drops' && o.kind === 'delete'))
    const file = renderFile(p.ops, ['x'])
    const [up, down] = file.split('-- migrate:down')
    assert.deepEqual(orderProblems(up!, FKS), [])
    assert.deepEqual(orderProblems(down!, FKS), [])
  })
})
