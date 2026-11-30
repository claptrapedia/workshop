import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'
import { TEST_VOCAB, installStubAgents } from './stubs.ts'

const store = tempStore('places')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.CLAPTRAPEDIA_DATABASE_DIR = '/Users/keogh/Sites/claptrapedia/database'
const stub = installStubAgents(store)

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb } = await import('../store/db.ts')
const cap = await import('../sources/captures.ts')
const src = await import('../research/sources.ts')
const write = await import('../research/write.ts')
const drafts = await import('../research/drafts.ts')
const plan = await import('../sql/plan.ts')
const { planOther } = await import('../sql/plan-other.ts')
const { resolveDeps } = await import('../sql/resolve.ts')
const { renderFile } = await import('../sql/emit.ts')
import type { EnemyDraft, ItemDraft, MissionDraft } from '../../shared/draft.ts'

let catalogue: Record<string, Record<string, unknown>[]> = {}
let boneHead = ''

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  boneHead = lib.listRows({ q: 'bone head', group: 'enemy' }).find((r) => r.pathKey.endsWith('named.pawn_balance_bonehead'))!.id
  write.deps.vocab = async () => TEST_VOCAB
  write.deps.published = async () => null
  resolveDeps.published = async (kind, name) => (catalogue[kind] ?? []).find((r) => String(r.name).toLowerCase() === name.toLowerCase())?.id as string ?? null
})

