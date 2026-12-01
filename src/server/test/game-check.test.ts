import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { lootlemonGame, wikiGame } from '../sources/game-check.ts'

describe('Find pages keeps Borderlands 1 pages only', () => {
  test('wiki: categories decide; a page in any Borderlands 1 category stays', () => {
    // Raider (enemy) and Badass Psycho, as the wiki has them.
    const raider = wikiGame(["Category:Appears in Captain Scarlett and Her Pirate's Booty", 'Category:Article stubs', 'Category:Borderlands 2 characters', 'Category:Enemies', 'Category:Sand pirates'])
    assert.equal(raider.ok, false)
    assert.match((raider as { why: string }).why, /Borderlands 2 page, not Borderlands 1/)
    assert.equal(wikiGame(['Category:Appears in Borderlands 2', 'Category:Borderlands 2 characters', 'Category:Bandits']).ok, false)
    assert.equal(wikiGame(['Category:Borderlands 3 enemies']).ok, false)
    assert.equal(wikiGame(['Category:Borderlands: The Pre-Sequel characters']).ok, false)
    assert.equal(wikiGame(["Category:Tiny Tina's Wonderlands weapons"]).ok, false)
    // Bandit (enemy), Hellfire, Bone Head, a DLC-only page, and a page in BL1 and BL2 both.
    assert.equal(wikiGame(['Category:Appears in Borderlands', 'Category:Appears in The Secret Armory of General Knoxx', 'Category:Bandits']).ok, true)
    assert.equal(wikiGame(['Category:Weapons in Borderlands', 'Category:Maliwan']).ok, true)
    assert.equal(wikiGame(['Category:Borderlands characters', 'Category:Bosses']).ok, true)
    assert.equal(wikiGame(["Category:Appears in Mad Moxxi's Underdome Riot"]).ok, true)
    assert.equal(wikiGame(['Category:Appears in Borderlands', 'Category:Appears in Borderlands 2']).ok, true)
    // Housekeeping is not a game: the all-games Jakobs page stays.
    assert.equal(wikiGame(['Category:Borderlands 4 Articles Under Construction', 'Category:Jakobs', 'Category:Manufacturers', 'Category:Pages using DynamicPageList3 parser function']).ok, true)
    // No game named at all: kept.
    assert.equal(wikiGame(['Category:Enemies', 'Category:Humans']).ok, true)
    assert.equal(wikiGame([]).ok, true)
  })

  test('LootLemon: the address suffix, then the title tag', () => {
    assert.equal(lootlemonGame('https://www.lootlemon.com/weapon/hellfire-bl1', null).ok, true)
    assert.equal(lootlemonGame('https://www.lootlemon.com/weapon/hellfire-bl2', null).ok, false)
    assert.equal(lootlemonGame('https://www.lootlemon.com/weapon/x-tps', null).ok, false)
    assert.equal(lootlemonGame('https://www.lootlemon.com/loot-source/bone-head', 'Bone Head • BL1 – Unique Enemy | Lootlemon').ok, true)
    const scar = lootlemonGame('https://www.lootlemon.com/loot-source/scar', 'Scar • BL2 – Unique Enemy | Lootlemon')
    assert.equal(scar.ok, false)
    assert.match((scar as { why: string }).why, /Borderlands 2 page/)
    assert.equal(lootlemonGame('https://www.lootlemon.com/location/arid-badlands', null).ok, true)
  })
})
