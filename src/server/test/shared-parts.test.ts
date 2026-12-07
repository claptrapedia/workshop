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
