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

describe('Find pages filters the candidates before the agent sees them', async () => {
  const idx = await import('../research/index.ts')
  const { findPrompt } = await import('../research/find.ts')
  const W = (t: string) => `https://borderlands.fandom.com/wiki/${t.replace(/ /g, '_')}`
  const CATS: Record<string, string[]> = {
    'Raider (enemy)': ['Category:Appears in Captain Scarlett and Her Pirate\'s Booty', 'Category:Borderlands 2 characters'],
    'Badass Psycho': ['Category:Appears in Borderlands 2', 'Category:Borderlands 2 characters'],
    'Badass Psycho (Borderlands)': ['Category:Appears in Borderlands'],
    'Bandit (enemy)': ['Category:Appears in Borderlands', 'Category:Bandits'],
    'Bandit (Borderlands)': ['Category:Appears in Borderlands'],
    Jakobs: ['Category:Borderlands 4 Articles Under Construction', 'Category:Manufacturers'],
    'Jakobs (Borderlands)': ['Category:Weapons in Borderlands'],
    'Hellfire (Borderlands)': ['Category:Weapons in Borderlands'],
    Hellfire: ['Category:Weapons in Borderlands 2'],
  }
  idx.setWikiCategories(async (titles) => new Map(titles.filter((t) => CATS[t]).map((t) => [t, CATS[t]!])))
  const cand = (t: string, extra: Partial<{ match: string }> = {}) => ({ url: W(t), title: t, from: 'wiki search' as const, ...extra })

  test('another game is dropped; a plain title with a twin gives way to it; a Borderlands 1 page is never lost', async () => {
    const out = await idx.checkWikiGames([cand('Raider (enemy)'), cand('Badass Psycho'), cand('Bandit (enemy)'), cand('Jakobs'), cand('Hellfire (Borderlands)'), cand('Talk:Hellfire (Borderlands)'), cand('Hellfire', { match: 'its infobox part' })])
    const by = (t: string) => out.find((c) => c.title === t || c.url === W(t))
    assert.match(by('Raider (enemy)')!.dropped!, /Borderlands 2 page/)
    // Badass Psycho (BL2) is replaced by its BL1 twin, which was not offered yet.
    assert.equal(out.filter((c) => c.url === W('Badass Psycho')).length, 0)
    assert.equal(by('Badass Psycho (Borderlands)')!.dropped, undefined)
    // Bandit (enemy) names Borderlands 1 itself, so it stays even though a twin exists.
    assert.equal(by('Bandit (enemy)')!.dropped, undefined)
    // Jakobs names no game (housekeeping only) and has a BL1 twin: the twin is offered instead.
    assert.equal(by('Jakobs (Borderlands)')!.dropped, undefined)
    // The Talk page is judged by its article; a matched page is never dropped.
    assert.equal(by('Talk:Hellfire (Borderlands)')!.dropped, undefined)
    assert.equal(by('Hellfire')!.dropped, undefined)
  })

  test('a plain title whose twin is already offered is dropped with the reason', async () => {
    const out = await idx.checkWikiGames([cand('Jakobs (Borderlands)'), cand('Jakobs')])
    assert.match(out.find((c) => c.url === W('Jakobs'))!.dropped!, /Borderlands 1 page for it, Jakobs \(Borderlands\)/)
  })

  test('the prompt leaves out dropped candidates and names the library pages the row already gets', () => {
    const row = { id: 'x', name: 'Bandit Raider', extractName: 'Bandit Raider', pathOriginal: 'a.b', className: 'AIPawnBalanceDefinition', group: 'enemy', itemType: null, subtype: null, characterId: null, family: 'Bandits', named: false, origin: '' } as never
    const prompt = findPrompt(row, [], [], [cand('Bandit (enemy)'), { ...cand('Raider (enemy)'), dropped: 'a Borderlands 2 page' }], [{ url: W('Bandits'), label: 'for Enemies → Bandits' }])
    assert.ok(prompt.includes(W('Bandit (enemy)')))
    assert.ok(!prompt.includes(W('Raider (enemy)')))
    assert.match(prompt, /already gets these pages from the page library[\s\S]*Bandits \(for Enemies → Bandits\)/)
  })
})
