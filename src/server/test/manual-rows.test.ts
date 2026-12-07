import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

const store = tempStore('manual-rows')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
const { getDb, run, closeDb } = await import('../store/db.ts')
const { addManualRow, restoreManualRows, ManualRowRefused } = await import('../manual-rows.ts')
const { workingRows, findRow } = await import('../library.ts')
const { originDlc } = await import('../research/write.ts')
const { resolveRefs, resolveDeps } = await import('../sql/resolve.ts')
const { namesFor } = await import('../sql/ref-aliases.ts')

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('rows added by hand', () => {
  test("Craw's Lair joins the Library as a location, refuses a second copy, and comes back after an import rebuilds the candidates", () => {
    getDb()
    const row = addManualRow('location', "  Craw's   Lair ")
    assert.deepEqual(row, { id: 'manual:location:craws-lair', name: "Craw's Lair" })
    const found = findRow(row.id)!
    assert.equal(found.group, 'location')
    assert.equal(found.removed, false)
    assert.ok(workingRows().some((r) => r.id === row.id))
    assert.throws(() => addManualRow('location', "craw's lair"), ManualRowRefused, 'the same kind and name twice')
    assert.throws(() => addManualRow('location', '  '), ManualRowRefused)
    assert.throws(() => addManualRow('item' as never, 'Hellfire'), ManualRowRefused, 'items come from the extract')
    run('DELETE FROM candidates')
    assert.equal(findRow(row.id), null)
    assert.equal(restoreManualRows(), 1)
    assert.equal(findRow(row.id)!.name, "Craw's Lair", 'an extract import keeps rows added by hand')
  })

  test('its DLC comes from the pages, with no conflict: there is no extract to disagree', () => {
    const conflicts: string[] = []
    assert.equal(originDlc({ origin: 'manual' }, 'general-knoxx', conflicts), 'general-knoxx')
    assert.deepEqual(conflicts, [])
    assert.equal(originDlc({ origin: '' }, 'general-knoxx', conflicts), null, 'an extract row keeps the extract')
  })
})

describe('names the pages use for a Library row', () => {
  test('Crawmerax is Crawmerax the Invincible, Moe & Marley is both, and an unknown name is itself', async () => {
    assert.deepEqual(namesFor('enemy', 'CRAWMERAX'), ['Crawmerax the Invincible'])
    assert.deepEqual(namesFor('location', 'DAHL Headland'), ['Dahl Headland Electrical Station'])
    assert.deepEqual(namesFor('mission', 'CoD: Corporal'), ['Circle of Duty: Corporal'])
    assert.deepEqual(namesFor('enemy', 'Skag'), ['Skag'])
    const published: Record<string, string> = { 'crawmerax the invincible': 'crawmerax-the-invincible', moe: 'moe', marley: 'marley' }
    resolveDeps.published = async (_kind, name) => published[name.toLowerCase()] ?? null
    assert.deepEqual(await resolveRefs('enemy', 'Crawmerax'), ['crawmerax-the-invincible'])
    assert.deepEqual(await resolveRefs('enemy', 'Moe & Marley'), ['moe', 'marley'])
    assert.deepEqual(await resolveRefs('enemy', 'Mad Mel'), [], 'not in the catalogue: held back with a note')
  })
})
