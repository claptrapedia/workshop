import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { EXTRACT_ZIP, tempStore } from './helpers.ts'
import { TEST_VOCAB, installStubAgents } from './stubs.ts'

const store = tempStore('draft')
process.env.WORKSHOP_SKIP_ENV_FILE = '1'
process.env.CLAPTRAPEDIA_DATABASE_DIR = '/Users/keogh/Sites/claptrapedia/database'
const stub = installStubAgents(store)

const { installExtract, stageZip } = await import('../extract/import.ts')
const lib = await import('../library.ts')
const { closeDb, getDb } = await import('../store/db.ts')
const src = await import('../research/sources.ts')
const cap = await import('../sources/captures.ts')
const find = await import('../research/find.ts')
const write = await import('../research/write.ts')
const drafts = await import('../research/drafts.ts')
const { gatherEvidence } = await import('../research/evidence.ts')
import type { ItemDraft } from '../../shared/draft.ts'

const WIKI = 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'
const LL = 'https://www.lootlemon.com/weapon/hellfire-bl1'
const FIRE = 'https://borderlands.fandom.com/wiki/Incendiary'
let hellfire = ''

before(() => {
  installExtract(stageZip(EXTRACT_ZIP))
  hellfire = lib.listRows({ q: 'hellfire', group: 'weapon/smg' })[0]!.id
  find.setPageCheck(async (url) => ({ ok: !url.includes('nope'), why: url.includes('nope') ? 'HTTP 404' : 'HTTP 200' }))
  find.setTalkCheck(async () => null)
  find.setCandidateSource(async () => [])
  write.deps.vocab = async () => TEST_VOCAB
  write.deps.published = async () => null
})

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

describe('Find pages', () => {
  test('stores the URLs the agent found and drops one that does not exist; no capture, no prose', async () => {
    stub.reply('find.json', { pages: [{ url: WIKI, why: 'wiki page' }, { url: LL, why: 'lootlemon page' }, { url: 'https://www.lootlemon.com/weapon/nope-bl1', why: 'made up' }] })
    const out = await find.findPages(hellfire)
    assert.deepEqual(out.stored.sort(), [WIKI, LL].sort())
    assert.equal(out.dropped.length, 1)
    assert.equal(cap.getCapture(WIKI), null, 'Find pages does not capture')
    assert.equal(drafts.getDraft(hellfire), null, 'Find pages does not write a draft')
  })

  test('a rejected URL stays rejected on a second run, and Restore puts it back', async () => {
    src.rejectSource(hellfire, LL)
    const out = await find.findPages(hellfire)
    assert.deepEqual(out.rejected, [LL])
    assert.ok(!src.activeUrls(hellfire).includes(LL))
    src.restoreSource(hellfire, LL)
    assert.ok(src.activeUrls(hellfire).includes(LL))
  })
})

describe('library pages', () => {
  test('Move to library takes a URL off the item and keeps the capture; an element can use it', () => {
    src.addSource(hellfire, FIRE, 'operator', [])
    cap.saveCapture({ url: FIRE, text: 'Incendiary\nBurns over time.\nDamage over time: 3 seconds', method: 'fetch', signal: null })
    src.moveToLibrary(hellfire, FIRE)
    assert.ok(!src.activeUrls(hellfire).includes(FIRE))
    const page = src.pageByUrl(FIRE)!
    src.linkPage(page.id, { kind: 'element', value: 'incendiary' })
    assert.ok(cap.getCapture(FIRE))
    assert.throws(() => src.linkPage(page.id, { kind: 'element', value: 'incendiary' }), /Element · incendiary already uses this page/)
    // Only the element uses it from here on, so the drafts below reach it through the element.
    src.unlink(src.linksOf(page.id).find((l) => l.target_kind === 'item')!.id)
  })

  test('Find pages links a URL that is in the library instead of storing it as an own page', async () => {
    const row = lib.findRow(hellfire)!
    const scopes = src.scopesOf(row, { kind: 'item', elements: [{ element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }], manufacturers: ['maliwan'] } as ItemDraft)
    assert.ok(scopes.some((s) => s.kind === 'element' && s.value === 'incendiary'))
    assert.ok(scopes.some((s) => s.kind === 'group' && s.value === 'weapon/smg'))
    assert.equal(src.addSource(hellfire, FIRE, 'agent', scopes), 'library')
    assert.ok(!src.activeUrls(hellfire).includes(FIRE))
  })

  test('a rejection on one item does not take the URL out of the library', () => {
    src.rejectSource(hellfire, FIRE)
    assert.ok(src.pageByUrl(FIRE))
    getDb().prepare('DELETE FROM sources WHERE url = ?').run(FIRE)
  })
})

