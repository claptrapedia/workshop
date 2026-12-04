import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

const store = tempStore('fetch-line')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
const { inFetchLine } = await import('../routes/sources.ts')
const { barState } = await import('../work.ts')
const { closeDb } = await import('../store/db.ts')

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

const tick = () => new Promise((r) => setTimeout(r, 5))

describe('the fetch line', () => {
  test('fetches started together run one at a time, in the order they were clicked, and the bar counts the waiting ones', async () => {
    const events: string[] = []
    let running = 0
    let most = 0
    const counts: number[] = []
    const job = (name: string) => async () => {
      running++
      most = Math.max(most, running)
      counts.push(barState().queued.fetches)
      events.push(`start ${name}`)
      await tick()
      events.push(`end ${name}`)
      running--
      return name
    }
    const all = Promise.all(['a', 'b', 'c', 'd'].map((n) => inFetchLine(job(n))))
    assert.equal(barState().queued.fetches, 4, 'all four wait before the first turn starts')
    assert.deepEqual(await all, ['a', 'b', 'c', 'd'])
    assert.equal(most, 1, 'never two at once')
    assert.deepEqual(events, ['start a', 'end a', 'start b', 'end b', 'start c', 'end c', 'start d', 'end d'])
    assert.deepEqual(counts, [3, 2, 1, 0], 'the waiting count drops as each one starts')
    assert.equal(barState().queued.fetches, 0)
  })

  test('a failed fetch does not hold up the ones behind it', async () => {
    const failed = inFetchLine(async () => {
      throw new Error('Cloudflare said no')
    })
    const next = inFetchLine(async () => 'still fetched')
    await assert.rejects(failed, /Cloudflare/)
    assert.equal(await next, 'still fetched')
  })
})
