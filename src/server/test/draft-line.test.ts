import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

const store = tempStore('draft-line')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
const { inDraftLine } = await import('../routes/research.ts')
const { barState } = await import('../work.ts')
const { closeDb } = await import('../store/db.ts')

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

const tick = () => new Promise((r) => setTimeout(r, 5))

describe('the draft line', () => {
  test('Write draft on Bandit Raider, then Badass Bruiser and two more: one at a time, in click order, and the bar names the ones waiting', async () => {
    const events: string[] = []
    let running = 0
    let most = 0
    const waiting: string[][] = []
    const job = (name: string) => async () => {
      running++
      most = Math.max(most, running)
      waiting.push(barState().queued.drafts)
      events.push(`start ${name}`)
      await tick()
      events.push(`end ${name}`)
      running--
      return name
    }
    const names = ['Bandit Raider', 'Badass Bruiser', 'Skag', 'Rakk']
    const all = Promise.all(names.map((n) => inDraftLine({ id: n, name: n }, job(n))))
    assert.deepEqual(barState().queued.drafts, names, 'all four wait before the first turn starts')
    assert.deepEqual(await all, names)
    assert.equal(most, 1, 'the first is never cut into by the second')
    assert.deepEqual(events, names.flatMap((n) => [`start ${n}`, `end ${n}`]))
    assert.deepEqual(waiting, [['Badass Bruiser', 'Skag', 'Rakk'], ['Skag', 'Rakk'], ['Rakk'], []])
    assert.deepEqual(barState().queued, { fetches: 0, drafts: [] })
  })

  test('a failed draft does not hold up the ones behind it', async () => {
    const failed = inDraftLine({ id: 'a', name: 'A' }, async () => {
      throw new Error('both agents failed')
    })
    const next = inDraftLine({ id: 'b', name: 'B' }, async () => 'still written')
    await assert.rejects(failed, /both agents/)
    assert.equal(await next, 'still written')
  })
})
