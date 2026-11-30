import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('enemy-images')
const img = path.join(store, 'img')
const site = path.join(store, 'site')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.WORKSHOP_IMG_DIR = img
process.env.CLAPTRAPEDIA_SITE_DIR = site

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const images = await import('../images.ts')
const plan = await import('../sql/plan.ts')
const { publishImages } = await import('../migrate/site-images.ts')
const { closeDb } = await import('../store/db.ts')
import type { Draft } from '../../shared/draft.ts'

const { default: sharp } = await import('sharp')
const PNG = await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 200, g: 60, b: 20, alpha: 1 } } }).png().toBuffer()
const CARD = 'borderlands/enemies/bandits/bone-head.png'

const boneHead = (): Draft =>
  ({ kind: 'enemy', id: 'bone-head', slug: 'bone-head', name: 'Bone Head', dlc_id: null, enemy_kind: 'named', family_id: null, rank_id: null, summary: 'A bandit leader.', description: null, locations: [], missions: [], conflicts: [] }) as unknown as Draft

let catalogue: Record<string, Record<string, unknown>[]> = {}

before(() => {
  fs.mkdirSync(path.join(img, 'borderlands/enemies/bandits'), { recursive: true })
  fs.writeFileSync(path.join(img, CARD), PNG)
  installExtract(stageZip(EXTRACT_ZIP))
  images.refreshImages()
  plan.planDeps.rows = async (table, where) => (catalogue[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v))
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('enemy card images', () => {
  test('an enemy matches its file under enemies/<family>/, and has no path without a family', () => {
    assert.equal(images.expectedImage({ group: 'enemy', family: 'Bandits', name: 'Bone Head', itemType: null, characterId: null }), CARD)
    assert.equal(images.expectedImage({ group: 'enemy', family: 'CrabWorms', name: 'Crawmerax', itemType: null, characterId: null }), 'borderlands/enemies/crabworms/crawmerax.png')
    assert.equal(images.expectedImage({ group: 'enemy', family: null, name: 'Bone Head', itemType: null, characterId: null }), null, 'the family folder is never dropped')
    const row = lib.listRows({ q: 'bone head' }).find((r) => r.group === 'enemy')!
    assert.equal(row.image, CARD)
    assert.ok(!lib.listRows({ noImage: true }).some((r) => r.id === row.id), 'an enemy with its file is not in the without-an-image list')
    assert.ok(lib.listRows({ noImage: true }).some((r) => r.group === 'enemy'), 'enemies without a file are')
  })

  test('the enemy plan writes an enemy_images card row with the .webp path, only when there is a file', async () => {
    catalogue = {}
    const p = await plan.planDraft(boneHead(), { image: CARD, candidateName: 'Bone Head' })
    const op = p.ops.find((o) => o.table === 'enemy_images')!
    assert.deepEqual(op.values, { enemy_id: 'bone-head', game_id: 'borderlands', kind: 'card', path: 'borderlands/enemies/bandits/bone-head.webp' })
    assert.equal(op.kind, 'insert')
    const none = await plan.planDraft(boneHead(), { image: null, candidateName: 'Bone Head' })
    assert.ok(!none.ops.some((o) => o.table === 'enemy_images'))
    catalogue = { enemy_images: [{ enemy_id: 'bone-head', game_id: 'borderlands', kind: 'card', path: 'borderlands/enemies/bandits/bone-head.webp' }] }
    const again = await plan.planDraft(boneHead(), { image: CARD, candidateName: 'Bone Head' })
    assert.ok(!again.ops.some((o) => o.table === 'enemy_images'), 'a published card is not written again')
  })

  test('Export writes the enemy card to the site as WebP, in its family folder', async () => {
    catalogue = {}
    const p = await plan.planDraft(boneHead(), { image: CARD, candidateName: 'Bone Head' })
    const out = await publishImages(p.ops)
    assert.deepEqual(out, [{ path: 'borderlands/enemies/bandits/bone-head.webp', from: 'bone-head.png', action: 'converted' }])
    const bytes = fs.readFileSync(path.join(site, 'public/img/borderlands/enemies/bandits/bone-head.webp'))
    assert.equal(bytes.subarray(8, 12).toString(), 'WEBP')
    assert.deepEqual(await publishImages(p.ops), [{ path: 'borderlands/enemies/bandits/bone-head.webp', from: 'bone-head.png', action: 'unchanged' }])
    assert.ok(images.imageSourceOnDisk('borderlands/enemies/bandits/bone-head.webp')!.endsWith('bone-head.png'), 'the workshop shows the PNG behind the catalogue path')
  })
})
