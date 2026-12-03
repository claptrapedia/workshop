import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('extract-rarity')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, getDb, metaSet } = await import('../store/db.ts')
const { ensureTopRarities, topRarityCount } = await import('../extract/rarity.ts')

const byPath = (path: string) => lib.detail(`identity:object:${path}`)

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('rarity from the game files', () => {
  test('a legendary title says so on its own record: Firehawk, Hellfire, the Mega Cannon', () => {
    assert.equal(byPath('gd_weap_repeater_pistol.title.titlem_maliwan1_firehawk')!.extractRarity, 'legendary')
    assert.equal(byPath('gd_weap_patrol_smg.title.titlem_maliwan1_hellfire')!.extractRarity, 'legendary')
    assert.equal(byPath('dlc3_gd_weap_uniqueparts.title_eridan.title_megacannon')!.extractRarity, 'legendary')
  })

  test('a title marked Common is legendary when a legendary part names it: Draco, Onslaught, Baha\'s Bigger Blaster, Sucker Punch', () => {
    assert.equal(byPath('gd_weap_support_machinegun.title.titlem_sands_draco')!.extractRarity, 'legendary')
    assert.equal(byPath('gd_weap_grenade_launcher.title.titlem_dahl1_onslaught')!.extractRarity, 'legendary')
    assert.equal(byPath('gd_weap_combat_shotgun.title.titleu_bsg_bahablaster')!.extractRarity, 'legendary')
    assert.equal(byPath('gd_weap_machine_pistol.title.titleu_bsg_suckerpunch')!.extractRarity, 'legendary')
  })

  test('a weapon type\'s default name stays plain even when a legendary part also names it: Cannon', () => {
    assert.equal(byPath('gd_weap_alien_rifle.title.title_cannon')!.extractRarity, null)
  })

  test('the titles named by the Pearlescent part collections are pearlescent, even where the names differ (Revenge parts, Stalker title)', () => {
    for (const t of ['tediore_avenger', 'dahl_jackal', 'vladof_stalker', 'hyperion_nemesis', 'atlas_aries', 'torgue_undertaker', 'maliwan_tsunami', 'jakobs_bessie', 'sands_serpens']) {
      assert.equal(byPath(`dlc3_gd_weap_uniqueparts.title.titlep_${t}`)!.extractRarity, 'pearlescent', t)
    }
  })

  test('plain titles that the pearlescent collections reach through shared parts are not pearlescent', () => {
    const pearls = lib.workingRows().filter((r) => lib.detail(r.id)!.extractRarity === 'pearlescent').map((r) => r.name).sort()
    assert.deepEqual(pearls, ['Aries', 'Avenger', 'Bessie', 'Jackal', 'Nemesis', 'Serpens', 'Stalker', 'Tsunami', 'Undertaker'])
  })

  test('lower rarities get nothing: the blue uniques and the plain titles', () => {
    assert.equal(byPath('dlc3_gd_weap_uniqueparts.title.titleu_repeater_chiquitoamigo')!.extractRarity, null)
    assert.equal(byPath('dlc3_gd_weap_uniqueparts.title.titleu_repeater_athenaswisdom')!.extractRarity, null)
    assert.equal(byPath('dlc3_gd_weap_uniqueparts.title_eridan.dlc3_eridan_rifle')!.extractRarity, null)
  })

  test('a store indexed before the scan existed, or by older rules, is filled once at startup', () => {
    const n = topRarityCount()
    assert.ok(n > 60, `${n} paths`)
    metaSet('extract_rarities', '0')
    ensureTopRarities()
    assert.equal(topRarityCount(), n)
    // A store scanned by the first rules (before legendary parts counted) is scanned again.
    getDb().exec("DELETE FROM extract_rarities WHERE path_key = 'gd_weap_support_machinegun.title.titlem_sands_draco'")
    metaSet('extract_rarities', '1')
    ensureTopRarities()
    assert.equal(topRarityCount(), n)
    assert.equal(byPath('gd_weap_support_machinegun.title.titlem_sands_draco')!.extractRarity, 'legendary')
  })
})
