import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

const { bus, invalidate, INVALIDATE_EVERY_MS } = await import('../work.ts')

describe('telling pages to reload', () => {
  test('200 queue steps in a row send one reload with every key, not 200', async () => {
    const sent: string[][] = []
    const listen = (e: { type: string; keys?: string[] }) => e.type === 'invalidate' && sent.push(e.keys!)
    bus.on('event', listen)
    for (let i = 0; i < 200; i++) invalidate('queue', 'candidate', ...(i % 2 ? ['list', 'groups'] : []))
    assert.equal(sent.length, 0, 'nothing is sent straight away')
    await new Promise((r) => setTimeout(r, INVALIDATE_EVERY_MS + 50))
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0]!.sort(), ['candidate', 'groups', 'list', 'queue'])
    invalidate('draft')
    await new Promise((r) => setTimeout(r, INVALIDATE_EVERY_MS + 50))
    assert.deepEqual(sent[1], ['draft'], 'a later change is sent on its own')
    bus.off('event', listen)
  })
})
