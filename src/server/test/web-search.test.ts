import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { imageSearchLinks, searchLinks, searchText, webSearchLinks } from '../../shared/web-search.ts'

const row = (over: Record<string, unknown>) => ({ name: 'Mortar', extractName: 'Mortar', group: 'weapon', itemType: 'weapon', subtype: 'rocket-launcher', characterId: null, ...over })

describe('keyword search', () => {
  test('the name in quotes, the game, and what kind of thing it is', () => {
    assert.equal(searchText(row({})), '"Mortar" Borderlands 1 rocket launcher')
    assert.equal(searchText(row({ name: 'Healing Shield', itemType: 'shield', group: 'shield', subtype: 'healing' })), '"Healing Shield" Borderlands 1 healing shield')
    assert.equal(searchText(row({ name: 'Catalyst', itemType: 'class-mod', group: 'class-mod', subtype: null, characterId: 'lilith' })), '"Catalyst" Borderlands 1 Lilith class mod')
    assert.equal(searchText(row({ name: 'Bone Head', itemType: null, group: 'enemy', subtype: null })), '"Bone Head" Borderlands 1 enemy')
  })

  test('Google links, with the extract name only when it differs', () => {
    const links = searchLinks(row({}))
    assert.equal(links.url, 'https://www.google.com/search?q=%22Mortar%22%20Borderlands%201%20rocket%20launcher')
    assert.deepEqual(links.more.map((m) => m.label), ['Wiki', 'LootLemon', 'Images'])
    assert.match(links.more[0]!.url, /site%3Aborderlands\.fandom\.com/)
    assert.deepEqual(searchLinks(row({ extractName: 'barrel4_Mortar' })).more.map((m) => m.label), ['Wiki', 'LootLemon', 'Images', 'Extract name'])
  })

  test('image searches: Google Images with the name, the wiki file search, and image searches limited to each site', () => {
    const links = imageSearchLinks({ name: 'HellFire', group: 'weapon', itemType: 'weapon', subtype: 'smg', characterId: null })
    assert.equal(links.text, '"HellFire" Borderlands 1 smg')
    assert.match(links.url, /udm=2/)
    assert.ok(decodeURIComponent(links.url).includes('"HellFire" Borderlands 1 smg'))
    const wiki = links.more.find((m) => m.label === 'Wiki files')!
    assert.equal(wiki.url, 'https://borderlands.fandom.com/wiki/Special:Search?query=HellFire&ns%5B0%5D=6&scope=internal')
    assert.ok(links.more.every((m) => decodeURIComponent(m.url.replace(/\+/g, ' ')).includes('HellFire')))
  })

  test('page searches: Google with the name, the wiki on Google, the wiki search, LootLemon, and the extract name when it differs', () => {
    const links = webSearchLinks({ name: 'HellFire', extractName: 'HellFire', group: 'weapon', itemType: 'weapon', subtype: 'smg', characterId: null })
    assert.equal(links.text, '"HellFire" Borderlands 1 smg')
    assert.doesNotMatch(links.url, /udm=/)
    assert.deepEqual(links.more.map((m) => m.label), ['Wiki on Google', 'Wiki search', 'LootLemon'])
    assert.equal(links.more[1]!.url, 'https://borderlands.fandom.com/wiki/Special:Search?query=HellFire&scope=internal')
    assert.ok(links.more.every((m) => decodeURIComponent(m.url.replace(/\+/g, ' ')).includes('HellFire')))
    assert.equal(webSearchLinks({ name: 'Mortar', extractName: 'barrel4_Mortar', group: 'weapon', itemType: 'weapon', subtype: null, characterId: null }).more.at(-1)!.label, 'Extract name')
  })
})