const FACTS = {
  item_type_id: 'weapon',
  subtype_id: 'smg',
  character_id: 'lilith',
  dlc_id: null,
  plain: false,
  manufacturers: ['maliwan', 'not-a-brand'],
  rarities: ['legendary'],
  elements: [{ element_id: 'incendiary', multiplier_min: 4, multiplier_max: 4 }],
  roll: { level: 48, damage: 359, accuracy: 93.5, fire_rate: 12.5, magazine: 55, element_id: 'incendiary', multiplier: null, projectiles: null },
  stat_ranges: [{ card_stat_id: 'accuracy', value_min: 78.7, value_max: 93.5 }, { card_stat_id: 'damage', value_min: 1, value_max: 2 }],
  flavours: [{ kind: 'red', quote: "We don't need no water...", self: false }],
  prefixes: [{ name: 'Combustion' }],
  parts: [{ slot_id: 'accessory', part_id: 'acc5_Maliwan_HellFire', name: 'acc5_Maliwan_HellFire', required: true, modifiers: ['+14 Tech Level'] }],
  drops: { enemies: [], locations: [], missions: [], pools: ['smg'] },
  behaviour: ['Every shot ignites.'],
  quirks: [],
  flavour_evidence: [{ quote: "We don't need no water...", effect: 'every shot ignites', aside: 'The Roof Is on Fire' }],
  conflicts: [],
}

const PROSE = {
  summary: '  A Maliwan SMG that sets every target alight.  ',
  description: 'Each shot ignites what it hits, and the burns stack.',
  notes: 'This should be dropped because the evidence has no quirk.',
  changed: {},
  flavours: [{ quote: "We don't need no water...", summary: 'Every shot ignites the target.', description: null, notes: 'A nod to The Roof Is on Fire.' }],
  prefixes: [{ name: 'Combustion', summary: null }],
  parts: [{ part_id: 'acc5-maliwan-hellfire', summary: null }],
}

