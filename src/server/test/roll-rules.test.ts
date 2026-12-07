import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
const { rollProblems, itemProblems } = await import('../migrate/pipeline.ts')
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

describe('the item rules the catalogue checks, before Test', () => {
  const item = (more: Record<string, unknown>) => op('items', { id: 'x', item_type_id: 'shield', subtype_id: 'standard', character_id: null, projectile_min: null, projectile_max: null, ...more })
  test('the generic Shield with no subtype is a problem; with standard it is fine', () => {
    assert.deepEqual(itemProblems([item({ subtype_id: null })]), ['x: a shield needs a subtype. Choose one on the item page.'])
    assert.deepEqual(itemProblems([item({})]), [])
  })
  test('a class mod has a character and no subtype; only a weapon has a projectile spread', () => {
    assert.equal(itemProblems([item({ item_type_id: 'class-mod', subtype_id: null, character_id: null })]).length, 1)
    assert.equal(itemProblems([item({ item_type_id: 'class-mod', subtype_id: null, character_id: 'lilith' })]).length, 0)
    assert.equal(itemProblems([item({ projectile_min: 1, projectile_max: 3 })]).length, 1)
    assert.equal(itemProblems([item({ item_type_id: 'weapon', subtype_id: 'shotgun', projectile_min: 3, projectile_max: 1 })]).length, 1)
  })
})
