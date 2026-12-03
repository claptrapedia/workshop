import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('extract-rarity')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, metaSet } = await import('../store/db.ts')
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

  test('a store indexed before the scan existed is filled once at startup', () => {
    const n = topRarityCount()
    assert.ok(n > 60, `${n} paths`)
    metaSet('extract_rarities', '0')
    ensureTopRarities()
    assert.equal(topRarityCount(), n)
  })
})
