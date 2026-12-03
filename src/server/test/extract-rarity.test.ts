import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('extract-rarity')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, getDb, metaSet } = await import('../store/db.ts')
const { ensureTopRarities, topRarityCount, gameRarityOf } = await import('../extract/rarity.ts')
const { BANDS } = await import('../extract/rarity-range.ts')
const { chunkFiles, readChunk, str } = await import('../extract/read.ts')
const { paths } = await import('../config.ts')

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
    // The nine pearlescent guns and the three pearlescent shields, nothing else.
    assert.deepEqual(pearls, ['Aries', 'Avenger', 'Bessie', 'Ironclad', 'Jackal', 'Nemesis', 'Omega', 'Rose', 'Serpens', 'Stalker', 'Tsunami', 'Undertaker'])
  })

  test('lower rarities get nothing: the blue uniques and the plain titles', () => {
    assert.equal(byPath('dlc3_gd_weap_uniqueparts.title.titleu_repeater_chiquitoamigo')!.extractRarity, null)
    assert.equal(byPath('dlc3_gd_weap_uniqueparts.title.titleu_repeater_athenaswisdom')!.extractRarity, null)
    assert.equal(byPath('dlc3_gd_weap_uniqueparts.title_eridan.dlc3_eridan_rifle')!.extractRarity, null)
  })

  test('the Rose, Ironclad and Omega are pearlescent: their parts always add up past 100', () => {
    for (const p of ['dlc3_gd_item_uniqueparts.title.title_p_anshin_rose', 'dlc3_gd_item_uniqueparts.title.title_p_pangolin_ironclad', 'dlc3_gd_item_uniqueparts.title.title_u_atlas_omega']) {
      assert.equal(byPath(p)!.extractRarity, 'pearlescent', p)
    }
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

describe('rarity range from the game files', () => {
  const range = (p: string) => gameRarityOf(p)
  test('the colour bands are the game\'s own RarityLevelColors', () => {
    const root = paths().extract
    let found: number[][] = []
    for (const f of chunkFiles(root)) for (const r of readChunk(root, f)) {
      if (str(r.path) !== 'gd_globals.General.Globals') continue
      found = ((r.properties as any).RarityLevelColors.items as any[]).map((i) => [i.fields.MinLevel, i.fields.MaxLevel])
    }
    // white is two entries (-1..1, 2..4), legendary three oranges (50..60, 61..65, 66..100)
    assert.deepEqual(found.slice(0, 9), [[-1, 1], [2, 4], [5, 10], [11, 15], [16, 49], [50, 60], [61, 65], [66, 100], [101, 169]])
    assert.deepEqual(BANDS.map(([a, b]) => [a, b]), [[-1, 4], [5, 10], [11, 15], [16, 49], [50, 100], [101, 169]])
  })

  test('a generic name spans what its parts allow: the Rifle and the Repeater go from Common to Epic, never Legendary', () => {
    assert.deepEqual(range('gd_weap_combat_rifle.title.title__rifle')!.rarities, ['common', 'uncommon', 'rare', 'epic'])
    assert.equal(range('gd_weap_combat_rifle.title.title__rifle')!.byStats, true)
    assert.deepEqual(range('gd_weap_repeater_pistol.title.title__repeater')!.rarities, ['common', 'uncommon', 'rare', 'epic'])
  })

  test('a unique with fixed parts is exact: Krom\'s Sidearm is Epic, the Patton Rare, the Madjack Rare or Epic', () => {
    assert.deepEqual(range('gd_weap_repeater_pistol.title.titleu_krom_kromssidearm')!.rarities, ['epic'])
    assert.deepEqual(range('gd_weap_revolver_pistol.title.titleu_retail_patton')!.rarities, ['rare'])
    assert.deepEqual(range('gd_weap_revolver_pistol.title.titleu_oneeyedjack_madjack')!.rarities, ['rare', 'epic'])
    assert.equal(range('gd_weap_revolver_pistol.title.titleu_oneeyedjack_madjack')!.byStats, false)
  })

  test('legendaries and pearlescents land in their own bands; a higher-priority name is not stolen (the Invader stays Legendary)', () => {
    assert.deepEqual(range('gd_weap_repeater_pistol.title.titlem_maliwan1_firehawk')!.rarities, ['legendary'])
    assert.deepEqual(range('gd_weap_repeater_pistol.title.titlem_hyperion1_invader')!.rarities, ['legendary'])
    assert.deepEqual(range('dlc3_gd_weap_uniqueparts.title.titlep_maliwan_tsunami')!.rarities, ['pearlescent'])
    assert.deepEqual(range('dlc3_gd_item_uniqueparts.title.title_p_anshin_rose')!.rarities, ['pearlescent'])
  })

  test('Eridian guns start at Rare and grenade mods at 6; class mods are not covered', () => {
    assert.deepEqual(range('gd_weap_alien_rifle.title.title_blaster')!.rarities, ['uncommon'])
    assert.ok(range('gd_tunercuffs.title.title_mod'))
    assert.equal(range('gd_commanddecks.prefix.prefix_brick_berserker'), null)
  })
})

describe('the rarity check after a draft', async () => {
  const { gameRarityFix } = await import('../research/game-rarity.ts')
  const RIFLE = 'gd_weap_combat_rifle.title.title__rifle'
  const WIKI = 'https://borderlands.fandom.com/wiki/Rifle_(Borderlands)'
  const LOOTLEMON = 'https://www.lootlemon.com/weapon/rifle-bl1'
  const weapon = (rarities: string[]) => ({ item_type_id: 'weapon', rarities })

  test('a Common-only weapon with no LootLemon page takes the range its parts allow, with a note', () => {
    const fix = gameRarityFix(RIFLE, weapon(['common']), [WIKI])!
    assert.deepEqual(fix.rarities, ['common', 'uncommon', 'rare', 'epic'])
    assert.match(fix.note, /The pages list Common, and there is no LootLemon page/)
    assert.match(fix.note, /rarity level of 0 to 35, which is Common to Epic/)
    assert.match(fix.note, /depends on the final stats/)
  })

  test('green or blue from the pages is checked too, and no rarity at all is filled in', () => {
    assert.deepEqual(gameRarityFix(RIFLE, weapon(['uncommon', 'rare']), [WIKI])!.rarities, ['common', 'uncommon', 'rare', 'epic'])
    assert.match(gameRarityFix(RIFLE, weapon([]), [])!.note, /The pages list no rarity/)
  })

  test('the game files can narrow it too: the Patton is Rare only', () => {
    assert.deepEqual(gameRarityFix('gd_weap_revolver_pistol.title.titleu_retail_patton', weapon(['common', 'rare']), [WIKI])!.rarities, ['rare'])
  })

  test('the draft stands: LootLemon has the item, the pages already say Epic or better, or the game agrees', () => {
    assert.equal(gameRarityFix(RIFLE, weapon(['common']), [WIKI, LOOTLEMON]), null)
    assert.equal(gameRarityFix(RIFLE, weapon(['epic']), [WIKI]), null)
    assert.equal(gameRarityFix(RIFLE, weapon(['common', 'legendary']), [WIKI]), null)
    assert.equal(gameRarityFix(RIFLE, weapon(['epic', 'common', 'rare', 'uncommon']), [WIKI]), null)
    assert.equal(gameRarityFix('gd_weap_revolver_pistol.title.titleu_retail_patton', weapon(['rare']), [WIKI]), null)
  })

  test('class mods and artifacts are left alone, and so is a name with no range', () => {
    assert.equal(gameRarityFix('gd_commanddecks.prefix.prefix_brick_berserker', { item_type_id: 'class-mod', rarities: ['common'] }, []), null)
    assert.equal(gameRarityFix('no.such.title', weapon(['common']), []), null)
  })
})
