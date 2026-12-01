import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'
import { installStubAgents } from './stubs.ts'

const store = tempStore('index')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
const stub = installStubAgents(store)

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb } = await import('../store/db.ts')
const cap = await import('../sources/captures.ts')
const src = await import('../research/sources.ts')
const idx = await import('../research/index.ts')
const find = await import('../research/find.ts')

const SITEMAP = [
  'https://www.lootlemon.com/weapon/hellfire-bl1',
  'https://www.lootlemon.com/weapon/hellfire-bl2',
  'https://www.lootlemon.com/weapon/hellfire-flamethrower-bl1',
  'https://www.lootlemon.com/class-mod/catalyst-lilith-bl1',
  'https://www.lootlemon.com/weapon/the-clipper-bl1',
  'https://www.lootlemon.com/class/lilith',
]
let hellfire = ''

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  hellfire = lib.listRows({ q: 'hellfire', group: 'weapon/smg' })[0]!.id
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('where Find pages gets its addresses', () => {
  test('LootLemon pages come from its sitemap: the Borderlands 1 page that names the entity first, other games left out', () => {
    const hits = idx.matchLootlemon({ name: 'Hellfire', characterId: null, group: 'weapon' }, SITEMAP).map((h) => h.url)
    assert.equal(hits[0], 'https://www.lootlemon.com/weapon/hellfire-bl1')
    assert.ok(!hits.includes('https://www.lootlemon.com/weapon/hellfire-bl2'))
    const catalyst = idx.matchLootlemon({ name: 'Catalyst', characterId: 'lilith', group: 'class-mod' }, SITEMAP).map((h) => h.url)
    assert.deepEqual(catalyst, ['https://www.lootlemon.com/class-mod/catalyst-lilith-bl1'])
    assert.deepEqual(idx.matchLootlemon({ name: 'The Clipper', characterId: null, group: 'weapon' }, SITEMAP).map((h) => h.url), ['https://www.lootlemon.com/weapon/the-clipper-bl1'])
    assert.deepEqual(idx.matchLootlemon({ name: 'Healing Shield', characterId: null, group: 'shield' }, SITEMAP), [], 'a common item with no page gives no match')
  })

  test('enemy and location pages carry no game in the address: kept, then checked by their title', async () => {
    const urls = [
      'https://www.lootlemon.com/loot-source/bone-head',
      'https://www.lootlemon.com/loot-source/bone-head-3',
      'https://www.lootlemon.com/loot-source/bonehead-2-0',
      'https://www.lootlemon.com/weapon/bone-head-bl2',
    ]
    const hits = idx.matchLootlemon({ name: 'Bone Head', characterId: null, group: 'enemy' }, urls)
    assert.deepEqual(hits.map((h) => h.url), ['https://www.lootlemon.com/loot-source/bone-head', 'https://www.lootlemon.com/loot-source/bone-head-3'])
    assert.ok(hits.every((h) => h.checkGame))
    assert.equal(idx.lootlemonTitleGame('Bone Head • BL1 – Unique Enemy | Lootlemon'), 'BL1')
    assert.equal(idx.lootlemonTitleGame('Bone Head 3.0 • BL2 – Mini-Boss | Lootlemon'), 'BL2')
    const titles: Record<string, string> = {
      'https://www.lootlemon.com/loot-source/bone-head': 'Bone Head • BL1 – Unique Enemy | Lootlemon',
      'https://www.lootlemon.com/loot-source/bone-head-3': 'Bone Head 3.0 • BL2 – Mini-Boss | Lootlemon',
    }
    idx.setLootlemonTitle(async (u) => titles[u] ?? null)
    const checked = await idx.checkLootlemonGames(hits)
    assert.match(checked.find((c) => c.url.endsWith('bone-head-3'))!.dropped!, /BL2 page, not Borderlands 1/, 'the Borderlands 2 page is marked dropped, with the reason')
    const kept = checked.filter((c) => !c.dropped)
    assert.equal(kept.length, 1, 'the Borderlands 2 page is dropped')
    assert.equal(kept[0]!.url, 'https://www.lootlemon.com/loot-source/bone-head')
    assert.equal(kept[0]!.note, 'page title: Bone Head • BL1 – Unique Enemy')
    assert.equal(kept[0]!.checkGame, undefined)
    idx.setLootlemonTitle(async () => null)
    assert.match((await idx.checkLootlemonGames(hits))[0]!.note!, /check the page is Borderlands 1/, 'an unreadable title is still offered, with a warning')
  })

  test('links on a captured page that name the entity or are subpages of its article are offered; the rest are not', () => {
    const article = 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'
    src.addSource(hellfire, article, 'operator', [])
    cap.saveCapture({
      url: article,
      text: 'Hellfire',
      html: `<main><p>Main article: <a href="/wiki/Hellfire_(Borderlands)/Mechanics">Hellfire (Borderlands)/Mechanics</a></p>
        <a href="/wiki/Maliwan">Maliwan</a><a href="/wiki/File:Hellfire.png">image</a><a href="/wiki/Hellfire_(Borderlands_2)">Hellfire (Borderlands 2)</a>
        <a href="https://www.lootlemon.com/weapon/hellfire-bl1">LootLemon</a></main>`,
      method: 'fetch',
      signal: null,
    })
    const links = idx.linkCandidates(hellfire, lib.findRow(hellfire)!).map((l) => l.url)
    assert.ok(links.includes('https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)/Mechanics'))
    assert.ok(links.includes('https://www.lootlemon.com/weapon/hellfire-bl1'))
    assert.ok(!links.some((l) => /Maliwan|File:/.test(l)))
  })

  test('the prompt lists every candidate, with no fixed number of pages', () => {
    const prompt = find.findPrompt(lib.findRow(hellfire)!, [], [], [{ url: 'https://www.lootlemon.com/weapon/hellfire-bl1', title: '/weapon/hellfire-bl1', from: 'lootlemon sitemap' }])
    assert.match(prompt, /hellfire-bl1 · lootlemon sitemap/)
    assert.match(prompt, /There is no fixed number/)
    assert.doesNotMatch(prompt, /Usually there is one wiki page and one LootLemon page/)
  })

  test('the link hop stores only links the agent kept and that were really on the pages', async () => {
    stub.reply('other.txt', { keep: [{ url: 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)/Mechanics', why: 'mechanics subpage' }, { url: 'https://borderlands.fandom.com/wiki/Invented_Page', why: 'made up' }] })
    find.setPageCheck(async () => ({ ok: true, why: 'stub' }))
    const added = await find.findLinkedPages(hellfire)
    assert.deepEqual(added, ['https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)/Mechanics'])
  })

  test('the link hop leaves out a linked page for another game', async () => {
    const BL2 = 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands_2)'
    stub.reply('other.txt', { keep: [{ url: BL2, why: 'the BL2 one' }] })
    const checked: string[] = []
    find.setPageCheck(async (url) => (checked.push(url), url === BL2 ? { ok: false, why: 'a Borderlands 2 page, not Borderlands 1' } : { ok: true, why: 'stub' }))
    assert.deepEqual(await find.findLinkedPages(hellfire), [])
    assert.deepEqual(checked, [BL2], 'it was a link on the page, and the game check dropped it')
    find.setPageCheck(async () => ({ ok: true, why: 'stub' }))
  })

  test("a wiki page whose infobox gives the row's own game part is described to the agent and marked a match", () => {
    const havoc = lib.listRows({ q: 'havoc' }).find((r) => r.pathOriginal.toLowerCase().includes('machinegun'))!
    assert.equal(idx.assetPart(havoc), 'Title_Firerate1_Havoc')
    const note = idx.previewNote({ title: 'Havoc', infobox: { type: 'Support Machine Gun', model: 'Havoc', rarity: 'Common' }, parts: ['Title_Firerate1_Havoc'], lead: 'The Havoc is the title of a group of Support Machine Guns.' })
    assert.match(note, /type Support Machine Gun · model Havoc · rarity Common · part Title_Firerate1_Havoc · The Havoc is the title/)
    const prompt = find.findPrompt(havoc, [], [], [{ url: 'https://borderlands.fandom.com/wiki/Havoc', title: 'Havoc', from: 'wiki title', match: 'the wiki infobox gives this item part' }])
    assert.match(prompt, /wiki\/Havoc · wiki title · MATCH: /)
    assert.match(prompt, /common \(non-unique\) weapon/)
  })

  test('a matched page is stored even when the agent leaves it out', async () => {
    const havoc = lib.listRows({ q: 'havoc' }).find((r) => r.pathOriginal.toLowerCase().includes('machinegun'))!
    find.setCandidateSource(async () => [
      { url: 'https://borderlands.fandom.com/wiki/Havoc', title: 'Havoc', from: 'wiki search', match: 'the wiki infobox gives this item part, Title_Firerate1_Havoc' },
      { url: 'https://borderlands.fandom.com/wiki/Massacre', title: 'Massacre', from: 'wiki search' },
    ])
    find.setPageCheck(async () => ({ ok: true, why: 'stub' }))
    find.setTalkCheck(async () => null)
    stub.reply('find.json', { pages: [{ url: 'https://borderlands.fandom.com/wiki/Machine_Gun_(Title)', why: 'overview of the titles' }] })
    assert.equal(lib.findRow(havoc.id)!.found, false)
    const out = await find.findPages(havoc.id)
    assert.equal(lib.findRow(havoc.id)!.found, true, 'a finished Find pages marks the row found')
    const smgs = lib.groupTree().find((g) => g.key === 'weapon')!.children.find((c) => c.key === `weapon/${havoc.subtype}`)!
    assert.ok(smgs.found >= 1)
    assert.ok(out.stored.includes('https://borderlands.fandom.com/wiki/Havoc'))
    assert.ok(out.stored.includes('https://borderlands.fandom.com/wiki/Machine_Gun_(Title)'))
    assert.ok(!out.stored.includes('https://borderlands.fandom.com/wiki/Massacre'), 'an unmatched candidate still needs the agent')
  })
})
