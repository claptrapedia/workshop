import assert from 'node:assert/strict'
import { beforeEach, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'
import { TEST_VOCAB } from './stubs.ts'

tempStore('cards')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.CLAPTRAPEDIA_DATABASE_DIR = '/Users/keogh/Sites/claptrapedia/database'

const plan = await import('../sql/plan.ts')
const { renderUp } = await import('../sql/emit.ts')
const write = await import('../research/write.ts')
import type { ItemDraft } from '../../shared/draft.ts'
import type { Row } from '../library.ts'

let catalogue: Record<string, Record<string, unknown>[]> = {}
beforeEach(() => {
  catalogue = { keywords: [{ keyword: 'ignite' }, { keyword: 'smg' }], parts: [], part_modifiers: [] }
  plan.planDeps.rows = async (table, where) => (catalogue[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v))
})

function item(over: Partial<ItemDraft>): ItemDraft {
  return {
    kind: 'item', id: 'hellfire', slug: 'hellfire', name: 'Hellfire', item_type_id: 'weapon', subtype_id: 'smg', character_id: null, dlc_id: null, plain: false,
    projectile_min: null, projectile_max: null, summary: 'S.', description: null, notes: null, manufacturers: [], rarities: [], elements: [], action_skill_id: null,
    roll: null, stat_ranges: [], skills: [], abilities: [], flavours: [], prefixes: [], aliases: [], tags: [], keywords: [], part_slots: [], parts: [],
    drops: { enemies: [], locations: [], missions: [], pools: [] }, references: [], conflicts: [], ...over,
  }
}

const ctx = { image: null, candidateName: 'x' }
const roll = (o: Record<string, number | string | null>) => ({ level: 48, damage: null, accuracy: null, fire_rate: null, magazine: null, capacity: null, recharge_rate: null, recharge_delay: null, element_id: null, projectiles: null, multiplier: null, ...o }) as ItemDraft['roll']

describe('chunk 7 · one weapon card', () => {
  test("Hellfire's roll is the card's level, damage, accuracy, fire rate and magazine, and the part spread is item_stat_ranges", async () => {
    const draft = item({
      elements: [{ element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }],
      roll: roll({ damage: 359, accuracy: 93.5, fire_rate: 12.5, magazine: 55, element_id: 'incendiary', multiplier: 4, projectiles: null }),
      stat_ranges: [{ card_stat_id: 'accuracy', value_min: 78.7, value_max: 93.5 }, { card_stat_id: 'fire-rate', value_min: 2.5, value_max: 12.5 }, { card_stat_id: 'magazine', value_min: 18, value_max: 55 }],
    })
    const p = await plan.planItem(draft, ctx)
    const r = p.ops.find((o) => o.table === 'item_rolls')!.values
    assert.deepEqual([r.level, r.damage, r.accuracy, r.fire_rate, r.magazine, r.element_id], [48, 359, 93.5, 12.5, 55, 'incendiary'])
    assert.equal(r.multiplier, 4, 'the x4 on the element icon is the multiplier, even with a fixed spread')
    assert.equal(r.projectiles, null, 'no xN beside damage, no projectiles')
    assert.equal(p.ops.filter((o) => o.table === 'item_stat_ranges').length, 3)
  })

  test('projectiles and multiplier are the values the card printed inside a spread too', async () => {
    const draft = item({
      projectile_min: 1, projectile_max: 3,
      elements: [{ element_id: 'shock', multiplier_min: 1, multiplier_max: 3 }],
      roll: roll({ damage: 100, accuracy: 80, fire_rate: 5, magazine: 20, element_id: 'shock', multiplier: 2, projectiles: 2 }),
    })
    const r = (await plan.planItem(draft, ctx)).ops.find((o) => o.table === 'item_rolls')!.values
    assert.equal(r.projectiles, 2)
    assert.equal(r.multiplier, 2)
    const items = (await plan.planItem(draft, ctx)).ops.find((o) => o.table === 'items')!.values
    assert.deepEqual([items.projectile_min, items.projectile_max], [1, 3])
  })

  test('the Healing Shield roll is capacity and recharge rate, with recharge delay null; Transfusion is damage', async () => {
    const shield = await plan.planItem(item({ id: 'healing-shield', item_type_id: 'shield', subtype_id: 'healing', roll: roll({ capacity: 412, recharge_rate: 96, recharge_delay: 5, damage: null }) }), ctx)
    const s = shield.ops.find((o) => o.table === 'item_rolls')!.values
    assert.deepEqual([s.capacity, s.recharge_rate, s.accuracy, s.magazine], [412, 96, null, null])
    const facts = write.cleanItemFacts({ item_type_id: 'shield', subtype_id: 'healing', roll: { level: 28, capacity: 412, recharge_rate: 96, recharge_delay: 5 }, stat_ranges: [{ card_stat_id: 'recharge-delay', value_min: 0, value_max: 5 }] }, { itemType: 'shield', subtype: 'healing', characterId: null } as Row, TEST_VOCAB)
    assert.equal(facts.roll!.recharge_delay, null, 'a Borderlands 1 shield card has no delay')
    assert.equal(facts.stat_ranges.length, 0)
    const grenade = await plan.planItem(item({ id: 'transfusion', item_type_id: 'grenade-mod', subtype_id: 'transfusion', roll: roll({ damage: 210, accuracy: 3 }) }), ctx)
    const g = grenade.ops.find((o) => o.table === 'item_rolls')!.values
    assert.deepEqual([g.damage, g.accuracy], [210, null])
  })

  test('Catalyst and Shock get no roll row', async () => {
    const catalyst = await plan.planItem(item({ id: 'catalyst', item_type_id: 'class-mod', subtype_id: null, character_id: 'lilith', roll: roll({ damage: 5 }) }), ctx)
    assert.ok(!catalyst.ops.some((o) => o.table === 'item_rolls'))
    const facts = write.cleanItemFacts({ item_type_id: 'artifact', character_id: 'lilith', roll: { level: 10, damage: 5 } }, { itemType: 'artifact', subtype: null, characterId: 'lilith' } as Row, TEST_VOCAB)
    assert.equal(facts.roll, null)
  })

  test('a weapon card missing a required number is not kept as a roll', () => {
    const facts = write.cleanItemFacts({ item_type_id: 'weapon', subtype_id: 'smg', roll: { level: 48, damage: 359 } }, { itemType: 'weapon', subtype: 'smg', characterId: null } as Row, TEST_VOCAB)
    assert.equal(facts.roll, null)
    assert.ok(facts.conflicts.some((c) => /missing damage, accuracy/.test(c)))
  })
})

describe('chunk 8 · the rest of one card', () => {
  test("Catalyst's skill points and its other card lines in card order", async () => {
    const p = await plan.planItem(item({ id: 'catalyst', item_type_id: 'class-mod', subtype_id: null, character_id: 'lilith', skills: [{ skill_id: 'mind-games', points: 6 }], abilities: ['+12% Shock Damage', '+25 ammo regen'] }), ctx)
    const skill = p.ops.find((o) => o.table === 'item_skills')!.values
    assert.deepEqual([skill.character_id, skill.skill_id, skill.points], ['lilith', 'mind-games', 6])
    const lines = p.ops.filter((o) => o.table === 'item_abilities').map((o) => [o.values.position, o.values.name])
    assert.deepEqual(lines, [[1, '+12% Shock Damage'], [2, '+25 ammo regen']])
    assert.ok(p.refs.some((r) => r.table === 'skills'))
  })

  test("Hellfire's red text is one flavour row with the printed quote, and each prefix is a prefixes row", async () => {
    const p = await plan.planItem(item({ flavours: [{ kind: 'red', quote: "We don't need no water...", summary: 'Every shot ignites the target.', description: null, notes: 'A nod to The Roof Is on Fire.', self: false }], prefixes: [{ name: 'Combustion', summary: null }] }), ctx)
    const f = p.ops.find((o) => o.table === 'item_flavours')!.values
    assert.deepEqual([f.kind, f.quote, f.position, f.self], ['red', "We don't need no water...", 1, false])
    assert.equal(p.ops.find((o) => o.table === 'prefixes')!.values.name, 'Combustion')
    assert.match(renderUp(p.ops), /'We don''t need no water\.\.\.'/)
  })

  test('an earlier name is an alias; a tag is written only when it is not a keyword; a keyword only for a new word with one target', async () => {
    const p = await plan.planItem(item({ aliases: ['HellFire', 'Hellfire'], tags: ['firehose', 'ignite', 'SMG'], keywords: [{ keyword: 'blaze', target_kind: 'effect', target_id: 'ignite' }, { keyword: 'ignite', target_kind: 'element', target_id: 'incendiary' }] }), ctx)
    assert.deepEqual(p.ops.filter((o) => o.table === 'aliases').map((o) => o.values.name), ['HellFire'])
    assert.deepEqual(p.ops.filter((o) => o.table === 'item_tags').map((o) => o.values.keyword), ['firehose'])
    const kw = p.ops.filter((o) => o.table === 'keywords')
    assert.equal(kw.length, 1, 'a published word is not pointed at a second target')
    assert.equal(kw[0]!.values.effect_id, 'ignite')
    assert.equal(Object.entries(kw[0]!.values).filter(([k, v]) => k.endsWith('_id') && k !== 'game_id' && v !== null).length, 1)
  })
})

describe('chunk 11 · parts', () => {
  const parts = [
    { slot_id: 'body', part_id: 'smg-body-2', name: 'Body_2', summary: null, subtype_id: 'smg', manufacturer_id: null, required: false, modifiers: ['+10% Damage', '-20% Fire Rate'] },
    { slot_id: 'accessory', part_id: 'smg-acc5-maliwan-hellfire', name: 'acc5_Maliwan_HellFire', summary: 'The Hellfire accessory.', subtype_id: 'smg', manufacturer_id: 'maliwan', required: true, modifiers: ['+14 Tech Level'] },
  ]

  test('a shared body is one parts row with its modifiers as printed, attached to Hellfire through its slot', async () => {
    const p = await plan.planItem(item({ parts, part_slots: [{ slot_id: 'body', min_count: 1, max_count: 1 }] }), ctx)
    assert.equal(p.ops.filter((o) => o.table === 'parts').length, 2)
    assert.deepEqual(p.ops.filter((o) => o.table === 'part_modifiers' && o.values.part_id === 'smg-body-2').map((o) => o.values.line), ['+10% Damage', '-20% Fire Rate'])
    const slots = p.ops.filter((o) => o.table === 'item_part_slots').map((o) => [o.values.slot_id, o.values.min_count, o.values.max_count])
    assert.deepEqual(slots.sort(), [['accessory', 1, 1], ['body', 1, 1]])
    assert.equal(p.ops.find((o) => o.table === 'item_parts' && o.values.part_id === 'smg-acc5-maliwan-hellfire')!.values.required, true)
    assert.ok(p.refs.some((r) => r.table === 'part_slots'), 'the slot must be a published part_slots row')
    assert.ok(!p.ops.some((o) => o.table === 'part_slots'), 'no slot is inserted')
  })

  test('the same part on a second gun reuses the part row', async () => {
    catalogue.parts = [{ id: 'smg-body-2', item_type_id: 'weapon', slot_id: 'body', subtype_id: 'smg', manufacturer_id: null, name: 'Body_2', summary: null }]
    catalogue.part_modifiers = [{ part_id: 'smg-body-2', item_type_id: 'weapon', slot_id: 'body', position: 1, line: '+10% Damage' }, { part_id: 'smg-body-2', item_type_id: 'weapon', slot_id: 'body', position: 2, line: '-20% Fire Rate' }]
    const p = await plan.planItem(item({ id: 'thumper', name: 'Thumper', slug: 'thumper', parts: [parts[0]!] }), ctx)
    assert.ok(!p.ops.some((o) => o.table === 'parts'))
    assert.ok(!p.ops.some((o) => o.table === 'part_modifiers'))
    assert.equal(p.ops.filter((o) => o.table === 'item_parts').length, 1)
  })

  test('part ids come from the subtype and the name, so Body_2 on a repeater is a different row', () => {
    const facts = write.cleanItemFacts({ item_type_id: 'weapon', subtype_id: 'repeater-pistol', parts: [{ slot_id: 'body', part_id: 'whatever', name: 'Body_2', subtype_id: 'repeater-pistol', modifiers: ['+5% Damage'] }] }, { itemType: 'weapon', subtype: 'repeater-pistol', characterId: null } as Row, TEST_VOCAB)
    assert.equal(facts.parts[0]!.part_id, 'repeater-pistol-body-2')
  })
})

describe('extracted facts win over a website', () => {
  test("the extract's origin sets dlc_id; a page that disagrees is listed, not used", () => {
    const conflicts: string[] = []
    assert.equal(write.originDlc({ origin: '' }, 'general-knoxx', conflicts), null)
    assert.match(conflicts[0]!, /extract places this in the base game/)
    assert.equal(write.originDlc({ origin: 'dlc3' }, 'general-knoxx', []), 'general-knoxx')
    assert.equal(write.originDlc({ origin: 'dlc1' }, null, []), 'zombie-island')
  })
})

describe('subtype ids', () => {
  test('a subtype written as type/subtype is read as the subtype id', () => {
    const facts = write.cleanItemFacts({ item_type_id: 'shield', subtype_id: 'shield/healing' }, { itemType: 'shield', subtype: null, characterId: null } as Row, TEST_VOCAB)
    assert.equal(facts.subtype_id, 'healing')
  })
})
