import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('page-library')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, getDb } = await import('../store/db.ts')
const src = await import('../research/sources.ts')
const cap = await import('../sources/captures.ts')
const { gatherEvidence, hasEvidence, capturesText } = await import('../research/evidence.ts')

const WEAPONS = 'https://borderlands.fandom.com/wiki/Weapons_(Borderlands)'
const ROLAND = 'https://borderlands.fandom.com/wiki/Roland'
const ARTIFACTS = 'https://borderlands.fandom.com/wiki/Artifacts'
let smgs: string[] = []
let pistol = ''
let otherWeapon = ''
let rolandArtifact = ''
let rolandMod = ''

const scopes = (id: string) => src.scopesOf(lib.findRow(id)!, null)
const library = (id: string) => src.sourcesView(id, scopes(id)).library
const own = (id: string) => src.activeUrls(id)
const pageId = (url: string) => src.pageByUrl(url)!.id

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  smgs = lib.listRows({ group: 'weapon/smg' }).slice(0, 3).map((r) => r.id)
  pistol = lib.listRows({ group: 'weapon/repeater-pistol' })[0]!.id
  otherWeapon = lib.listRows({ group: 'weapon/sniper-rifle' })[0]!.id
  rolandArtifact = lib.listRows({ group: 'artifact/roland' })[0]!.id
  rolandMod = lib.listRows({ group: 'class-mod/roland' })[0]!.id
  for (const url of [WEAPONS, ROLAND, ARTIFACTS]) cap.saveCapture({ url, text: `Page ${url}`, method: 'fetch', signal: null })
  // Every SMG and the pistol have the general Weapons page as their own page, as a store from before shared pages moved on their own would.
  for (const id of [...smgs, pistol]) getDb().prepare(`INSERT INTO sources (candidate_id, url, site, state, added_by, added_at) VALUES (?, ?, 'wiki', 'active', 'agent', '')`).run(id, WEAPONS)
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('the page library', () => {
  test('Move to library takes the page off every row that had it and links each of them to the one library page', () => {
    const out = src.moveToLibrary(smgs[0]!, WEAPONS)
    assert.deepEqual(out.converted.map((r) => r.id).sort(), [...smgs, pistol].sort())
    for (const id of [...smgs, pistol]) {
      assert.ok(!own(id).includes(WEAPONS), 'no own copy left')
      const hits = library(id)
      assert.equal(hits.length, 1)
      assert.equal(hits[0]!.url, WEAPONS)
      assert.equal(hits[0]!.direct, true)
    }
    assert.equal(src.libraryPages().length, 1, 'one page in the library')
    assert.equal(src.libraryPages()[0]!.added_from, lib.findRow(smgs[0]!)!.name)
  })

  test('a type uses a library page: every weapon gets it, each page once, named by the lowest link', () => {
    const out = src.linkPage(pageId(WEAPONS), { kind: 'group', value: 'weapon' })
    assert.equal(out.label, 'Weapons')
    assert.equal(library(otherWeapon)[0]!.via.label, 'Weapons')
    assert.equal(library(otherWeapon)[0]!.direct, false)
    assert.equal(library(smgs[1]!).length, 1, 'linked directly and through Weapons, still one page')
    assert.equal(library(smgs[1]!)[0]!.direct, true)
    const ev = gatherEvidence(smgs[1]!)
    assert.equal(ev.shared.filter((s) => s.capture.url === WEAPONS).length, 1)
    assert.throws(() => src.linkPage(pageId(WEAPONS), { kind: 'group', value: 'weapon' }), /Weapons already uses this page/)
  })

  test('a row with no page of its own can be drafted from library pages alone', () => {
    src.addToLibrary(ROLAND)
    src.addToLibrary(ARTIFACTS)
    src.linkPage(pageId(ROLAND), { kind: 'group', value: 'artifact/roland' })
    src.linkPage(pageId(ROLAND), { kind: 'group', value: 'class-mod/roland' })
    src.linkPage(pageId(ARTIFACTS), { kind: 'item', value: rolandArtifact })
    const ev = gatherEvidence(rolandArtifact)
    assert.equal(ev.own.length, 0)
    assert.ok(hasEvidence(ev))
    assert.deepEqual(ev.shared.map((s) => s.capture.url).sort(), [ARTIFACTS, ROLAND].sort())
    const text = capturesText(ev)
    assert.match(text, /Library page linked to this entity: https:\/\/borderlands.fandom.com\/wiki\/Artifacts/)
    assert.match(text, /Library page for Artifacts → Roland/)
    assert.equal(library(rolandMod)[0]!.via.label, 'Class mods → Roland')
    assert.deepEqual(library(rolandMod)[0]!.uses.map((u) => u.label).sort(), ['Artifacts → Roland', 'Class mods → Roland'])
  })

  test('adding a library URL to a row links it instead of making an own copy', () => {
    assert.equal(src.addSource(pistol, ROLAND, 'agent', scopes(pistol)), 'library')
    assert.ok(!own(pistol).includes(ROLAND))
    assert.ok(library(pistol).some((h) => h.url === ROLAND && h.direct))
    // Already got through a group: no extra link.
    const before = src.linksOf(pageId(ROLAND)).length
    assert.equal(src.addSource(rolandMod, ROLAND, 'agent', scopes(rolandMod)), 'library')
    assert.equal(src.linksOf(pageId(ROLAND)).length, before)
  })

  test('Unlink stops one user; Take out gives linked items their own copy back and drops the places', () => {
    const pistolLink = src.linksOf(pageId(ROLAND)).find((l) => l.target_value === pistol)!
    assert.equal(src.unlink(pistolLink.id).label, lib.findRow(pistol)!.name)
    assert.ok(!library(pistol).some((h) => h.url === ROLAND))
    const out = src.takeOut(pageId(WEAPONS))
    assert.deepEqual(out.restored.map((r) => r.id).sort(), [...smgs, pistol].sort())
    assert.deepEqual(out.dropped, ['Weapons'])
    for (const id of [...smgs, pistol]) assert.ok(own(id).includes(WEAPONS))
    assert.equal(src.pageByUrl(WEAPONS), undefined)
  })

  test('the library view counts the rows each page and each link reaches', () => {
    const view = src.libraryView(lib.workingRows())
    const roland = view.find((v) => v.url === ROLAND)!
    assert.ok(roland.covers >= 2)
    assert.equal(roland.uses.length, 2)
    assert.ok(roland.uses.every((u) => u.covers >= 1))
  })

  test('an older store’s shared pages become library pages with the same places', () => {
    getDb().exec(`CREATE TABLE shared_sources (id INTEGER PRIMARY KEY, url TEXT NOT NULL, site TEXT NOT NULL, scope_kind TEXT NOT NULL, scope_value TEXT NOT NULL, history TEXT NOT NULL DEFAULT '[]', added_at TEXT NOT NULL)`)
    const MAL = 'https://borderlands.fandom.com/wiki/Maliwan'
    getDb().prepare(`INSERT INTO shared_sources (url, site, scope_kind, scope_value, added_at) VALUES (?, 'wiki', 'manufacturer', 'maliwan', ''), (?, 'wiki', 'character', 'lilith', '')`).run(MAL, MAL)
    closeDb()
    getDb()
    const page = src.pageByUrl(MAL)!
    assert.deepEqual(src.linksOf(page.id).map((l) => `${l.target_kind}:${l.target_value}`).sort(), ['group:artifact/lilith', 'group:class-mod/lilith', 'manufacturer:maliwan'])
    assert.ok(!getDb().prepare("SELECT 1 FROM sqlite_master WHERE name = 'shared_sources'").get())
  })

  test('a page a second row finds goes in the library: both rows use it from there, and later rows pick it up', () => {
    const PAGE = 'https://borderlands.fandom.com/wiki/Machine_Gun_(Title)'
    const [a, b, c, d] = lib.listRows({ group: 'weapon/combat-rifle' }).slice(0, 4).map((r) => r.id)
    assert.equal(src.addSource(a!, PAGE, 'agent', scopes(a!)), 'added', 'the first row keeps it as its own page')
    assert.equal(src.pageByUrl(PAGE), undefined)
    assert.equal(src.addSource(b!, PAGE, 'agent', scopes(b!)), 'moved')
    for (const id of [a!, b!]) {
      assert.ok(!own(id).includes(PAGE), 'no own copy left')
      assert.ok(library(id).some((h) => h.url === PAGE && h.direct))
    }
    assert.equal(src.pageByUrl(PAGE)!.added_from, lib.findRow(a!)!.name, 'named after the row that had it first')
    assert.equal(src.addSource(c!, PAGE, 'operator', scopes(c!)), 'library', 'a later row links to the library page')
    assert.deepEqual(src.linksOf(pageId(PAGE)).map((l) => l.target_value).sort(), [a!, b!, c!].sort())
    // A row that rejected the page is not given it by a run.
    src.rejectSource(d!, PAGE)
    assert.equal(src.addSource(d!, PAGE, 'agent', scopes(d!)), 'rejected')
    assert.ok(!library(d!).some((h) => h.url === PAGE))
  })

  test('a page only a rejected row had stays an own page for the next row', () => {
    const PAGE = 'https://borderlands.fandom.com/wiki/Talk:Machine_Gun_(Title)'
    const [a, b] = lib.listRows({ group: 'weapon/combat-rifle' }).slice(4, 6).map((r) => r.id)
    src.rejectSource(a!, PAGE)
    assert.equal(src.addSource(b!, PAGE, 'agent', scopes(b!)), 'added')
    assert.equal(src.pageByUrl(PAGE), undefined)
  })

  test('Out of library from an item: that item keeps the page even when it only had it through a place; the places stop using it', () => {
    const PAGE = 'https://borderlands.fandom.com/wiki/Talk:Machine_Pistol_(Title)'
    src.addToLibrary(PAGE)
    src.linkPage(pageId(PAGE), { kind: 'group', value: 'weapon/repeater-pistol' })
    const otherPistol = lib.listRows({ group: 'weapon/repeater-pistol' })[1]!.id
    assert.ok(library(pistol).some((h) => h.url === PAGE && !h.direct), 'the pistol has it through Repeater pistols')
    src.rejectSource(pistol, PAGE)
    const out = src.takeOut(pageId(PAGE), pistol)
    assert.deepEqual(out.restored.map((r) => r.id), [pistol])
    assert.ok(own(pistol).includes(PAGE), 'the pistol has it as its own page, even after an old reject')
    assert.ok(!own(otherPistol).includes(PAGE), 'the other pistols, which only had it through the place, lose it')
    assert.equal(src.pageByUrl(PAGE), undefined)
    assert.ok(!library(pistol).some((h) => h.url === PAGE))
    assert.throws(() => src.takeOut(pageId(ROLAND), 'no-such-row'), /no candidate/)
    assert.ok(src.pageByUrl(ROLAND), 'a refused take out changes nothing')
  })
})
