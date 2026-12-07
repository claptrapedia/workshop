import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

const store = tempStore('ids')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
const { getDb, run, closeDb } = await import('../store/db.ts')
const { idsFor } = await import('../research/ids.ts')
const { sameIds } = await import('../migrate/pipeline.ts')
const { conflictingEdits } = await import('../sql/plan.ts')
const { resolveRef, resolveDeps } = await import('../sql/resolve.ts')
import type { Row } from '../library.ts'

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

const row = (id: string, name: string, group: string, more: Partial<Row> = {}) => ({ id, name, group, subtype: null, characterId: null, origin: '', pathKey: id, ...more }) as unknown as Row

describe('ids for names that more than one row shares', () => {
  test('the agreed ids: a legendary keeps the plain one, class mods and artifacts get a suffix, a DLC enemy gets its DLC', () => {
    getDb()
    run(`INSERT INTO extract_rarities (path_key, rarity) VALUES ('cobra-sniper', 'legendary')`)
    const rows = [
      row('cobra-sniper', 'Cobra', 'weapon', { subtype: 'sniper-rifle' }),
      row('cobra-title', 'Cobra', 'weapon', { subtype: 'combat-rifle' }),
      row('defender-gun', 'Defender', 'weapon', { subtype: 'shotgun' }),
      row('defender-com', 'Defender', 'class-mod', { characterId: 'lilith' }),
      ...['brick', 'lilith', 'mordecai', 'roland'].map((c) => row(`corrosive-${c}`, 'Corrosive', 'artifact', { characterId: c })),
      row('turret', 'Gatling Turret', 'enemy'),
      row('turret-dlc4', 'Gatling Turret', 'enemy', { origin: 'dlc4' }),
      row('bruiser-enemy', 'Bruiser', 'enemy'),
      row('bruiser-gun', 'Bruiser', 'weapon', { subtype: 'smg' }),
      row('hellfire', 'Hellfire', 'weapon', { subtype: 'smg' }),
      row('twin-a', 'Twin', 'enemy', { origin: 'dlc1' }),
      row('twin-b', 'Twin', 'enemy', { origin: 'dlc1' }),
    ]
    const ids = idsFor(rows)
    assert.deepEqual(Object.fromEntries(ids), {
      'cobra-sniper': 'cobra',
      'cobra-title': 'cobra-combat-rifle',
      'defender-gun': 'defender',
      'defender-com': 'defender-class-mod',
      'corrosive-brick': 'corrosive-artifact-brick',
      'corrosive-lilith': 'corrosive-artifact-lilith',
      'corrosive-mordecai': 'corrosive-artifact-mordecai',
      'corrosive-roland': 'corrosive-artifact-roland',
      turret: 'gatling-turret',
      'turret-dlc4': 'gatling-turret-robot-revolution',
      'bruiser-enemy': 'bruiser',
      'bruiser-gun': 'bruiser',
      hellfire: 'hellfire',
      'twin-a': 'twin-zombie-island',
      'twin-b': 'twin-zombie-island-2',
    }, 'an enemy and an item may share an id: they are different tables')
    assert.deepEqual(Object.fromEntries(idsFor([...rows].reverse())), Object.fromEntries(ids), 'the order the rows come in changes nothing')
  })

  test('the batch check refuses two entries with one id, and the clash check tells entries apart by more than their id', () => {
    const entry = (name: string, id: string, kind = 'enemy') => ({ candidateId: name, revision: 1, name, image: null, data: { kind, id } }) as never
    assert.deepEqual(sameIds([entry('Gatling Turret', 'gatling-turret'), entry('Gatling Turret (DLC)', 'gatling-turret'), entry('Bruiser', 'bruiser'), entry('Bruiser gun', 'bruiser', 'item')]), [
      'Gatling Turret and Gatling Turret (DLC) both use the id gatling-turret in catalogue.enemies, so only one row would be written. Write draft again on them so each gets its own id.',
    ])
    const op = (dlc: string | null) => ({ table: 'enemies', label: 'gatling-turret · enemies', kind: 'insert', key: ['id', 'game_id'], values: { id: 'gatling-turret', game_id: 'borderlands', dlc_id: dlc }, changed: [] })
    const plans = [{ entry: 'gatling-turret', ops: [op(null)], refs: [], notes: [] }, { entry: 'gatling-turret', ops: [op('robot-revolution')], refs: [], notes: [] }] as never
    assert.equal(conflictingEdits(plans).length, 1, 'the bug that let 200 enemies become 199')
  })

  test('a name two enemies share resolves to the one from the same DLC, then the base game', async () => {
    const save = (cid: string, id: string, dlc: string | null) =>
      run(`INSERT INTO drafts (candidate_id, data, approved_data, status) VALUES (?, '{}', ?, 'approved')`, cid, JSON.stringify({ kind: 'enemy', id, name: 'Gatling Turret', dlc_id: dlc }))
    save('a', 'gatling-turret-robot-revolution', 'robot-revolution')
    save('b', 'gatling-turret', null)
    resolveDeps.published = async () => null
    resolveDeps.working = () => new Set(['a', 'b'])
    assert.equal((await resolveRef('enemy', 'Gatling Turret', 'robot-revolution')).id, 'gatling-turret-robot-revolution')
    assert.equal((await resolveRef('enemy', 'Gatling Turret', null)).id, 'gatling-turret')
    assert.equal((await resolveRef('enemy', 'gatling turret', 'zombie-island')).id, 'gatling-turret', 'no Zombie Island one: the base game')
    resolveDeps.working = () => new Set(['b'])
    assert.equal((await resolveRef('enemy', 'Gatling Turret', 'robot-revolution')).id, 'gatling-turret', 'the Robot Revolution one was taken out of the Library: it shares the base game turret')
  })
})
