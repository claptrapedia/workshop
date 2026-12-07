import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'
import { TEST_VOCAB, installStubAgents } from './stubs.ts'

const store = tempStore('runs')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.CLAPTRAPEDIA_DATABASE_DIR = '/Users/keogh/Sites/claptrapedia/database'
const stub = installStubAgents(store)

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, run: sql, one } = await import('../store/db.ts')
const runs = await import('../runs.ts')
const cap = await import('../sources/captures.ts')
const src = await import('../research/sources.ts')
const find = await import('../research/find.ts')
const write = await import('../research/write.ts')
const drafts = await import('../research/drafts.ts')
const { readActivity, barState } = await import('../work.ts')

let smgs: { id: string; name: string }[] = []
let fetches: string[] = []

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  smgs = lib.listRows({ group: 'weapon/smg' }).map((r) => ({ id: r.id, name: r.name }))
  find.setPageCheck(async () => ({ ok: true, why: 'HTTP 200' }))
  find.setTalkCheck(async () => null)
  find.setCandidateSource(async () => [])
  write.deps.vocab = async () => TEST_VOCAB
  write.deps.published = async () => null
  runs.runDeps.links = async () => []
  runs.runDeps.fetch = async (url, owner) => {
    fetches.push(url)
    cap.saveCapture({ url, text: `Page for ${owner.name}\nManufacturer: Maliwan\nDamage: ${fetches.length}`, method: 'fetch', signal: { kind: 'wiki', revid: 1, timestamp: '', title: owner.name } })
    return { ok: true, factsChanged: false, message: 'captured' }
  }
})

beforeEach(async () => {
  await runs.stopAllRuns()
  fetches = []
  delete process.env.FAIL_ALL
  stub.reply('find.json', { pages: [{ url: 'https://borderlands.fandom.com/wiki/Test_Page', why: 'test' }] })
})

