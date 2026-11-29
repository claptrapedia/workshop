import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('library')

const { paths } = await import('../config.ts')
const { installExtract, stageZip, storeReady, ExtractRejected } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, getDb, run } = await import('../store/db.ts')
const snap = await import('../store/snapshot.ts')
const work = await import('../work.ts')
const { refreshImages } = await import('../images.ts')
const { classify, classModCharacter, weaponSubtype } = await import('../extract/classify.ts')
const { getAgent, setAgent } = await import('../agents/choice.ts')

function upload(zip = EXTRACT_ZIP) {
  return installExtract(stageZip(zip))
}

function byPath(suffix: string) {
  const row = lib.loadRows().find((r) => r.pathKey.endsWith(suffix.toLowerCase()))
  assert.ok(row, `no row ending ${suffix}`)
  return row
}

function working() {
  return lib.workingRows()
}

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('the bucket rule', () => {
  test('weapon titles take the subtype from the package or the filename', () => {
    assert.equal(weaponSubtype('gd_weap_patrol_smg.title.titlem_maliwan1_hellfire'), 'smg')
    assert.equal(weaponSubtype('gd_weap_grenade_launcher.title.titlem_sands1_rainmaker'), 'rocket-launcher')
    assert.equal(weaponSubtype('gd_weap_machine_pistol.title.titlem_x'), 'repeater-pistol')
    assert.equal(weaponSubtype('gd_customweapons.title.titleu_smg_typhoon'), 'smg')
    assert.equal(weaponSubtype('dlc3_gd_weap_unique.title_eridan.title_x'), 'eridian-weapon')
    assert.equal(weaponSubtype('dlc3_gd_weap_unique.title.titlep_aries'), null)
    assert.equal(weaponSubtype('gd_weap_patrol_smg.title.deletedelete'), null)
  })

  test('shared element words stay equipment names and command-deck prefixes are class mods', () => {
    assert.equal(classify({ className: 'WeaponNamePartDefinition', pathKey: 'gd_weap_names_shared.title.title_fire', category: 'equipment_name', name: 'Fire' }).group, 'equipment_name')
    const catalyst = classify({ className: 'ItemNamePartDefinition', pathKey: 'gd_commanddecks.prefix.prefix_lilith_catalyst', category: 'equipment_name', name: 'Catalyst' })
    assert.deepEqual([catalyst.group, catalyst.characterId, catalyst.subtype], ['class-mod', 'lilith', null])
    assert.equal(classModCharacter('Prefix_Loyalty_Torgue_Badass'), 'brick')
    assert.equal(classModCharacter('Prefix_Loyalty_Atlas_Champion'), 'roland')
    assert.equal(classModCharacter('Prefix_Command_Roland_Marine'), 'roland')
    assert.equal(classModCharacter('Prefix_Loyalty_Gearbox'), null)
    const title = classify({ className: 'ItemNamePartDefinition', pathKey: 'gd_commanddecks.title.title_comdeck', category: 'equipment_name', name: 'Class Mod' })
    assert.equal(title.group, 'equipment_name')
    const mirv = classify({ className: 'ItemNamePartDefinition', pathKey: 'gd_tunercuffs.title.title_mirv', category: 'equipment_name', name: 'MIRV' })
    assert.deepEqual([mirv.group, mirv.subtype], ['grenade-mod', 'mirv'])
    const mod = classify({ className: 'ItemNamePartDefinition', pathKey: 'gd_tunercuffs.title.title_mod', category: 'equipment_name', name: 'MOD' })
    assert.deepEqual([mod.group, mod.subtype], ['grenade-mod', null])
  })
})

