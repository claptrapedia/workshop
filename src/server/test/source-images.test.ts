import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'
import { installStubAgents } from './stubs.ts'

const store = tempStore('images')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.WORKSHOP_IMG_DIR = path.join(store, 'img')
const stub = installStubAgents(store)

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, one } = await import('../store/db.ts')
const cap = await import('../sources/captures.ts')
const si = await import('../research/source-images.ts')
const images = await import('../images.ts')

// A 2x2 PNG, so no browser is needed to convert it.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwHwyBNAMDAE9NBf2ZL6XJAAAAAElFTkSuQmCC', 'base64')

const LOOTLEMON = 'https://www.lootlemon.com/loot-source/bone-head'
const HTML = `<main>
  <img src="https://img.lootlemon.com/dynamic/sources/bl1/images/bone-head.webp" alt="Bone Head" width="250" height="140" class="article_thumbnail-background">
  <img src="https://img.lootlemon.com/dynamic/sources/bl1/images/mothrakk.webp" alt="Mothrakk" width="250" height="140" class="article_thumbnail-background">
  <img src="https://img.lootlemon.com/dynamic/source-types/unique-enemy.svg" alt="Unique Enemy" width="24" height="24">
  <img src="https://img.lootlemon.com/shared/item-background.avif" alt="">
  <img src="https://img.lootlemon.com/dynamic/elements/fire.png" alt="Fire">
  <img src="https://images.getadmiral.com/x" alt="Logo">
</main>`

