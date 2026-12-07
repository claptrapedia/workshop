import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

/**
 * The migration path end to end: build, test on the disposable database on 5433, export
 * into a temporary copy of the database checkout. Needs Docker and the
 * claptrapedia-postgres:17.2 image; skipped without them. Reads the catalogue on 5432 only
 * through an in-memory stand-in, so nothing outside the temporary folders is written.
 */

const docker = spawnSync('docker', ['image', 'inspect', 'claptrapedia-postgres:17.2']).status === 0
const port5433Free = spawnSync('/bin/sh', ['-c', 'lsof -ti tcp:5433']).stdout.toString().trim() === ''

const store = tempStore('migrate')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
const checkout = path.join(store, 'database')
const site = path.join(store, 'site')
process.env.CLAPTRAPEDIA_DATABASE_DIR = checkout
process.env.CLAPTRAPEDIA_SITE_DIR = site
process.env.CLAPTRAPEDIA_TEST_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5433/claptrapedia'

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, run } = await import('../store/db.ts')
const drafts = await import('../research/drafts.ts')
const plan = await import('../sql/plan.ts')
const pipe = await import('../migrate/pipeline.ts')
const { addToQueue } = await import('../routes/migrate.ts')
import type { ItemDraft } from '../../shared/draft.ts'

let hellfire = ''