describe('the extract library', () => {
  before(() => {
    assert.ok(fs.existsSync(EXTRACT_ZIP), `The test needs the capture zip at ${EXTRACT_ZIP}`)
  })

  test('an empty store is not ready, so the only screen is the splash', () => {
    assert.equal(storeReady(), false)
  })

  test('a zip whose manifest is not this capture is refused with the reason', () => {
    const entries = unzipSync(new Uint8Array(fs.readFileSync(EXTRACT_ZIP)))
    const key = Object.keys(entries).find((k) => k.endsWith('manifest.json'))!
    const manifest = JSON.parse(new TextDecoder().decode(entries[key]))
    manifest.status = 'incomplete'
    const bad = path.join(store, 'bad.zip')
    fs.writeFileSync(bad, zipSync({ [key]: strToU8(JSON.stringify(manifest)) }))
    assert.throws(() => stageZip(bad), (e: Error) => e instanceof ExtractRejected && /status was incomplete/.test(e.message))
    const notZip = path.join(store, 'not.zip')
    fs.writeFileSync(notZip, 'hello')
    assert.throws(() => stageZip(notZip), /not a zip/)
    assert.equal(storeReady(), false)
  })

  test('the upload builds 5,964 candidates and the automatic passes leave 1,037', () => {
    const summary = upload()
    assert.equal(summary.candidates, 5964)
    assert.equal(summary.working, 1037)
    assert.equal(summary.counts.noObject, 92)
    assert.equal(summary.counts.dlcCopy, 44)
    assert.equal(summary.counts.artifactLevel, 80)
    assert.equal(storeReady(), true)
    assert.ok(fs.existsSync(path.join(paths().extract, 'manifest.json')), 'the unzipped extract is in the store')
    const c = lib.counts()
    assert.deepEqual(
      { weapon: c.byGroup.weapon, shield: c.byGroup.shield, grenade: c.byGroup['grenade-mod'], classMod: c.byGroup['class-mod'], artifact: c.byGroup.artifact, enemy: c.byGroup.enemy, character: c.byGroup.character, location: c.byGroup.location, mission: c.byGroup.mission, map: c.byGroup.map, skill: c.byGroup.skill, manufacturer: c.byGroup.manufacturer },
      { weapon: 164, shield: 42, grenade: 11, classMod: 46, artifact: 16, enemy: 254, character: 4, location: 77, mission: 226, map: 69, skill: 114, manufacturer: 14 },
    )
    assert.equal(working().filter((r) => r.group === 'enemy' && r.family === 'Bandits').length, 27)
  })

  test('Hellfire is one SMG candidate with its raw records behind it', () => {
    const hellfire = byPath('gd_weap_patrol_smg.title.titlem_maliwan1_hellfire')
    assert.equal(hellfire.id, 'identity:object:gd_weap_patrol_smg.title.titlem_maliwan1_hellfire')
    assert.equal(hellfire.name, 'HellFire')
    assert.equal(hellfire.subtype, 'smg')
    assert.equal(hellfire.removed, false)
    const raw = lib.rawRecords(hellfire.id)
    assert.ok(raw.some((r) => r.role === 'object' && (r.body as { class: string }).class === 'WillowGame.WeaponNamePartDefinition'))
    assert.equal(raw.filter((r) => r.role === 'identity').length, 2)
  })

  test('the duplicate pass keeps one Bone Head and removes the nameless and Underdome copies', () => {
    const kept = byPath('gd_balance_enemies_humans.bandits.named.pawn_balance_bonehead')
    assert.equal(kept.removed, false)
    assert.equal(kept.named, true)
    assert.equal(byPath('pawn_balance_boss_captain1').removed, true)
    assert.equal(byPath('dlc2_pawn_balance_bonehead').removed, true)
  })

  test('two guns that share a name stay, and a file whose title belongs to another gun is renamed', () => {
    assert.equal(byPath('titlem_sands1_crux').name, 'Crux')
    assert.equal(byPath('titlem_sands1_crux').removed, false)
    const plague = byPath('titlem_maliwan1_plague')
    assert.equal(plague.name, 'The Plague')
    assert.equal(plague.extractName, 'Crux')
    assert.equal(plague.removed, false)
  })

  test('the six level paths of one elemental artifact fold onto the level 1 row', () => {
    const shock = byPath('gd_elementalupgrade.lilith.shock_level_1')
    assert.equal(shock.name, 'Shock')
    assert.equal(shock.characterId, 'lilith')
    assert.equal(shock.image, 'borderlands/artifacts/lilith-shock.png')
    const level3 = byPath('gd_elementalupgrade.lilith.shock_level_3')
    assert.equal(level3.removed, true)
    assert.match(level3.removedReason ?? '', /Level 3/)
    assert.ok(lib.rawRecords(shock.id).some((r) => r.role === 'folded'))
  })

  test('the list groups by type and subtype, and by character for class mods and artifacts', () => {
    const tree = lib.groupTree()
    const weapons = tree.find((g) => g.key === 'weapon')!
    assert.equal(weapons.children.find((c) => c.key === 'weapon/smg')?.total, 14)
    const classMods = tree.find((g) => g.key === 'class-mod')!
    assert.ok(classMods.children.some((c) => c.key === 'class-mod/lilith'))
    assert.equal(tree.find((g) => g.key === 'artifact')!.children.find((c) => c.key === 'artifact/brick')?.total, 4)
    assert.equal(lib.listRows({ group: 'weapon/smg', q: 'hellfire' }).length, 1)
  })

  test('search matches the display name and the extract name, and the status filter narrows', () => {
    assert.ok(lib.listRows({ q: 'plague' }).some((r) => r.name === 'The Plague'))
    assert.ok(lib.listRows({ q: 'crux' }).some((r) => r.name === 'The Plague'), 'the extract name still matches')
    assert.equal(lib.listRows({ status: 'exported' }).length, 0)
    assert.equal(lib.listRows({ status: 'not_started' }).length, 1037)
    run(`INSERT INTO attention (candidate_id, step, message, detail, at) VALUES (?, 'capture', 'failed', 'full text', '2026-11-29')`, byPath('titlem_maliwan1_hellfire').id)
    assert.equal(lib.listRows({ status: 'needs_attention' }).length, 1)
    run('DELETE FROM attention')
  })

  test('a remaining duplicate chip names the other row and its group', () => {
    const withChip = working().filter((r) => r.duplicates.length > 0)
    assert.ok(withChip.length > 0)
    for (const row of withChip) for (const dup of row.duplicates) assert.ok(dup.groupLabel.length > 0)
  })

  test('a rename changes the display name and slug, keeps the id, and survives another upload', () => {
    const before = byPath('titlem_maliwan1_hellfire')
    const after = lib.renameCandidate(before.id, 'Hellfire')
    assert.equal(after.id, before.id)
    assert.equal(after.name, 'Hellfire')
    assert.equal(after.slug, 'hellfire')
    assert.equal(after.extractName, 'HellFire')
    assert.throws(() => lib.renameCandidate(before.id, '   '), /blank/)
  })

  test('delete, restore, a type correction and an image choice survive another upload of the same zip', () => {
    const crux = byPath('titlem_sands1_crux')
    lib.deleteCandidate(crux.id)
    assert.equal(byPath('titlem_sands1_crux').removed, true)
    const dome = byPath('dlc2_pawn_balance_bonehead')
    lib.restoreCandidate(dome.id)
    const aries = byPath('titlep_atlas_aries')
    lib.correctType(aries.id, { itemType: 'weapon', subtype: 'combat-rifle', characterId: null })
    const healing = lib.listRows({ q: 'healing shield' })[0]
    if (healing) lib.chooseImage(healing.id, 'borderlands/shields/healing-shield.png')

    upload()
    assert.equal(lib.counts().working, 1037 - 1 + 1, 'one deleted by hand, one automatic removal restored')
    assert.equal(byPath('titlem_sands1_crux').removed, true)
    assert.equal(byPath('dlc2_pawn_balance_bonehead').removed, false, 'a restored automatic removal stays restored')
    assert.equal(byPath('titlep_atlas_aries').subtype, 'combat-rifle')
    assert.equal(byPath('titlem_maliwan1_hellfire').name, 'Hellfire', 'a later upload does not put the extract name back')
    if (healing) assert.equal(lib.findRow(healing.id)!.image, 'borderlands/shields/healing-shield.png')

    lib.restoreCandidate(crux.id)
    assert.equal(byPath('titlem_sands1_crux').removed, false)
  })

  test('a class mod or an artifact can be pointed at a character; a weapon cannot', () => {
    const catalyst = byPath('prefix_lilith_catalyst')
    assert.equal(lib.correctType(catalyst.id, { itemType: 'class-mod', subtype: null, characterId: 'brick' }).characterId, 'brick')
    lib.clearTypeCorrection(catalyst.id)
    assert.equal(byPath('prefix_lilith_catalyst').characterId, 'lilith')
    const hellfire = byPath('titlem_maliwan1_hellfire')
    assert.equal(lib.correctType(hellfire.id, { itemType: 'weapon', subtype: 'smg', characterId: 'lilith' }).characterId, null)
    assert.throws(() => lib.correctType(hellfire.id, { itemType: 'weapon', subtype: 'mirv', characterId: null }), /subtype/)
    lib.clearTypeCorrection(hellfire.id)
  })

  test('the card image matches the bucket and slug, and Refresh images reloads the folder', () => {
    const hellfire = byPath('titlem_maliwan1_hellfire')
    assert.equal(hellfire.image, 'borderlands/weapons/hellfire.png')
    const before = refreshImages().count
    assert.ok(before > 200)
    assert.ok(lib.listRows({ noImage: true }).length > 0, 'the list of candidates with no file is available')
  })
})