beforeEach(() => {
  catalogue = {}
  plan.planDeps.rows = async (table, where) => (catalogue[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v))
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('chunk 9 · one enemy, one place, one mission', () => {
  test('Bone Head is named until a page says boss, with his family and no rank', async () => {
    const wiki = 'https://borderlands.fandom.com/wiki/Bone_Head'
    src.addSource(boneHead, wiki, 'operator', [])
    cap.saveCapture({ url: wiki, text: 'Bone Head\nA bandit leader in Skag Gully.', method: 'fetch', signal: null })
    stub.reply('other-facts.json', { dlc_id: null, enemy_kind: 'mob', family_id: 'bandit', rank_id: null, locations: [{ name: 'Skag Gully' }], missions: [{ name: 'Bone Head’s Theft' }], behaviour: ['Leads the bandits.'], conflicts: [] })
    stub.reply('prose.json', { summary: 'A bandit leader who guards Skag Gully.', description: 'He leads a gang.', changed: {} })
    const out = await write.writeDraft(boneHead)
    const d = out.draft as EnemyDraft
    assert.equal(d.kind, 'enemy')
    assert.equal(d.enemy_kind, 'named', 'the Named path wins over a guess of mob')
    assert.equal(d.family_id, 'bandit')
    assert.equal(d.rank_id, null)
    assert.equal(d.id, 'bone-head')
    assert.deepEqual(d.locations.map((l) => l.name), ['Skag Gully'])
  })

  test('the enemy, the location and the mission export as rows, with mission_enemies when the mission sends you to fight him', async () => {
    const enemy = drafts.getDraft(boneHead)!.data as EnemyDraft
    const e = await planOther(enemy)
    const row = e.ops.find((o) => o.table === 'enemies')!.values
    assert.deepEqual([row.kind, row.family_id, row.rank_id, row.dlc_id], ['named', 'bandit', null, null])
    assert.ok(e.refs.some((r) => r.table === 'families'))
    const location = await planOther({ kind: 'location', id: 'skag-gully', slug: 'skag-gully', name: 'Skag Gully', dlc_id: null, summary: 'A gully.', description: 'Skags.', conflicts: [] })
    assert.equal(location.ops[0]!.table, 'locations')
    catalogue.enemy = [{ id: 'bone-head', name: 'Bone Head' }]
    const mission: MissionDraft = { kind: 'mission', id: 'bone-heads-theft', slug: 'bone-heads-theft', name: "Bone Head's Theft", dlc_id: null, story: true, summary: 'Get the part back.', description: null, enemies: [{ id: null, candidate_id: null, name: 'Bone Head' }, { id: null, candidate_id: null, name: 'Nobody Yet' }], conflicts: [] }
    const m = await planOther(mission)
    assert.equal(m.ops.find((o) => o.table === 'missions')!.values.story, true)
    const link = m.ops.find((o) => o.table === 'mission_enemies')!.values
    assert.deepEqual([link.mission_id, link.enemy_id], ['bone-heads-theft', 'bone-head'])
    assert.ok(m.notes.some((n) => /Nobody Yet/.test(n)))
    const file = renderFile([...e.ops, ...location.ops, ...m.ops], ['x'])
    assert.ok(file.indexOf('catalogue.enemies') < file.indexOf('catalogue.mission_enemies'))
  })

  test('a base row only gets its null description; an unpublished one is not inserted', async () => {
    catalogue.manufacturers = [{ id: 'maliwan', slug: 'maliwan', name: 'Maliwan', summary: 'Elemental guns.', description: null }]
    const p = await planOther({ kind: 'base', table: 'manufacturers', id: 'maliwan', character_id: null, name: 'Maliwan', summary: 'Elemental guns.', description: 'A brand.', card_line: null, conflicts: [] })
    const op = p.ops[0]!
    assert.deepEqual(op.changed, ['description'])
    assert.equal(op.values.summary, 'Elemental guns.', 'the published summary is kept in the statement unchanged')
    const missing = await planOther({ kind: 'base', table: 'manufacturers', id: 'nobody', character_id: null, name: 'Nobody', summary: null, description: 'x', card_line: null, conflicts: [] })
    assert.equal(missing.ops.length, 0)
  })
})

describe('chunk 10 · one drop', () => {
  const hellfire = (over: Partial<ItemDraft> = {}): ItemDraft => ({
    kind: 'item', id: 'hellfire', slug: 'hellfire', name: 'Hellfire', item_type_id: 'weapon', subtype_id: 'smg', character_id: null, dlc_id: null, plain: false,
    projectile_min: null, projectile_max: null, summary: 'S.', description: null, notes: null, manufacturers: [], rarities: [], elements: [], action_skill_id: null,
    roll: null, stat_ranges: [], skills: [], abilities: [], flavours: [], prefixes: [], aliases: [], tags: [], keywords: [], part_slots: [], parts: [],
    drops: { enemies: [{ id: null, candidate_id: null, name: 'Bone Head' }], locations: [], missions: [], pools: ['smg'] }, references: [], conflicts: [], ...over,
  })

  test('a dedicated source is one drops row with the enemy set; the SMG world pool is a separate row with only pool_id', async () => {
    catalogue.enemy = [{ id: 'bone-head', name: 'Bone Head' }]
    const p = await plan.planItem(hellfire(), { image: null, candidateName: 'Hellfire' })
    const drops = p.ops.filter((o) => o.table === 'drops').map((o) => o.values)
    assert.equal(drops.length, 2)
    const dedicated = drops.find((d) => d.enemy_id)!
    assert.deepEqual([dedicated.enemy_id, dedicated.location_id, dedicated.mission_id, dedicated.pool_id], ['bone-head', null, null, null])
    const pool = drops.find((d) => d.pool_id)!
    assert.deepEqual([pool.enemy_id, pool.location_id, pool.mission_id, pool.pool_id], [null, null, null, 'smg'])
    assert.ok(!Object.keys(dedicated).some((k) => /chance|weight|percent/.test(k)), 'there is no drop chance')
    assert.match(renderFile(p.ops, ['x']), /ON CONFLICT \(item_id, game_id, enemy_id, location_id, mission_id, pool_id\) DO NOTHING/)
  })

  test('removing one source is an explicit removal and does not remove the others', async () => {
    catalogue.enemy = [{ id: 'bone-head', name: 'Bone Head' }]
    catalogue.drops = [
      { game_id: 'borderlands', item_id: 'hellfire', enemy_id: 'bone-head', location_id: null, mission_id: null, pool_id: null },
      { game_id: 'borderlands', item_id: 'hellfire', enemy_id: null, location_id: null, mission_id: null, pool_id: 'smg' },
    ]
    const p = await plan.planItem(hellfire({ drops_removed: [{ enemy_id: 'bone-head' }] }), { image: null, candidateName: 'Hellfire' })
    const deletes = p.ops.filter((o) => o.kind === 'delete')
    assert.equal(deletes.length, 1)
    assert.equal(deletes[0]!.values.enemy_id, 'bone-head')
    const file = renderFile(p.ops, ['x'])
    assert.match(file, /DELETE FROM catalogue\.drops\nWHERE item_id = 'hellfire' AND game_id = 'borderlands' AND enemy_id = 'bone-head' AND location_id IS NULL/)
    assert.doesNotMatch(file.split('-- migrate:down')[0]!, /pool_id = 'smg'/)
    assert.match(file.split('-- migrate:down')[1]!, /INSERT INTO catalogue\.drops/, 'the down section puts the removed source back')
  })

  test('a source that is not a catalogue row yet is held back with a note, not invented', async () => {
    const p = await plan.planItem(hellfire({ drops: { enemies: [{ id: null, candidate_id: null, name: 'Somebody Unpublished' }], locations: [], missions: [], pools: [] } }), { image: null, candidateName: 'Hellfire' })
    assert.equal(p.ops.filter((o) => o.table === 'drops').length, 0)
    assert.ok(p.notes.some((n) => /Somebody Unpublished/.test(n)))
  })
})
