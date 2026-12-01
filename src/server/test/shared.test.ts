import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('shared')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, getDb } = await import('../store/db.ts')
const src = await import('../research/sources.ts')
const cap = await import('../sources/captures.ts')
const { gatherEvidence } = await import('../research/evidence.ts')

const WEAPONS = 'https://borderlands.fandom.com/wiki/Weapons_(Borderlands)'
const ROLAND = 'https://borderlands.fandom.com/wiki/Roland'
let smgs: string[] = []
let pistol = ''
let rolandArtifact = ''
let rolandMod = ''

const scopes = (id: string) => src.scopesOf(lib.findRow(id)!, null)
const shared = (id: string) => src.sourcesView(id, scopes(id)).shared
const own = (id: string) => src.activeUrls(id)

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  smgs = lib.listRows({ group: 'weapon/smg' }).slice(0, 3).map((r) => r.id)
  pistol = lib.listRows({ group: 'weapon/repeater-pistol' })[0]!.id
  rolandArtifact = lib.listRows({ group: 'artifact/roland' })[0]!.id
  rolandMod = lib.listRows({ group: 'class-mod/roland' })[0]!.id
  cap.saveCapture({ url: WEAPONS, text: 'Weapons in Borderlands', method: 'fetch', signal: null })
  // Every SMG and the pistol found the general Weapons page as their own page.
  for (const id of [...smgs, pistol]) src.addSource(id, WEAPONS, 'agent', [])
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('shared pages up the Library tree', () => {
  test('↑ from an item shares the page with its subgroup and takes it off every row under it', () => {
    const out = src.shareUp(smgs[0]!, WEAPONS)
    assert.equal(out.label, 'Weapons → SMG')
    assert.deepEqual(out.removedFrom.map((r) => r.id).sort(), [...smgs].sort(), 'all three SMGs lose their own copy')
    for (const id of smgs) {
      assert.ok(!own(id).includes(WEAPONS))
      assert.equal(shared(id)[0]!.scopeLabel, 'Weapons → SMG')
      assert.equal(shared(id)[0]!.up, 'Up to Weapons')
      assert.equal(shared(id)[0]!.down, `Back to ${lib.findRow(smgs[0]!)!.name}`)
    }
    assert.ok(own(pistol).includes(WEAPONS), 'a pistol is not under SMG and keeps its own copy')
  })

  test('↑ again moves it to Weapons: the pistol loses its copy and the SMG share is folded in', () => {
    const id = src.sharesOf(WEAPONS)[0]!.id
    const out = src.moveSharedUp(id)
    assert.equal(out.label, 'Weapons')
    assert.deepEqual(out.removedFrom.map((r) => r.id), [pistol])
    assert.deepEqual(src.sharesOf(WEAPONS).map((r) => r.scope_value), ['weapon'], 'one share, not two')
    assert.equal(shared(pistol)[0]!.down, 'Down to Weapons → SMG')
    assert.throws(() => src.shareUrl(WEAPONS, { kind: 'group', value: 'weapon/smg' }), /already shared with Weapons, which covers Weapons → SMG/)
  })

  test('a draft gets the page once, however many places and copies point at it', () => {
    src.shareUrl(WEAPONS, { kind: 'manufacturer', value: 'maliwan' })
    getDb().prepare(`INSERT INTO sources (candidate_id, url, site, state, added_by, added_at) VALUES (?, ?, 'wiki', 'active', 'operator', '')`).run(smgs[1]!, WEAPONS)
    const row = lib.findRow(smgs[1]!)!
    const all = src.matchingShared([...src.scopesOf(row, null), { kind: 'manufacturer', value: 'maliwan' }])
    assert.equal(all.filter((r) => r.url === WEAPONS).length, 1)
    const ev = gatherEvidence(smgs[1]!)
    assert.equal([...ev.own.map((c) => c.url), ...ev.shared.map((s) => s.capture.url)].filter((u) => u === WEAPONS).length, 1)
    getDb().prepare('DELETE FROM sources WHERE candidate_id = ? AND url = ?').run(smgs[1]!, WEAPONS)
    src.removeShared(src.sharesOf(WEAPONS).find((r) => r.scope_kind === 'manufacturer')!.id)
  })

  test('↓ back down undoes one step at a time and gives rows their own copy back', () => {
    const atWeapons = src.sharesOf(WEAPONS)[0]!
    const one = src.moveSharedDown(atWeapons.id)
    assert.equal(one.to, 'Weapons → SMG')
    assert.deepEqual(one.restored.map((r) => r.id), [pistol], 'the pistol is not under SMG, so its own copy comes back')
    assert.deepEqual(src.sharesOf(WEAPONS).map((r) => r.scope_value), ['weapon/smg'])
    const two = src.moveSharedDown(src.sharesOf(WEAPONS)[0]!.id)
    assert.equal(two.to, lib.findRow(smgs[0]!)!.name)
    assert.deepEqual(two.restored.map((r) => r.id).sort(), [...smgs].sort())
    assert.equal(src.sharesOf(WEAPONS).length, 0)
    for (const id of [...smgs, pistol]) assert.ok(own(id).includes(WEAPONS))
  })

  test('one page can be shared with Artifacts → Roland and Class mods → Roland, and each row shows where it comes from', () => {
    src.addSource(rolandArtifact, ROLAND, 'operator', [])
    src.shareUp(rolandArtifact, ROLAND)
    const first = src.sharesOf(ROLAND)[0]!
    const also = src.alsoShare(first.id, { kind: 'group', value: 'class-mod/roland' })
    assert.equal(also.label, 'Class mods → Roland')
    assert.deepEqual(src.sharesOf(ROLAND).map((r) => r.scope_value).sort(), ['artifact/roland', 'class-mod/roland'])
    assert.equal(shared(rolandArtifact)[0]!.scopeLabel, 'Artifacts → Roland')
    assert.deepEqual(shared(rolandArtifact)[0]!.also, ['Class mods → Roland'])
    assert.equal(shared(rolandMod)[0]!.scopeLabel, 'Class mods → Roland')
    // Sharing it with Everything folds both in, and back down brings both back.
    const all = src.alsoShare(first.id, { kind: 'game', value: 'borderlands' })
    assert.deepEqual(src.sharesOf(ROLAND).map((r) => r.scope_kind), ['game'])
    assert.equal(all.label, 'Everything')
    src.moveSharedDown(src.sharesOf(ROLAND)[0]!.id)
    assert.deepEqual(src.sharesOf(ROLAND).map((r) => r.scope_value).sort(), ['artifact/roland', 'class-mod/roland'])
  })

  test('every place in the Library tree has a label and a parent, and the Sources view counts the rows a share covers', () => {
    assert.equal(src.scopeLabel({ kind: 'group', value: 'enemy/Bandits' }), 'Enemies → Bandits')
    assert.equal(src.scopeLabel({ kind: 'game', value: 'borderlands' }), 'Everything')
    assert.deepEqual(src.parentScope({ kind: 'group', value: 'enemy/Bandits' }), { kind: 'group', value: 'enemy' })
    assert.deepEqual(src.parentScope({ kind: 'group', value: 'location' }), { kind: 'game', value: 'borderlands' })
    const view = src.sharedView(lib.workingRows())
    assert.ok(view.find((v) => v.scope.value === 'class-mod/roland')!.covers >= 1)
  })
})