describe('the weapon draft', () => {
  test('a draft needs a captured page, its own or one from the library it gets', async () => {
    await assert.rejects(() => write.writeItemDraft(hellfire), /no captured page, of its own or from the library/)
  })

  test('the agent writes the draft; the app stores its sentences as returned, trimmed', async () => {
    cap.saveCapture({ url: WIKI, text: 'Hellfire\nManufacturer: Maliwan\nElement: Incendiary x4', method: 'fetch', signal: null })
    stub.reply('facts.json', FACTS)
    stub.reply('prose.json', PROSE)
    const out = await write.writeItemDraft(hellfire)
    const d = out.draft as ItemDraft
    assert.equal(d.summary, 'A Maliwan SMG that sets every target alight.')
    assert.equal(d.description, PROSE.description)
    assert.equal(d.notes, null, 'notes is empty when the evidence has no bug, quirk or exception')
    assert.equal(d.character_id, null, 'a weapon has no character')
    assert.deepEqual(d.manufacturers, ['maliwan'])
    assert.ok(d.conflicts.some((c) => /not-a-brand/.test(c)))
    assert.deepEqual(d.stat_ranges.map((s) => s.card_stat_id), ['accuracy'], 'damage is never a stat range')
    assert.equal(d.flavours[0]!.summary, 'Every shot ignites the target.')
    assert.deepEqual(d.references, [WIKI], 'a captured own page is a reference; a library page through an element is not')
    assert.deepEqual(d.aliases, ['HellFire'].filter(() => lib.findRow(hellfire)!.name !== 'HellFire'))
    assert.equal(drafts.getDraft(hellfire)!.model, 'claude-sonnet-5-5')
  })

  test('the draft includes the library page its element gets as evidence', () => {
    const ev = gatherEvidence(hellfire)
    assert.ok(ev.shared.some((s) => s.capture.url === FIRE))
    assert.ok(ev.own.every((c) => c.url !== FIRE))
  })

  test('the operator edits and approves; a new proposal cannot replace the approved revision', async () => {
    const rec = drafts.getDraft(hellfire)!
    drafts.editDraft(hellfire, { ...(rec.data as ItemDraft), summary: 'Edited before approval.' })
    const approved = drafts.approveDraft(hellfire)
    assert.equal(approved.status, 'approved')
    await assert.rejects(() => write.writeItemDraft(hellfire), drafts.DraftLocked)
  })

  test('Unapprove returns to the text from the approval click and drops an edit saved while approved', () => {
    const rec = drafts.getDraft(hellfire)!
    drafts.editDraft(hellfire, { ...(rec.data as ItemDraft), summary: 'Edited while approved.' })
    const back = drafts.unapproveDraft(hellfire)
    assert.equal((back.data as ItemDraft).summary, 'Edited before approval.')
    assert.equal(back.status, 'draft')
  })

  test('Write draft checks a Common-only rarity against the game files when the item has no LootLemon page', async () => {
    const smg = lib.listRows({ group: 'weapon/smg' }).find((r) => r.name === 'SMG')!
    const page = 'https://borderlands.fandom.com/wiki/SMG_(Borderlands)'
    src.addSource(smg.id, page, 'operator', [])
    cap.saveCapture({ url: page, text: 'SMG\nRarity: Common', method: 'fetch', signal: null })
    stub.reply('facts.json', { ...FACTS, rarities: ['common'] })
    stub.reply('prose.json', PROSE)
    const d = (await write.writeItemDraft(smg.id)).draft as ItemDraft
    assert.deepEqual(d.rarities, ['common', 'uncommon', 'rare', 'epic'])
    assert.ok(d.conflicts.some((c) => /^Rarity from the game files: The pages list Common/.test(c)))
    // Settled before the prose, so the prose agent writes from the stored rarities.
    const prompt = fs.readFileSync(path.join(stub.replies, 'prose.json.prompt'), 'utf8')
    assert.match(prompt, /"rarities":\["common","uncommon","rare","epic"\]/)
    assert.match(prompt, /RARITY: the rarities in FACTS are settled/)
  })

  test('the item page shows the rarities from the approved revision, else the working draft; none before a draft', () => {
    assert.deepEqual(lib.detail(hellfire)!.rarities, ['legendary'])
    const rec = drafts.getDraft(hellfire)!
    drafts.approveDraft(hellfire)
    drafts.editDraft(hellfire, { ...(rec.data as ItemDraft), rarities: ['rare'] })
    assert.deepEqual(lib.detail(hellfire)!.rarities, ['legendary'], 'an edit after approval does not change the badge')
    drafts.unapproveDraft(hellfire)
    const other = lib.listRows({ group: 'weapon/sniper-rifle' })[0]!.id
    assert.deepEqual(lib.detail(other)!.rarities, [])
  })

  test('the draft survives a restart', () => {
    closeDb()
    assert.equal((drafts.getDraft(hellfire)!.data as ItemDraft).summary, 'Edited before approval.')
  })

  test('a class mod or an artifact needs a character and no subtype; a shield has no tech rating', () => {
    const row = lib.findRow(hellfire)!
    const classMod = write.cleanItemFacts({ ...FACTS, item_type_id: 'class-mod', subtype_id: 'smg', character_id: 'lilith', manufacturers: ['dahl', 'maliwan'], skills: [{ skill_id: 'mind-games', points: 6 }] }, { ...row, itemType: 'class-mod', subtype: null, characterId: 'lilith' }, TEST_VOCAB)
    assert.equal(classMod.subtype_id, null)
    assert.equal(classMod.character_id, 'lilith')
    assert.equal(classMod.roll, null, 'a class mod has no roll')
    assert.deepEqual(classMod.skills, [{ skill_id: 'mind-games', points: 6 }], 'points may sit above the skill maximum')
    const artifact = write.cleanItemFacts({ ...FACTS, item_type_id: 'artifact', manufacturers: [], action_skill_id: 'phasewalk' }, { ...row, itemType: 'artifact', subtype: null, characterId: 'lilith' }, TEST_VOCAB)
    assert.equal(artifact.action_skill_id, 'phasewalk')
    assert.deepEqual(artifact.manufacturers, [])
    const shield = write.cleanItemFacts({ ...FACTS, item_type_id: 'shield', subtype_id: 'healing', elements: [{ element_id: 'shock', multiplier_min: 2, multiplier_max: 3 }] }, { ...row, itemType: 'shield', subtype: null }, TEST_VOCAB)
    assert.equal(shield.subtype_id, 'healing')
    assert.equal(shield.elements[0]!.multiplier_min, null)
    const noSub = write.cleanItemFacts({ ...FACTS, item_type_id: 'grenade-mod', subtype_id: null }, { ...row, itemType: 'grenade-mod', subtype: null }, TEST_VOCAB)
    assert.ok(noSub.conflicts.some((c) => /needs a subtype/.test(c)))
  })
})