after(async () => {
  await runs.stopAllRuns()
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

async function finish() {
  for (let i = 0; i < 400; i++) {
    const r = runs.currentRun()
    if (!r || r.state !== 'running') break
    await new Promise((res) => setTimeout(res, 50))
  }
  await runs.idle()
}

describe('runs', () => {
  test('Find pages on one subtype walks each item one at a time, stores the URLs (a page they all share in the library) and stops', async () => {
    stub.reply('find.json', { pages: [{ url: 'https://www.lootlemon.com/weapon/x-bl1', why: 'test' }] })
    const r = runs.startRun('find', { kind: 'subtype', itemType: 'weapon', subtype: 'smg' })
    assert.equal(JSON.parse(r.items).length, 14)
    await finish()
    const done = one<{ state: string; done: number }>('SELECT state, done FROM runs WHERE id = ?', r.id)!
    assert.equal(done.state, 'done')
    assert.equal(done.done, 14)
    assert.equal(fetches.length, 0, 'Find pages does not capture')
    // The agent named the same page for every SMG, so it is shared: the second SMG moved it to the library and the rest link to it.
    const shared = 'https://www.lootlemon.com/weapon/x-bl1'
    assert.ok(smgs.every((s) => src.activeUrls(s.id).length === 0))
    assert.ok(smgs.every((s) => src.sourcesView(s.id, src.scopesOf(lib.findRow(s.id)!, null)).library.some((h) => h.url === shared && h.direct)))
    assert.equal(barState().mode, 'idle')
  })

  test('the run label names the current item and step, and a second run waits for the first', async () => {
    const r = runs.startRun('find', { kind: 'type', itemType: 'shield' })
    assert.throws(() => runs.startRun('find', { kind: 'all' }), runs.RunBusy)
    await new Promise((res) => setTimeout(res, 30))
    const bar = barState()
    assert.ok(bar.run)
    assert.match(bar.run!.title, /Find pages · every shield/)
    runs.cancelRun()
    await runs.idle()
    assert.equal(one<{ state: string }>('SELECT state FROM runs WHERE id = ?', r.id)!.state, 'cancelled')
  })

  test('Pause finishes the step in flight and stops; Resume continues the same scope and job', async () => {
    const r = runs.startRun('find', { kind: 'type', itemType: 'class-mod' })
    await new Promise((res) => setTimeout(res, 30))
    runs.pauseRun()
    await runs.idle()
    const paused = one<{ state: string; position: number; items: string }>('SELECT state, position, items FROM runs WHERE id = ?', r.id)!
    assert.equal(paused.state, 'paused')
    assert.ok(paused.position < JSON.parse(paused.items).length)
    runs.resumeRun()
    await finish()
    assert.equal(one<{ state: string }>('SELECT state FROM runs WHERE id = ?', r.id)!.state, 'done')
  })

  test('a paused run stays paused across a restart; a running one continues', async () => {
    const r = runs.startRun('find', { kind: 'type', itemType: 'artifact' })
    runs.pauseRun()
    await runs.idle()
    closeDb()
    runs.resumeAfterRestart()
    await new Promise((res) => setTimeout(res, 50))
    assert.equal(one<{ state: string }>('SELECT state FROM runs WHERE id = ?', r.id)!.state, 'paused')
    sql(`UPDATE runs SET state = 'running' WHERE id = ?`, r.id)
    runs.resumeAfterRestart()
    await finish()
    assert.equal(one<{ state: string }>('SELECT state FROM runs WHERE id = ?', r.id)!.state, 'done')
  })

  test('both agents failing a step marks that item with the full output, and the run continues', async () => {
    process.env.FAIL_ALL = '1'
    const r = runs.startRun('find', { kind: 'type', itemType: 'grenade-mod' })
    await finish()
    const row = one<{ state: string; failed: number; items: string }>('SELECT state, failed, items FROM runs WHERE id = ?', r.id)!
    assert.equal(row.state, 'done')
    assert.equal(row.failed, JSON.parse(row.items).length)
    assert.ok(lib.listRows({ status: 'needs_attention' }).length >= 1)
    const attention = one<{ detail: string }>(`SELECT detail FROM attention WHERE step = 'find' LIMIT 1`)!
    assert.match(attention.detail, /stub failure for test/)
    assert.ok(readActivity().some((l) => l.level === 'error' && /finding pages failed/.test(l.message)))
    sql('DELETE FROM attention')
  })

  test('the run stops on a hard error: the selected CLI is missing', async () => {
    const saved = process.env.PATH
    process.env.PATH = '/usr/bin:/bin'
    const r = runs.startRun('find', { kind: 'item', id: smgs[0]!.id }, true)
    await finish()
    process.env.PATH = saved
    const row = one<{ state: string; error: string }>('SELECT state, error FROM runs WHERE id = ?', r.id)!
    assert.equal(row.state, 'stopped')
    assert.match(row.error, /not installed/)
    runs.cancelRun()
  })

  test('a full run captures each shared URL once, skips an unchanged source and drafts each item', async () => {
    const shared = 'https://borderlands.fandom.com/wiki/Maliwan'
    src.linkPage(src.addToLibrary(shared).pageId, { kind: 'group', value: 'weapon' })
    const [a, b] = smgs
    for (const s of [a!, b!]) {
      sql('DELETE FROM sources WHERE candidate_id = ?', s.id)
      src.addSource(s.id, `https://www.lootlemon.com/weapon/${s.id.slice(-6)}-bl1`, 'operator', [])
    }
    // b's page is already captured with an unchanged signal.
    cap.saveCapture({ url: `https://www.lootlemon.com/weapon/${b!.id.slice(-6)}-bl1`, text: 'Damage: 1', method: 'fetch', signal: null })
    stub.reply('facts.json', { item_type_id: 'weapon', subtype_id: 'smg', manufacturers: ['maliwan'], rarities: [], elements: [], flavours: [], prefixes: [], parts: [], drops: {}, behaviour: [], quirks: [], conflicts: [] })
    stub.reply('prose.json', { summary: 'An SMG.', description: null, notes: null, changed: {}, flavours: [], prefixes: [], parts: [] })
    const r = runs.startRun('full', { kind: 'subtype', itemType: 'weapon', subtype: 'smg' })
    sql(`UPDATE runs SET items = ? WHERE id = ?`, JSON.stringify([a!.id, b!.id]), r.id)
    await finish()
    assert.equal(fetches.filter((u) => u === shared).length, 1, 'the shared URL is captured once in the run')
    assert.ok(!fetches.includes(`https://www.lootlemon.com/weapon/${b!.id.slice(-6)}-bl1`), 'an unchanged source is skipped')
    assert.ok(readActivity().some((l) => /already captured, skipped/.test(l.message)))
    assert.equal(drafts.getDraft(a!.id)?.data.summary, 'An SMG.')
    assert.equal(drafts.getDraft(b!.id)?.data.summary, 'An SMG.')
  })

  test('Refetch captures an unchanged source again; a second full run with the same evidence leaves the draft', async () => {
    const [a] = smgs
    const before = drafts.getDraft(a!.id)!
    const r = runs.startRun('full', { kind: 'item', id: a!.id })
    await finish()
    assert.equal(drafts.getDraft(a!.id)!.writtenAt, before.writtenAt, 'unchanged evidence does not write prose again')
    assert.ok(one<{ skipped: number }>('SELECT skipped FROM runs WHERE id = ?', r.id)!.skipped >= 1)
    fetches = []
    runs.startRun('full', { kind: 'item', id: a!.id }, true)
    await finish()
    assert.ok(fetches.length >= 1, 'Refetch captures again')
  })

  test('Start from here walks the group from that row down and skips a row already done', () => {
    const third = smgs[2]!
    const scope = { kind: 'from' as const, group: null, from: third.id }
    const all = runs.itemsFor(scope, 'full').ids
    assert.equal(all[0], third.id)
    assert.ok(all.length <= smgs.length - 2)
    const r = runs.startRun('find', scope)
    const ids = JSON.parse(r.items) as string[]
    assert.ok(!ids.includes(smgs[0]!.id))
    runs.cancelRun()
  })

  test('the phases skip what is already done for that phase, and Redo does it again', async () => {
    const items = (r: { items: string }) => JSON.parse(r.items) as string[]
    // Find: every SMG was found by the first test.
    let r = runs.startRun('find', { kind: 'subtype', itemType: 'weapon', subtype: 'smg' })
    assert.equal(items(r).length, 0)
    assert.equal(r.skipped, smgs.length)
    await finish()
    assert.ok(readActivity().some((l) => /finished: 0 done, \d+ skipped \(already found\)/.test(l.message)))
    r = runs.startRun('find', { kind: 'subtype', itemType: 'weapon', subtype: 'smg' }, true)
    assert.equal(items(r).length, smgs.length, 'Redo finds them all again')
    runs.cancelRun()
    await runs.stopAllRuns()

    // Draft: a row with kept pages and no draft is written; then it is skipped; Redo writes it again.
    const c = smgs[2]!
    sql('DELETE FROM sources WHERE candidate_id = ?', c.id)
    src.addSource(c.id, `https://www.lootlemon.com/weapon/${c.id.slice(-6)}-bl1`, 'operator', [])
    stub.reply('facts.json', { item_type_id: 'weapon', subtype_id: 'smg', manufacturers: ['maliwan'], rarities: [], elements: [], flavours: [], prefixes: [], parts: [], drops: {}, behaviour: [], quirks: [], conflicts: [] })
    stub.reply('prose.json', { summary: 'An SMG.', description: null, notes: null, changed: {}, flavours: [], prefixes: [], parts: [] })
    r = runs.startRun('draft', { kind: 'item', id: c.id })
    assert.deepEqual(items(r), [c.id])
    await finish()
    assert.equal(drafts.getDraft(c.id)?.data.summary, 'An SMG.')
    assert.ok(fetches.includes(`https://www.lootlemon.com/weapon/${c.id.slice(-6)}-bl1`), 'a kept page not fetched yet is fetched first')
    assert.equal(items(runs.startRun('draft', { kind: 'item', id: c.id })).length, 0, 'an existing draft is skipped')
    await finish()
    assert.equal(items(runs.startRun('draft', { kind: 'item', id: c.id }, true)).length, 1, 'Redo writes it again')
    await finish()
    sql('DELETE FROM sources WHERE candidate_id = ?', smgs[3]!.id)
    assert.equal(items(runs.startRun('draft', { kind: 'item', id: smgs[3]!.id }, true)).length, 1, 'a row with no own page is drafted from the library page Weapons uses')
    runs.cancelRun()
    await runs.stopAllRuns()
    sql('DELETE FROM library_links')
    assert.equal(items(runs.startRun('draft', { kind: 'item', id: smgs[3]!.id }, true)).length, 0, 'a row with no pages at all is skipped, even with Redo')
    await finish()

    // Queue: only approved drafts, once per revision. Approved drafts are never rewritten.
    assert.equal(items(runs.startRun('queue', { kind: 'item', id: c.id })).length, 0, 'not approved: skipped')
    await finish()
    drafts.approveDraft(c.id)
    assert.equal(items(runs.startRun('draft', { kind: 'item', id: c.id }, true)).length, 0, 'an approved draft is left, even with Redo')
    await finish()
    r = runs.startRun('queue', { kind: 'subtype', itemType: 'weapon', subtype: 'smg' })
    assert.deepEqual(items(r), [c.id])
    await finish()
    assert.ok(one('SELECT 1 FROM queue WHERE candidate_id = ?', c.id))
    assert.equal(items(runs.startRun('queue', { kind: 'item', id: c.id })).length, 0, 'already queued: skipped')
    await finish()
    sql('DELETE FROM queue')
    drafts.unapproveDraft(c.id)
  })

  test('Approve drafts over a subtype approves each plain draft, leaves a red-box draft marked needs attention, and skips the rest', async () => {
    await runs.stopAllRuns()
    const items = (r: { items: string }) => JSON.parse(r.items) as string[]
    const base = drafts.getDraft(smgs[2]!.id)!.data as Record<string, unknown>
    const meta = { agent: 'claude', model: 'test', proseModel: null, published: null, inputsHash: 'x' }
    const [plain, leaky, wrongTier, done] = [smgs[4]!, smgs[5]!, smgs[6]!, smgs[7]!]
    drafts.saveProposal(plain.id, { ...base, id: `${plain.id.slice(-24).replace(/[^a-z0-9]+/g, '-')}`, name: plain.name, description: 'A fast Maliwan SMG.' } as never, meta)
    drafts.saveProposal(leaky.id, { ...base, id: `${leaky.id.slice(-24).replace(/[^a-z0-9]+/g, '-')}`, name: leaky.name, description: 'It always spawns with barrel3.' } as never, meta)
    drafts.saveProposal(wrongTier.id, { ...base, id: `${wrongTier.id.slice(-24).replace(/[^a-z0-9]+/g, '-')}`, name: wrongTier.name, rarities: ['common', 'uncommon', 'rare', 'epic'], description: 'It appears only at common rarity.' } as never, meta)
    drafts.saveProposal(done.id, { ...base, id: `${done.id.slice(-24).replace(/[^a-z0-9]+/g, '-')}`, name: done.name } as never, meta)
    drafts.approveDraft(done.id)

    const open = smgs.filter((x) => drafts.getDraft(x.id)?.status === 'draft').map((x) => x.id)
    const r = runs.startRun('approve', { kind: 'subtype', itemType: 'weapon', subtype: 'smg' })
    assert.deepEqual(items(r).sort(), open.sort(), 'rows with no draft and the approved one are skipped at the start')
    assert.ok([plain.id, leaky.id, wrongTier.id].every((id) => items(r).includes(id)) && !items(r).includes(done.id))
    await finish()
    const after = one<{ done: number; failed: number }>('SELECT done, failed FROM runs WHERE id = ?', r.id)!
    assert.equal(after.done, open.length - 2)
    assert.equal(after.failed, 2)
    assert.equal(drafts.getDraft(plain.id)!.status, 'approved')
    assert.equal(drafts.getDraft(leaky.id)!.status, 'draft', 'internal names: left for the operator')
    assert.equal(drafts.getDraft(wrongTier.id)!.status, 'draft', 'a contradicted rarity: left for the operator')
    assert.match(one<{ message: string }>('SELECT message FROM attention WHERE candidate_id = ?', leaky.id)!.message, /barrel3/)
    assert.match(one<{ message: string }>('SELECT message FROM attention WHERE candidate_id = ?', wrongTier.id)!.message, /only at common/)
    assert.ok(!one('SELECT 1 FROM queue WHERE candidate_id = ?', plain.id), 'approving queues nothing')
    const node = lib.groupTree().find((g) => g.key === 'weapon')!.children.find((c) => c.key === 'weapon/smg')!
    assert.equal(node.approved, smgs.filter((x) => ['approved', 'exported'].includes(drafts.getDraft(x.id)?.status ?? '')).length, 'the group counts its approvals')
    assert.ok(node.approved >= open.length - 2 + 1, 'the drafts this run approved and the one approved by hand')
    assert.ok(node.attention >= 2, 'the two left for the operator need attention')
    assert.equal(items(runs.startRun('approve', { kind: 'item', id: plain.id })).length, 0, 'already approved: skipped')
    await finish()
    for (const id of [...open.filter((id) => id !== leaky.id && id !== wrongTier.id), done.id]) drafts.unapproveDraft(id)
  })

  test('Check for updates skips an unchanged page without calling the agent, and marks a changed one for recapture', async () => {
    await runs.stopAllRuns()
    const urls = runs.checkTargets()
    assert.ok(urls.length >= 2)
    let n = 0
    runs.runDeps.signal = async () => (n++ === 0 ? { changed: true, reason: 'The wiki revision moved from 1 to 2.' } : { changed: false, reason: 'revision 1 unchanged' })
    const agentCallsBefore = readActivity().filter((l) => l.action === 'agent' || l.action === 'draft').length
    const r = runs.startRun('check', { kind: 'all' })
    await finish()
    const row = one<{ done: number; skipped: number }>('SELECT done, skipped FROM runs WHERE id = ?', r.id)!
    assert.equal(row.done, 1)
    assert.equal(row.skipped, urls.length - 1)
    assert.equal(readActivity().filter((l) => l.action === 'agent' || l.action === 'draft').length, agentCallsBefore)
    assert.equal(cap.getCapture(urls[0]!)!.needsRecapture, true)
  })
})