describe('the work bar and the activity log', () => {
  test('a job sets the label, and the bar is idle again when it ends', async () => {
    let seen = ''
    await work.task('Renaming Hellfire', async () => {
      seen = work.barState().label
    })
    assert.equal(seen, 'Renaming Hellfire')
    assert.equal(work.barState().mode, 'idle')
  })

  test('every event is appended to activity.jsonl with the spec fields', () => {
    work.log({ level: 'error', action: 'capture', candidate_id: 'x', message: 'Hellfire · capture failed', detail: 'the whole output' })
    const lines = fs.readFileSync(paths().activity, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    const last = lines[lines.length - 1]
    assert.deepEqual(Object.keys(last).sort(), ['action', 'candidate_id', 'detail', 'level', 'message', 'time'])
    assert.equal(last.level, 'error')
  })
})

describe('snapshots, clear and reset', () => {
  test('the agent defaults to Claude Code and the choice is remembered', () => {
    assert.equal(getAgent(), 'claude')
    setAgent('codex')
    assert.equal(getAgent(), 'codex')
    assert.throws(() => setAgent('gpt'), /Claude Code or Codex/)
  })

  test('a snapshot that fails its check leaves the store and the previous copy alone', () => {
    const junk = path.join(store, 'junk.zip')
    fs.writeFileSync(junk, zipSync({ 'readme.txt': strToU8('no') }))
    const before = lib.counts().working
    assert.throws(() => snap.stageSnapshot(junk), /not a snapshot/)
    const partial = path.join(store, 'partial.zip')
    fs.writeFileSync(partial, zipSync({ [snap.MARKER]: strToU8(JSON.stringify({ kind: snap.SNAPSHOT_KIND, version: 1 })) }))
    assert.throws(() => snap.stageSnapshot(partial), /missing a required part/)
    assert.equal(lib.counts().working, before)
    assert.equal(fs.existsSync(paths().previous), false)
  })

  test('a valid snapshot replaces the store on confirm and keeps the store it replaced', async () => {
    const zip = snap.exportSnapshot()
    const file = path.join(store, zip.fileName)
    fs.writeFileSync(file, zip.bytes)
    const hellfire = byPath('titlem_maliwan1_hellfire')
    lib.renameCandidate(hellfire.id, 'Changed After Snapshot')
    const staged = snap.stageSnapshot(file)
    assert.equal(byPath('titlem_maliwan1_hellfire').name, 'Changed After Snapshot', 'staging changes nothing')
    await snap.confirmSnapshot(staged.token)
    assert.equal(byPath('titlem_maliwan1_hellfire').name, 'Hellfire')
    assert.ok(fs.existsSync(path.join(paths().previous, 'workshop.sqlite')), 'the replaced store is kept')
    assert.ok(fs.existsSync(paths().activity), 'the snapshot carries activity.jsonl')
  })

  test('Clear generated work deletes drafts and the queue and keeps corrections and the log', async () => {
    const hellfire = byPath('titlem_maliwan1_hellfire')
    run(`INSERT INTO drafts (candidate_id, data, status) VALUES (?, '{}', 'draft')`, hellfire.id)
    run(`INSERT INTO queue (candidate_id, revision, added_at) VALUES (?, 1, 'now')`, hellfire.id)
    const logBefore = fs.readFileSync(paths().activity, 'utf8')
    await snap.clearGeneratedWork()
    assert.equal(getDb().prepare('SELECT COUNT(*) AS n FROM drafts').get()!.n, 0)
    assert.equal(getDb().prepare('SELECT COUNT(*) AS n FROM queue').get()!.n, 0)
    assert.equal(byPath('titlem_maliwan1_hellfire').name, 'Hellfire')
    assert.equal(fs.readFileSync(paths().activity, 'utf8'), logBefore)
    assert.equal(storeReady(), true)
  })

  test('Reset app needs CONFIRM, then deletes only the workshop store', async () => {
    assert.equal(snap.acceptsReset('confirm'), false)
    assert.equal(snap.acceptsReset(''), false)
    assert.equal(snap.acceptsReset('CONFIRM'), true)
    const card = path.join(paths().img, 'borderlands/weapons/hellfire.png')
    await snap.resetStore()
    assert.equal(fs.existsSync(paths().store), false)
    assert.equal(fs.existsSync(paths().previous), false)
    assert.equal(storeReady(), false)
    assert.equal(fs.existsSync(card), true, 'the card images stay')
    assert.equal(getAgent(), 'claude', 'the remembered agent is gone')
  })
})
