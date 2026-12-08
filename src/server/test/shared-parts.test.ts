import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { settleSharedParts } from '../sql/shared-parts.ts'
import { conflictingEdits, type Plan, type RowOp } from '../sql/plan.ts'

const part = (manufacturer: string | null, summary: string | null, name = 'Sight 1'): RowOp => ({
  table: 'parts', label: 'shotgun-sight-1 · parts', kind: 'insert', key: ['id', 'item_type_id', 'slot_id'], changed: [], previous: null,
  values: { id: 'shotgun-sight-1', item_type_id: 'weapon', slot_id: 'sight', subtype_id: 'shotgun', manufacturer_id: manufacturer, name, summary },
})
const line = (position: number, text: string): RowOp => ({
  table: 'part_modifiers', label: 'shotgun-sight-1 · part_modifiers', kind: 'insert', key: ['part_id', 'item_type_id', 'slot_id', 'position'], changed: [], previous: null,
  values: { part_id: 'shotgun-sight-1', item_type_id: 'weapon', slot_id: 'sight', position, line: text },
})
const plan = (entry: string, ops: RowOp[]): Plan => ({ entry, ops, refs: [], notes: [] })

describe('a part every shotgun shares', () => {
  test('the Jackal, Butcher, Plague and Crux pages describe shotgun sight 1 differently: one version is written', () => {
    const plans = [
      plan('jackal', [part(null, 'A basic sight.'), line(1, '2.2x Zoom')]),
      plan('butcher', [part('hyperion', null), line(1, '2.0x Zoom')]),
      plan('the-plague', [part(null, 'The lowest-zoom sight available to this shotgun.'), line(1, '2.0x Zoom')]),
      plan('crux', [part(null, null), line(1, '2.0x Zoom'), line(2, '+5% Accuracy')]),
    ]
    assert.ok(conflictingEdits(plans).length > 0, 'as the drafts wrote them, the batch refused')
    assert.equal(settleSharedParts(plans), 2)
    assert.deepEqual(conflictingEdits(plans), [])
    for (const p of plans) {
      const row = p.ops.find((o) => o.table === 'parts')!.values
      assert.equal(row.manufacturer_id, 'hyperion', 'the one page that gives it, over the blanks')
      assert.equal(row.summary, 'A basic sight.', 'no summary is more common: the shortest')
      assert.deepEqual(p.ops.filter((o) => o.table === 'part_modifiers').map((o) => o.values.line), ['2.0x Zoom'], 'the stat lines three pages agree on, as one list')
    }
  })

  test('parts every draft already agrees on are left alone', () => {
    const plans = [plan('a', [part('jakobs', 'Same.'), line(1, 'x')]), plan('b', [part('jakobs', 'Same.'), line(1, 'x')])]
    assert.equal(settleSharedParts(plans), 0)
  })
})

describe('a part already published', () => {
  const published = (manufacturer: string | null, summary: string | null): RowOp => ({
    ...part(manufacturer, summary), kind: 'update', previous: { id: 'shotgun-sight-1', item_type_id: 'weapon', slot_id: 'sight', subtype_id: 'shotgun', manufacturer_id: 'hyperion', name: 'Sight 1', summary: 'A basic sight.' }, changed: ['manufacturer_id'],
  })
  const kept = { users: new Map([['shotgun-sight-1|weapon|sight', 12]]), lines: new Map([['shotgun-sight-1|weapon|sight', ['2.0x Zoom']]]) }

  test('two shotguns re-exported for their flavour text do not outvote the twelve published shotguns that share the sight', () => {
    const plans = [
      plan('jackal', [published(null, 'A basic sight.'), line(1, '2.2x Zoom')]),
      plan('crux', [published(null, 'A basic sight.'), line(1, '2.2x Zoom')]),
    ]
    assert.equal(settleSharedParts(plans, kept), 2)
    for (const p of plans) {
      assert.equal(p.ops.filter((o) => o.table === 'parts').length, 0, 'the published row stands, so nothing is written')
      assert.equal(p.ops.filter((o) => o.table === 'part_modifiers').length, 0, 'the published stat lines stand')
    }
  })

  test('with no published item outside the batch, the batch settles it as before', () => {
    const plans = [plan('jackal', [published(null, 'A basic sight.'), line(1, '2.2x Zoom')]), plan('crux', [published(null, 'A basic sight.'), line(1, '2.2x Zoom')])]
    settleSharedParts(plans, { users: new Map(), lines: new Map([['shotgun-sight-1|weapon|sight', ['2.0x Zoom']]]) })
    for (const p of plans) assert.deepEqual(p.ops.filter((o) => o.table === 'part_modifiers').map((o) => o.values.line), ['2.2x Zoom'])
  })
})
