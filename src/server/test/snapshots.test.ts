import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'

const store = tempStore('snapshots')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'

const { paths } = await import('../config.ts')
const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb } = await import('../store/db.ts')
const snap = await import('../store/snapshot.ts')

let hellfire = ''

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  hellfire = lib.loadRows().find((r) => r.pathKey.endsWith('titlem_maliwan1_hellfire'))!.id
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('snapshots kept by the app', () => {
  test('Create keeps a named, described snapshot outside the store, with what it holds', () => {
    assert.throws(() => snap.createSnapshot('  '), /Give the snapshot a name/)
    const meta = snap.createSnapshot('Before the SMGs', 'Clean working set')
    assert.match(meta.id, /^\d{8}-\d{6}-before-the-smgs$/)
    assert.equal(meta.description, 'Clean working set')
    assert.equal(meta.origin, 'created')
    assert.equal(meta.counts.working, lib.counts().working)
    assert.ok(meta.size > 0)
    assert.ok(fs.existsSync(path.join(paths().data, 'snapshots', `${meta.id}.zip`)))
    assert.ok(!path.join(paths().data, 'snapshots').startsWith(paths().store), 'kept outside the store')
    assert.deepEqual(snap.listSnapshots().map((s) => s.id), [meta.id])
  })

  test('Reinstate puts the store back, and can keep the store it replaces as a snapshot', async () => {
    const first = snap.listSnapshots()[0]!
    lib.renameCandidate(hellfire, 'Renamed After')
    const out = await snap.reinstateSnapshot(first.id, true)
    assert.notEqual(lib.findRow(hellfire)!.name, 'Renamed After')
    assert.equal(out.saved?.origin, 'auto')
    assert.equal(snap.listSnapshots()[0]!.id, out.saved!.id, 'newest first')
    await snap.reinstateSnapshot(out.saved!.id, false)
    assert.equal(lib.findRow(hellfire)!.name, 'Renamed After', 'the automatic snapshot brings the change back')
  })

  test('a kept zip exports as a file and adds back from disk with its name and description', () => {
    const first = snap.listSnapshots().find((s) => s.origin === 'created')!
    const { file } = snap.snapshotZip(first.id)
    const copy = path.join(paths().tmp, 'copy.zip')
    fs.mkdirSync(paths().tmp, { recursive: true })
    fs.copyFileSync(file, copy)
    const added = snap.addSnapshotZip(copy, 'copy.zip')
    assert.equal(added.name, 'Before the SMGs')
    assert.equal(added.description, 'Clean working set')
    assert.equal(added.origin, 'imported')
    const junk = path.join(paths().tmp, 'junk.zip')
    fs.writeFileSync(junk, 'not a zip')
    assert.throws(() => snap.addSnapshotZip(junk, 'junk.zip'), /not a zip archive/)
    snap.deleteSnapshot(added.id)
    assert.ok(!snap.listSnapshots().some((s) => s.id === added.id))
    assert.throws(() => snap.getSnapshot('../etc'), /not a snapshot id/)
  })

  test('Reset leaves kept snapshots; only Delete all, with DELETE ALL typed, removes them all', async () => {
    const before = snap.listSnapshots()
    assert.ok(before.length >= 2)
    await snap.resetStore()
    assert.deepEqual(snap.listSnapshots().map((s) => s.id), before.map((s) => s.id), 'every snapshot survives a reset')
    for (const s of before) assert.ok(fs.existsSync(snap.snapshotZip(s.id).file))
    assert.throws(() => snap.deleteAllSnapshots('delete all'), /Type DELETE ALL/)
    assert.equal(snap.listSnapshots().length, before.length)
    assert.equal(snap.deleteAllSnapshots('DELETE ALL'), before.length)
    assert.equal(snap.listSnapshots().length, 0)
  })
})