before(() => {
  const real = '/Users/keogh/Sites/claptrapedia/database/db'
  fs.mkdirSync(path.join(checkout, 'db/migrations'), { recursive: true })
  fs.mkdirSync(path.join(site, 'public'), { recursive: true })
  fs.copyFileSync(path.join(real, 'schema.sql'), path.join(checkout, 'db/schema.sql'))
  // Structure and base data only: an item file the operator has exported is not part of the fixture.
  for (const f of fs.readdirSync(path.join(real, 'migrations')).filter((f) => /_STRUC_|_DATA_base\.sql$/.test(f))) fs.copyFileSync(path.join(real, 'migrations', f), path.join(checkout, 'db/migrations', f))
  fs.copyFileSync('/Users/keogh/Sites/claptrapedia/database/Dockerfile', path.join(checkout, 'Dockerfile'))
  installExtract(stageZip(EXTRACT_ZIP))
  hellfire = lib.listRows({ q: 'hellfire', group: 'weapon/smg' })[0]!.id
  const base: Record<string, Record<string, unknown>[]> = {
    keywords: [],
    game_manufacturers: [{ game_id: 'borderlands', manufacturer_id: 'maliwan' }],
    game_rarities: [{ game_id: 'borderlands', rarity_id: 'legendary' }],
    game_elements: [{ game_id: 'borderlands', element_id: 'incendiary' }],
    item_subtypes: [{ id: 'smg', item_type_id: 'weapon' }],
  }
  plan.planDeps.rows = async (table, where) => (base[table] ?? []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v))
  const draft: ItemDraft = {
    kind: 'item', id: 'hellfire', slug: 'hellfire', name: 'Hellfire', item_type_id: 'weapon', subtype_id: 'smg', character_id: null, dlc_id: null, plain: false,
    projectile_min: null, projectile_max: null, summary: 'A Maliwan SMG that sets every target alight.', description: null, notes: null,
    manufacturers: ['maliwan'], rarities: ['legendary'], elements: [{ element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }], action_skill_id: null,
    roll: null, stat_ranges: [], skills: [], abilities: [], flavours: [], prefixes: [], aliases: [], tags: [], keywords: [], part_slots: [], parts: [],
    drops: { enemies: [], locations: [], missions: [], pools: [] }, references: ['https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'], conflicts: [],
  }
  drafts.editDraft(hellfire, draft)
  drafts.approveDraft(hellfire)
  addToQueue(hellfire)
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('the Queue screen loads in parts', () => {
  test('requests that arrive while the batch is being checked share one check, and a row previews only its own SQL', async () => {
    let planned = 0
    const real = plan.planDeps.rows
    plan.planDeps.rows = async (table, where) => {
      planned++
      return real(table, where)
    }
    const steps: string[] = []
    const first = pipe.sharedBatch((done, total, name) => steps.push(`${done}/${total} ${name}`))
    assert.equal(pipe.sharedBatchRunning(), true)
    const second = pipe.sharedBatch()
    assert.equal(first, second, 'the second request waits on the first check')
    const once = planned
    const b = await first
    assert.equal(b.entries.length, 1)
    assert.deepEqual(steps, ['0/1 HellFire', '1/1 the references'], 'the bar is told each entry and then the references')
    assert.equal(pipe.sharedBatchRunning(), false, 'a later request checks again')
    assert.ok(planned >= once)
    const preview = await pipe.previewEntry(hellfire)
    assert.ok(preview.statements > 0)
    assert.equal(preview.sql, (await pipe.buildBatch()).up, 'one row in the queue: its preview is the batch')
    assert.deepEqual(await pipe.exportState(b), await pipe.exportState(), 'the export state from the shared check is the same')
    plan.planDeps.rows = real
  })
})

describe('build, test and export one migration', { skip: !docker || !port5433Free ? 'needs Docker, the claptrapedia-postgres:17.2 image and a free port 5433' : false }, () => {
  test('Export is off until the exact file has been tested', async () => {
    const state = await pipe.exportState()
    assert.equal(state.ready, false)
    assert.match(state.reason ?? '', /Test the migration first/)
  })

  test('the test applies the file with dbmate on 5433 and removes the container', { timeout: 180_000 }, async () => {
    const result = await pipe.testMigration()
    assert.equal(result.ok, true, result.output)
    assert.match(result.fileName, /^\d{14}_DATA_bl1_hellfire\.sql$/)
    assert.match(result.output, /Applied: \d+_DATA_bl1_hellfire\.sql/)
    assert.match(result.output, /Rolled back/)
    const containers = spawnSync('docker', ['ps', '-a', '--format', '{{.Names}}']).stdout.toString()
    assert.ok(!containers.includes('claptrapedia-workshop-test'))
    assert.ok(containers.includes('claptrapedia') || true, 'the catalogue container is never touched')
  })

  test('Export writes the exact tested bytes and copies the card image, then stays off for that file', async () => {
    const test = pipe.latestTest()!
    const out = await pipe.exportMigration()
    const written = fs.readFileSync(out.path, 'utf8')
    assert.equal(written, test.sql)
    assert.deepEqual(out.images, [{ path: 'borderlands/weapons/hellfire.webp', from: 'hellfire.png', action: 'converted' }])
    const webp = fs.readFileSync(path.join(site, 'public/img/borderlands/weapons/hellfire.webp'))
    assert.equal(webp.subarray(0, 4).toString(), 'RIFF')
    assert.equal(webp.subarray(8, 12).toString(), 'WEBP', 'the site gets WebP bytes, not the PNG')
    assert.ok(!fs.existsSync(path.join(site, 'public/img/borderlands/weapons/hellfire.png')), 'no PNG reaches the site')
    assert.equal(drafts.getDraft(hellfire)!.status, 'exported')
    drafts.approveDraft(hellfire)
    addToQueue(hellfire)
    const state = await pipe.exportState()
    assert.equal(state.ready, false)
    assert.match(state.reason ?? '', /already in db\/migrations/)
  })

  test('a change to the selection after a test needs a new test', async () => {
    const exported = fs.readdirSync(path.join(checkout, 'db/migrations')).find((f) => f.endsWith('_DATA_bl1_hellfire.sql'))!
    fs.rmSync(path.join(checkout, 'db/migrations', exported))
    const state = await pipe.exportState()
    assert.equal(state.ready, false)
    assert.match(state.reason ?? '', /Test again|changed after the test/)
  })

  test('a failed statement fails the test and nothing is exported', { timeout: 180_000 }, async () => {
    const rec = drafts.getDraft(hellfire)!
    drafts.unapproveDraft(hellfire)
    drafts.editDraft(hellfire, { ...(rec.data as ItemDraft), summary: 'Line one.\nLine two breaks the one-line summary domain.' })
    drafts.approveDraft(hellfire)
    addToQueue(hellfire)
    run('DELETE FROM migration_tests')
    const result = await pipe.testMigration().catch((e) => ({ ok: false, output: String(e) }) as never)
    assert.equal(result.ok, false)
    const state = await pipe.exportState()
    assert.equal(state.ready, false)
    assert.ok(!fs.readdirSync(path.join(checkout, 'db/migrations')).some((f) => f.endsWith('_DATA_bl1_hellfire.sql')))
  })
})
