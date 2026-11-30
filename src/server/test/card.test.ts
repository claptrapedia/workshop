import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

tempStore('card')
const { cardSrcOf } = await import('../sources/captures.ts')
const { rollFromCard, validateReading } = await import('../research/card.ts')
const { launch } = await import('../agents/run.ts')

const reading = validateReading({ level: '69', title: 'HX 130 C Combustion Hellfire', manufacturer: 'Maliwan', damage: 271, accuracy: 89.2, fire_rate: '12.5', magazine: 36, element: 'incendiary', multiplier: 'x4', lines: ['Highly effective vs Flesh'] })
const ids = new Set(['incendiary', 'shock', 'corrosive', 'explosive'])

describe('the item card image', () => {
  test('the card is the img#item-card on a LootLemon page, and nothing on another site', () => {
    const html = '<main><img id="item-card" src="https://img.lootlemon.com/dynamic/weapons/bl1/cards/hellfire-bl1.avif"><img src="other.png"></main>'
    assert.equal(cardSrcOf(html, 'https://www.lootlemon.com/weapon/hellfire-bl1'), 'https://img.lootlemon.com/dynamic/weapons/bl1/cards/hellfire-bl1.avif')
    assert.equal(cardSrcOf(html, 'https://borderlands.fandom.com/wiki/Hellfire'), null)
    assert.equal(cardSrcOf('<main><p>no card</p></main>', 'https://www.lootlemon.com/weapon/x-bl1'), null)
  })

  test('a reading keeps the printed numbers; a reading with no level is refused', () => {
    assert.equal(reading.level, 69)
    assert.equal(reading.fire_rate, 12.5)
    assert.equal(reading.multiplier, 4)
    assert.throws(() => validateReading({ damage: 10 }), /no level/)
  })

  test('a weapon roll takes the card numbers; a fixed tech rating is not a picked multiplier', () => {
    const fixed = rollFromCard(reading, 'weapon', [{ element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }], false, ids)!
    assert.deepEqual([fixed.level, fixed.damage, fixed.accuracy, fixed.fire_rate, fixed.magazine, fixed.element_id, fixed.multiplier], [69, 271, 89.2, 12.5, 36, 'incendiary', null])
    const spread = rollFromCard(reading, 'weapon', [{ element_id: 'incendiary', multiplier_min: 1, multiplier_max: 4 }], false, ids)!
    assert.equal(spread.multiplier, 4)
    assert.equal(rollFromCard(reading, 'class-mod', [], false, ids), null)
  })

  test('an agent that must see an image gets it: Codex attaches it, Claude Code may only Read', () => {
    const codex = launch('codex', 'gpt-6.2-sol', { cwd: '/tmp', outFile: '/tmp/x', images: ['/data/cards/a.png'] })
    assert.deepEqual(codex.args.slice(codex.args.indexOf('-i'), codex.args.indexOf('-i') + 2), ['-i', '/data/cards/a.png'])
    const claude = launch('claude', 'claude-sonnet-5-5', { cwd: '/tmp', outFile: '/tmp/x', images: ['/data/cards/a.png'] })
    assert.deepEqual(claude.args.slice(claude.args.indexOf('--tools'), claude.args.indexOf('--tools') + 2), ['--tools', 'Read'])
    assert.ok(claude.args.includes('/data/cards'))
  })
})
