import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { searchLinks, searchText } from '../../shared/web-search.ts'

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
})
