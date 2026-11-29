import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'
import { installStubAgents } from './stubs.ts'

const store = tempStore('base')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.CLAPTRAPEDIA_DATABASE_DIR = '/Users/keogh/Sites/claptrapedia/database'
const stub = installStubAgents(store)

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb } = await import('../store/db.ts')
const cap = await import('../sources/captures.ts')
const src = await import('../research/sources.ts')
const base = await import('../research/base.ts')
const runs = await import('../runs.ts')
import type { BaseDraft } from '../../shared/draft.ts'

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  base.seedBaseCache([
    { table: 'characters', id: 'lilith', parent: null, name: 'Lilith', summary: 'A Siren who can phase out of sight.', description: null, cardLine: null, needs: ['description'] },
    { table: 'action_skills', id: 'phasewalk', parent: 'lilith', name: 'Phasewalk', summary: 'Lilith turns invisible.', description: null, cardLine: null, needs: ['description'] },
    { table: 'classes', id: 'siren', parent: null, name: 'Siren', summary: 'A woman with phase powers.', description: 'Already written.', cardLine: null, needs: [] },
    { table: 'elements', id: 'shock', parent: null, name: 'Shock', summary: 'Electric damage.', description: null, cardLine: null, needs: ['description', 'card_line'] },
    { table: 'skills', id: 'mind-games', parent: 'lilith', name: 'Mind Games', summary: 'Shots may daze.', description: null, cardLine: null, needs: ['description'] },
    { table: 'manufacturers', id: 'maliwan', parent: null, name: 'Maliwan', summary: 'Elemental guns.', description: null, cardLine: null, needs: ['description'] },
  ])
})

after(async () => {
  await runs.stopAllRuns()
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('chunk 12 · the long text', () => {
  test('a base row opens like a candidate and writes only the null description; the summary stays', async () => {
    const key = base.baseKey('characters', 'lilith', null)
    const row = lib.findRow(key)!
    assert.equal(row.group, 'base')
    src.addSource(key, 'https://borderlands.fandom.com/wiki/Lilith_(Borderlands)', 'operator', [])
    cap.saveCapture({ url: 'https://borderlands.fandom.com/wiki/Lilith_(Borderlands)', text: 'Lilith\nA Siren.', method: 'fetch', signal: null })
    stub.reply('base.json', { description: 'Lilith is one of the six Sirens.', conflicts: [] })
    const out = await base.writeBaseDraft(key)
    const d = out.draft as BaseDraft
    assert.equal(d.description, 'Lilith is one of the six Sirens.')
    assert.equal(d.summary, 'A Siren who can phase out of sight.')
  })

  test('a description already published is kept', async () => {
    const key = base.baseKey('classes', 'siren', null)
    src.addSource(key, 'https://borderlands.fandom.com/wiki/Siren', 'operator', [])
    cap.saveCapture({ url: 'https://borderlands.fandom.com/wiki/Siren', text: 'Siren', method: 'fetch', signal: null })
    stub.reply('base.json', { description: 'A different sentence.', conflicts: [] })
    const d = (await base.writeBaseDraft(key)).draft as BaseDraft
    assert.equal(d.description, 'Already written.')
  })

  test("shock gets its card line when it has none", async () => {
    const key = base.baseKey('elements', 'shock', null)
    src.addSource(key, 'https://borderlands.fandom.com/wiki/Shock', 'operator', [])
    cap.saveCapture({ url: 'https://borderlands.fandom.com/wiki/Shock', text: 'Shock\nShock Damage', method: 'fetch', signal: null })
    stub.reply('base.json', { description: 'Shock strips shields.', card_line: 'Shock Damage', conflicts: [] })
    const d = (await base.writeBaseDraft(key)).draft as BaseDraft
    assert.equal(d.card_line, 'Shock Damage')
  })

  test('a character, skill or manufacturer candidate stands for its published row', async () => {
    const lilith = lib.workingRows().find((r) => r.group === 'character' && r.name === 'Lilith')!
    assert.equal((await base.baseRowForCandidate(lilith))?.key, 'base:characters:lilith')
    const maliwan = lib.workingRows().find((r) => r.group === 'manufacturer' && r.name === 'Maliwan')!
    assert.equal((await base.baseRowForCandidate(maliwan))?.key, 'base:manufacturers:maliwan')
    const mind = lib.workingRows().find((r) => r.group === 'skill' && r.name === 'Mind Games')
    if (mind) assert.equal((await base.baseRowForCandidate(mind))?.key, 'base:skills:lilith/mind-games')
  })

  test('the long-text run walks the published rows that still need text', () => {
    const { ids } = runs.itemsFor({ kind: 'base' }, 'full')
    assert.ok(ids.includes('base:characters:lilith'))
    assert.ok(!ids.includes('base:classes:siren'))
  })
})