let boneHead = ''

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  boneHead = lib.listRows({ q: 'bone head' }).find((r) => r.group === 'enemy')!.id
  si.setImageDownload(async () => ({ bytes: PNG, mime: 'image/png' }))
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('source images', () => {
  test('the candidates are the content pictures: no icons, badges, backgrounds or other hosts', () => {
    const c = si.imageCandidates(HTML, LOOTLEMON)
    assert.deepEqual(c.map((x) => x.alt), ['Bone Head', 'Mothrakk'])
    const wiki = si.imageCandidates(
      `<aside class="portable-infobox"><img src="https://static.wikia.nocookie.net/borderlands/images/b/b6/Bone_Head.png/revision/latest/scale-to-width-down/268?cb=1" data-image-name="Bone Head.png"></aside>
       <img class="trfc161-logo" src="https://static.wikia.nocookie.net/8941553e" alt="fandom logo">
       <img src="data:image/gif;base64,R0lG" data-src="https://static.wikia.nocookie.net/borderlands/images/1/1b/Guide/revision/latest/scale-to-width-down/200?cb=2" data-video-name="Guide">`,
      'https://borderlands.fandom.com/wiki/Bone_Head',
    )
    assert.equal(wiki.length, 1)
    assert.equal(wiki[0]!.src, 'https://static.wikia.nocookie.net/borderlands/images/b/b6/Bone_Head.png/revision/latest?cb=1', 'the original file, not the thumbnail')
    assert.equal(wiki[0]!.where, 'infobox')
  })

  test('the folder is type/subtype: weapons/smg, enemies/<family>, locations', () => {
    assert.equal(si.folderFor({ group: 'weapon', subtype: 'smg', characterId: null, family: null }), 'weapons/smg')
    assert.equal(si.folderFor({ group: 'class-mod', subtype: null, characterId: 'roland', family: null }), 'class-mods/roland')
    assert.equal(si.folderFor({ group: 'enemy', subtype: null, characterId: null, family: 'bandit' }), 'enemies/bandit')
    assert.equal(si.folderFor({ group: 'location', subtype: null, characterId: null, family: null }), 'locations')
  })

  test('the agent keeps the pictures of the row; they are saved as slug.png, the rest are not asked about again', async () => {
    cap.saveCapture({ url: LOOTLEMON, text: 'Bone Head', html: HTML, method: 'fetch', signal: null })
    stub.reply('images.json', { keep: [{ n: 1, why: 'Bone Head himself' }] })
    const r = await si.pickImages(boneHead, LOOTLEMON)
    assert.deepEqual(r, { kept: 1, pending: 0, passed: 1, checked: 2 })
    const kept = si.sourceImages(boneHead)
    assert.equal(kept.length, 1)
    const row = lib.findRow(boneHead)!
    assert.equal(kept[0]!.file, `_workshop-sources/${si.folderFor(row)}/bone-head.png`)
    assert.ok(fs.existsSync(path.join(process.env.WORKSHOP_IMG_DIR!, kept[0]!.file!)))
    assert.equal(kept[0]!.why, 'Bone Head himself')
    assert.ok(!images.imageList().some((f) => f.startsWith('_workshop-sources')), 'never used as card art')
    assert.deepEqual(await si.pickImages(boneHead, LOOTLEMON), { kept: 0, pending: 0, passed: 0, checked: 0 }, 'already judged: no second agent call')
  })

  test('a picture that cannot be downloaded is kept as not saved, with the reason', async () => {
    const url = 'https://www.lootlemon.com/location/arid-badlands'
    cap.saveCapture({ url, text: 'x', html: '<img src="https://img.lootlemon.com/dynamic/sources/bl1/images/bone-head-2.webp" alt="Bone Head">', method: 'fetch', signal: null })
    si.setImageDownload(async () => {
      throw new Error('HTTP 403 text/html')
    })
    stub.reply('images.json', { keep: [{ n: 1, why: 'him again' }] })
    const r = await si.pickImages(boneHead, url)
    assert.equal(r.pending, 1)
    const pending = si.sourceImages(boneHead).find((i) => !i.url)!
    assert.match(pending.error!, /Not downloaded: HTTP 403/)
    // Look again tries it once more, with the page as the referer, and saves it without asking the agent.
    const referers: string[] = []
    si.setImageDownload(async (_src, referer) => {
      referers.push(referer)
      return { bytes: PNG, mime: 'image/png' }
    })
    const again = await si.pickImages(boneHead, url)
    assert.deepEqual(again, { kept: 1, pending: 0, passed: 0, checked: 0 })
    assert.deepEqual(referers, [url])
    assert.ok(si.sourceImages(boneHead).every((i) => i.url && !i.error))
  })

  test('delete removes the file from disk and remembers the picture', async () => {
    const img = si.sourceImages(boneHead).find((i) => i.url)!
    const file = path.join(process.env.WORKSHOP_IMG_DIR!, img.file!)
    si.deleteSourceImage(img.id)
    assert.ok(!fs.existsSync(file))
    assert.ok(!si.sourceImages(boneHead).some((i) => i.id === img.id))
    assert.equal(one<{ verdict: string }>('SELECT verdict FROM source_images WHERE id = ?', img.id)!.verdict, 'deleted')
    assert.equal((await si.pickImages(boneHead, LOOTLEMON)).checked, 0, 'a deleted picture is not fetched again')
  })

  test('a deleted picture can be restored: it is kept again and downloaded straight away', async () => {
    const before = si.deletedSourceImages(boneHead)
    assert.ok(before.length >= 1, 'the picture deleted above is listed')
    const out = await si.restoreSourceImage(before[0]!.id)
    assert.equal(out.saved, true)
    assert.ok(!si.deletedSourceImages(boneHead).some((d) => d.id === before[0]!.id))
    const back = si.sourceImages(boneHead).find((i) => i.id === before[0]!.id)!
    assert.ok(back.url && back.file, 'saved to disk again')
  })

  test('Reset empties the folder but keeps the README', () => {
    const root = si.sourceRoot()
    fs.mkdirSync(path.join(root, 'enemies'), { recursive: true })
    fs.writeFileSync(path.join(root, 'README.md'), '# readme')
    fs.writeFileSync(path.join(root, 'enemies', 'x.png'), PNG)
    si.clearSourceImageFiles()
    assert.deepEqual(fs.readdirSync(root), ['README.md'])
  })
})
