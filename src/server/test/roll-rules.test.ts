import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
const { rollProblems } = await import('../migrate/pipeline.ts')
import type { RowOp } from '../sql/plan.ts'

const op = (table: string, values: Record<string, unknown>, kind: RowOp['kind'] = 'insert') => ({ table, kind, values, key: [], label: '', changed: [], previous: null }) as unknown as RowOp
const card = (more: Record<string, unknown>) => op('item_rolls', { item_id: 'x', item_type_id: 'weapon', level: 68, damage: 333, accuracy: 87.5, fire_rate: 1, magazine: null, capacity: null, recharge_rate: null, recharge_delay: null, element_id: null, projectiles: null, multiplier: null, ...more })

describe('the card rules the catalogue checks, before Test', () => {
  test('an Eridian weapon card with no magazine is fine', () => {
    assert.deepEqual(rollProblems([card({})]), [])
  })

  test('a weapon card with no fire rate, shield numbers on a weapon, a zero magazine and a stray multiplier are problems', () => {
    assert.equal(rollProblems([card({ fire_rate: null })]).length, 1)
    assert.equal(rollProblems([card({ capacity: 100 })]).length, 1)
    assert.equal(rollProblems([card({ magazine: 0 })]).length, 1)
    assert.equal(rollProblems([card({ multiplier: 3 })]).length, 1)
  })

  test("a new item's card element must be one of its elements: Firebomb's card read as explosive on an incendiary gun", () => {
    const item = op('items', { id: 'x' })
    const own = op('item_elements', { item_id: 'x', element_id: 'incendiary' })
    assert.deepEqual(rollProblems([item, own, card({ element_id: 'explosive' })]), ['x: its card shows explosive, which is not one of its elements.'])
    assert.deepEqual(rollProblems([item, own, card({ element_id: 'incendiary' })]), [])
  })
})
