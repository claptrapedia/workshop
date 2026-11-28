import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { zipSync, strToU8 } from 'fflate'

const home = mkdtempSync(path.join(tmpdir(), 'workshop-test-'))
process.env.WORKSHOP_HOME = home

const ZIP = '/Users/keogh/Sites/claptrapedia/extractions/borderlands1e/extract-20261110-124546-348467.zip'

const { classify, familyLabel } = await import('./classify.ts')
const { decideDrops } = await import('./dedupe.ts')
const { importExtract, storeIsReady } = await import('./extract.ts')
const { candidateDetail, groups, listCandidates, removeCandidate, restoreCandidate, saveImage, scopeCandidates, summarize } = await import('./library.ts')
const { getDb } = await import('./db.ts')
const { dataDir, imgDir } = await import('./paths.ts')
const { acceptsReset, confirmSnapshot, exportSnapshot, resetStore, stageSnapshot } = await import('./snapshot.ts')
const { agentLaunch, askAgent, getAgent, setAgent, taskLaunch } = await import('./agent.ts')
const {
  addSource,
  allowingEveryItem,
  approveDraft,
  clearStaleFindAttention,
  fetchItemSource,
  findPages,
  rejectSource,
  researchView,
  restoreSource,
  saveDraft,
  shareSource,
  unapproveDraft,
  visibleSources,
  writeDraft,
} = await import('./research.ts')
const { captureText, fetchSource, listSources, lootlemonFact, storePageCapture, wikiFact } = await import('./sources.ts')
const { applyLocally, exportMigration, migrationView, queueMigration, testMigration } = await import('./migrate.ts')
const { cancelRun, pauseRun, resumeIfNeeded, resumeRun, runView, setRefetch, setRunIO, startRun } = await import('./runs.ts')
const { exportLabel } = await import('../client/export-label.ts')

type Member = {
  id: string
  nameKey: string
  className: string
  path: string
  origin: string
  groupKind: string
  hasObject: boolean
}

const enemy = (id: string, path: string, extra: Partial<Member> = {}): Member => ({
  id,
  nameKey: 'bone head',
  className: 'AIPawnBalanceDefinition',
  path,
  origin: '',
  groupKind: 'enemy',
  hasObject: true,
  ...extra,
})

test('classification follows the package and the title', () => {
  assert.equal(dataDir, path.join(home, '.data'))
  assert.deepEqual(
    classify({
      className: 'WeaponNamePartDefinition',
      path: 'gd_weap_patrol_smg.Title.TitleM_Maliwan1_HellFire',
      category: 'equipment_name',
      name: 'HellFire',
    }),
    { groupKind: 'weapon', itemType: 'weapon', subtype: 'smg', characterId: null },
  )
  assert.equal(
    classify({
      className: 'WeaponNamePartDefinition',
      path: 'gd_weap_machine_pistol.Title.Title_Something',
      category: 'equipment_name',
      name: 'Repeater',
    }).subtype,
    'repeater-pistol',
  )
  assert.equal(
    classify({
      className: 'WeaponNamePartDefinition',
      path: 'gd_weap_support_machinegun.Title.TitleU_SupportMG_Example',
      category: 'equipment_name',
      name: 'Rifle',
    }).subtype,
    'combat-rifle',
  )
  assert.equal(
    classify({
      className: 'WeaponNamePartDefinition',
      path: 'gd_weap_grenade_launcher.Title.TitleM_Atlas1_Leviathan',
      category: 'equipment_name',
      name: 'Leviathan',
    }).subtype,
    'rocket-launcher',
  )
  assert.equal(
    classify({
      className: 'WeaponNamePartDefinition',
      path: 'dlc3_gd_weap_uniqueparts.TitleP.TitleP_Atlas_Aries',
      category: 'equipment_name',
      name: 'Aries',
    }).subtype,
    null,
  )
  assert.equal(
    classify({
      className: 'ItemNamePartDefinition',
      path: 'gd_shields.Title.Title_Hyperion1_Rose',
      category: 'equipment_name',
      name: 'Rose',
    }).groupKind,
    'shield',
  )
  assert.equal(
    classify({
      className: 'ItemNamePartDefinition',
      path: 'gd_tunercuffs.Title.Title_Sticky',
      category: 'equipment_name',
      name: 'Sticky',
    }).subtype,
    'sticky',
  )
  assert.equal(
    classify({
      className: 'ItemDefinition',
      path: 'gd_ElementalUpgrade.Brick.Corrosive_Level_1',
      category: 'item',
      name: 'Elemental Artifact',
    }).characterId,
    'brick',
  )
  assert.equal(
    classify({
      className: 'PlayerClassDefinition',
      path: 'gd_lilith.Character.CharacterClass_Lilith',
      category: 'character_class',
      name: '',
    }).characterId,
    'lilith',
  )
  assert.equal(
    classify({
      className: 'ItemNamePartDefinition',
      path: 'gd_CommandDecks.Prefix.Prefix_Lilith_Catalyst',
      category: 'equipment_name',
      name: 'Catalyst',
    }).characterId,
    'lilith',
  )
  assert.equal(
    classify({
      className: 'ItemNamePartDefinition',
      path: 'gd_CommandDecks.Prefix.Prefix_Loyalty_Atlas_Champion',
      category: 'equipment_name',
      name: 'Champion',
    }).characterId,
    'roland',
  )
  assert.equal(
    classify({
      className: 'ItemNamePartDefinition',
      path: 'gd_CommandDecks.Title.Title_ComDeckLilith',
      category: 'equipment_name',
      name: 'Class Mod',
    }).groupKind,
    'equipment_name',
  )
  assert.equal(
    familyLabel('gd_Balance_Enemies_Humans.Bandits.Named.Pawn_Balance_Bonehead', 'enemy'),
    'Bandits',
  )
})

test('duplicate pass drops a nameless object and a dlc copy, and keeps two real guns', () => {
  const bone = decideDrops([
    enemy('base', 'gd_balance.bandits.named.pawn_balance_bonehead'),
    enemy('loc', 'gd_balance.bandits.pawn_balance_boss_captain1', { hasObject: false }),
    enemy('dome', 'dlc2_gd_balance.bandits.named.dlc2_pawn_balance_bonehead', { origin: 'dlc2' }),
  ])
  assert.deepEqual(
    bone.map((drop) => drop.id).sort(),
    ['dome', 'loc'],
  )
  const guns = decideDrops([
    enemy('crux', 'gd_weap_assault_shotgun.title.titlem_sands1_crux', {
      nameKey: 'crux',
      className: 'WeaponNamePartDefinition',
      groupKind: 'weapon',
    }),
    enemy('plague', 'gd_weap_assault_shotgun.title.titlem_maliwan1_plague', {
      nameKey: 'crux',
      className: 'WeaponNamePartDefinition',
      groupKind: 'weapon',
    }),
  ])
  assert.equal(guns.length, 0)
  const onlyLoc = decideDrops([
    enemy('a', 'gd.crabs.pawn_balance_king', { hasObject: false, nameKey: 'king crab' }),
    enemy('b', 'gd.crabs.pawn_balance_king_2', { hasObject: false, nameKey: 'king crab' }),
  ])
  assert.equal(onlyLoc.length, 0)
  const eridian = decideDrops([
    enemy('base', 'gd_weap_alien_rifle.title.title_fireball', {
      nameKey: 'fireball',
      className: 'WeaponNamePartDefinition',
      groupKind: 'weapon',
    }),
    enemy('knoxx', 'dlc3_gd_weap.title.dlc3_title_fireball', {
      nameKey: 'fireball',
      className: 'WeaponNamePartDefinition',
      groupKind: 'weapon',
      origin: 'dlc3',
    }),
  ])
  assert.deepEqual(
    eridian.map((drop) => drop.id),
    ['knoxx'],
  )
})

test('the capture import builds the working set', { timeout: 180_000 }, () => {
  assert.ok(existsSync(ZIP), `Missing capture zip at ${ZIP}`)
  const summary = importExtract(ZIP)
  assert.equal(summary.candidates, 1037)
  assert.equal(summary.weapons, 164)
  assert.equal(summary.smgs, 14)
  assert.equal(summary.enemies, 254)
  assert.equal(summary.artifacts, 16)
  assert.equal(summary.shields, 42)
  assert.equal(summary.grenadeMods, 11)
  assert.equal(summary.classMods, 46)
  assert.equal(summary.missions, 226)
  assert.equal(summary.locations, 77)
  assert.equal(summary.maps, 69)
  assert.equal(count(`c.group_kind = 'enemy' AND lower(c.family_label) = 'bandits'`), 27)
  assert.equal(count(`trim(c.name) = ''`), 0)
  assert.equal(nameWhere(`c.path LIKE '%titlem_maliwan1_plague'`), 'The Plague')
  assert.equal(nameWhere(`c.path LIKE '%titlem_hyperion1_executioner'`), 'Executioner')
  assert.equal(nameWhere(`c.path LIKE '%title_damage1_driver'`), 'Driver')
  assert.equal(nameWhere(`c.path LIKE '%adrenaline_lilith'`), 'Adrenaline - Lilith')
  assert.equal(nameWhere(`c.path LIKE '%titlem_sands1_crux'`), 'Crux')
  assert.equal(nameWhere(`c.path LIKE '%lilith.shock_level_1'`), 'Shock')
  assert.equal(nameWhere(`c.path LIKE '%brick.corrosive_level_1'`), 'Corrosive')
  assert.equal(count(`c.path LIKE '%pawn_balance_bonehead' AND c.path NOT LIKE '%dlc2%'`), 1)
  assert.equal(removedWhere(`c.path LIKE '%dlc2_pawn_balance_bonehead'`), 1)
  assert.equal(removedWhere(`c.path LIKE '%pawn_balance_boss_captain1'`), 1)
  assert.equal(characterWhere(`c.path LIKE '%prefix_brick_berserker'`), 'brick')
  assert.equal(characterWhere(`c.path LIKE '%prefix_loyalty_torgue_badass'`), 'brick')
  assert.equal(characterWhere(`c.path LIKE '%prefix_lilith_catalyst'`), 'lilith')
  assert.equal(nameWhere(`c.path LIKE '%prefix_lilith_catalyst'`), 'Catalyst')
  assert.equal(removedWhere(`c.path LIKE '%title_comdecklilith'`), 1)
  const hellfire = listCandidates({ group: 'weapon/smg', q: 'hellfire', missing: false, removed: false })
  assert.equal(hellfire.total, 1)
  const brick = listCandidates({ group: 'artifact/brick', q: '', missing: false, removed: false })
  assert.equal(brick.total, 4)
  assert.ok(brick.rows.every((row) => !/level\s+\d/i.test(row.name)))
  const cobras = listCandidates({ group: 'weapon', q: 'cobra', missing: false, removed: false })
  assert.equal(cobras.total, 2)
  assert.ok(cobras.rows.every((row) => row.duplicateCount === 1))
  const detail = candidateDetail(idWhere(`c.path LIKE '%titlem_sands1_crux'`))
  assert.ok(detail)
  assert.equal(detail.duplicates.length, 0)
})

test('a removal and a restore both survive another upload of the same zip', { timeout: 300_000 }, () => {
  const crux = idWhere(`c.path LIKE '%titlem_sands1_crux'`)
  const catalyst = idWhere(`c.path LIKE '%prefix_lilith_catalyst'`)
  getDb()
    .prepare(
      `INSERT INTO corrections (candidate_id, removed, dedupe_reason) VALUES (?, 1, ?)
       ON CONFLICT(candidate_id) DO UPDATE SET removed = 1, dedupe_reason = excluded.dedupe_reason`,
    )
    .run(catalyst, 'Prefix or leftover title. Not its own item.')
  removeCandidate(crux)
  importExtract(ZIP)
  assert.equal(removedWhere(`c.path LIKE '%titlem_sands1_crux'`), 1)
  assert.equal(removedWhere(`c.path LIKE '%prefix_lilith_catalyst'`), 0)
  assert.equal(summarize().classMods, 46)
  restoreCandidate(crux)
  const dome = idWhere(`c.path LIKE '%dlc2_pawn_balance_bonehead'`, false)
  restoreCandidate(dome)
  importExtract(ZIP)
  assert.equal(removedWhere(`c.path LIKE '%titlem_sands1_crux'`), 0)
  assert.equal(removedWhere(`c.path LIKE '%dlc2_pawn_balance_bonehead'`), 0)
  assert.equal(summarize().candidates, 1038)
})

test('a snapshot that fails its check leaves the store, and confirm replaces it', () => {
  const before = count('1 = 1')
  const junk = path.join(home, 'not-a-snapshot.zip')
  writeFileSync(junk, zipSync({ 'readme.txt': strToU8('no') }))
  assert.throws(() => stageSnapshot(junk), /snapshot|workshop|zip/i)
  assert.equal(count('1 = 1'), before)

  const zip = exportSnapshot()
  const crux = idWhere(`c.path LIKE '%titlem_sands1_crux'`)
  getDb().prepare(`UPDATE candidates SET name = 'Nope' WHERE id = ?`).run(crux)
  const staged = stageSnapshot(zip)
  confirmSnapshot(staged.token)
  assert.equal(nameWhere(`c.path LIKE '%titlem_sands1_crux'`), 'Crux')
})

test('reset ignores anything except CONFIRM and then deletes only the workshop store', () => {
  assert.equal(acceptsReset('confirm'), false)
  assert.equal(acceptsReset('CONFIRM'), true)
  assert.equal(storeIsReady(), true)
  const card = path.join(imgDir, 'borderlands/weapons/hellfire.png')
  assert.equal(existsSync(card), true)
  resetStore()
  assert.equal(existsSync(path.join(dataDir, 'extract/manifest.json')), false)
  assert.equal(storeIsReady(), false)
  assert.equal(existsSync(card), true)
})

test('the header agent defaults to Claude Code and is remembered', () => {
  assert.equal(getAgent(), 'claude')
  assert.equal(setAgent('codex'), 'codex')
  assert.equal(getAgent(), 'codex')
  assert.equal(setAgent('claude'), 'claude')
  assert.throws(() => setAgent('gpt'), /Claude Code or Codex/)
})

test('each CLI is asked for its medium model and that model only', () => {
  const claude = agentLaunch('claude', 'claude-sonnet-5-5')
  assert.equal(claude.command, 'claude')
  assert.equal(flag(claude.args, '--model'), 'claude-sonnet-5-5')
  assert.equal(flag(claude.args, '--effort'), 'medium')
  assert.equal(flag(claude.args, '--output-format'), 'json')
  assert.equal(claude.args.at(-1), 'Reply with exactly this sentence and nothing else: workshop agent ok')

  const fallback = agentLaunch('claude', 'sonnet')
  assert.equal(flag(fallback.args, '--model'), 'sonnet')
  assert.equal(flag(fallback.args, '--effort'), 'medium')

  const codex = agentLaunch('codex', 'gpt-6.2-sol')
  assert.equal(codex.command, 'codex')
  assert.equal(codex.args[0], 'exec')
  assert.equal(flag(codex.args, '-m'), 'gpt-6.2-sol')
  assert.ok(codex.args.includes('model_reasoning_effort="medium"'))
  assert.equal(codex.args.at(-1), 'Reply with exactly this sentence and nothing else: workshop agent ok')
})

test('a Claude reply records the model that ran', async () => {
  const seen: string[] = []
  const result = await askAgent('claude', async (agent, model) => {
    seen.push(`${agent}:${model}`)
    return JSON.stringify({
      is_error: false,
      result: '  workshop agent ok  ',
      modelUsage: { 'claude-sonnet-5-5': { canonicalModel: 'claude-sonnet-5-5' } },
    })
  })
  assert.deepEqual(seen, ['claude:claude-sonnet-5-5'])
  assert.deepEqual(result, { model: 'claude-sonnet-5-5', reply: 'workshop agent ok' })
})

test('a rejected Claude model retries Sonnet on Claude and does not call Codex', async () => {
  const seen: string[] = []
  const result = await askAgent('claude', async (agent, model) => {
    seen.push(`${agent}:${model}`)
    if (model !== 'sonnet') throw new Error('Unknown model: claude-sonnet-5-5')
    return JSON.stringify({ is_error: false, result: 'workshop agent ok', model: 'claude-sonnet-5-5' })
  })
  assert.deepEqual(seen, ['claude:claude-sonnet-5-5', 'claude:sonnet'])
  assert.deepEqual(result, { model: 'claude-sonnet-5-5', reply: 'workshop agent ok' })

  await assert.rejects(
    askAgent('claude', async () => {
      throw new Error('rate limit')
    }),
    /rate limit/,
  )
  await assert.rejects(
    askAgent('claude', async () => JSON.stringify({ is_error: true, result: 'Claude returned an error.' })),
    /Claude returned an error/,
  )
})

test('a Codex reply records the model, and a Codex failure stays on Codex', async () => {
  const result = await askAgent(
    'codex',
    async () =>
      [
        'not json',
        JSON.stringify({ type: 'thread.started', thread_id: 'x' }),
        JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'workshop agent ok' } }),
        JSON.stringify({ type: 'turn.completed' }),
      ].join('\n'),
  )
  assert.deepEqual(result, { model: 'gpt-6.2-sol', reply: 'workshop agent ok' })

  let calls = 0
  await assert.rejects(
    askAgent('codex', async (_agent, model) => {
      calls += 1
      throw new Error(`unknown model ${model}`)
    }),
    /unknown model gpt-6.2-sol/,
  )
  assert.equal(calls, 1)
  await assert.rejects(
    askAgent('codex', async () => JSON.stringify({ type: 'error', message: 'Codex refused the prompt.' })),
    /Codex refused the prompt/,
  )
})

const WIKITEXT = `{{infobox weapon
|manufacturer = Maliwan
|type   = Submachine Gun
|element       = Incendiary
|damage_low    = 20
|damage_high   = 359
}}`

const RENDERED = `Support
BORDERLANDS 1
Hellfire
Weapon Type
SMG
Manufacturer
Maliwan
Every shot creates an extra Fire Explosion that deals 60% Damage and has a 100% chance to ignite the enemy.
Body_1
Twisted
Thumper
Maliwan_1
We value your privacy
This farming guide is not part of the capture.
`

test('the source proof lists the two fixed Hellfire pages', () => {
  const rows = listSources()
  assert.deepEqual(
    rows.map((row) => [row.id, row.site, row.url, row.fact]),
    [
      ['proof-wiki-hellfire', 'wiki', 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)', null],
      ['proof-lootlemon-hellfire', 'lootlemon', 'https://www.lootlemon.com/weapon/hellfire-bl1', null],
    ],
  )
})

test('a wiki fetch stores the parse, the revision, and one infobox fact', async () => {
  assert.equal(wikiFact(WIKITEXT), 'Maliwan Incendiary Submachine Gun, damage 20–359')
  assert.throws(() => wikiFact('no infobox'), /no weapon fact/)
  const urls: string[] = []
  const row = await fetchSource('proof-wiki-hellfire', {
    wiki: async (url) => {
      urls.push(url)
      if (url.includes('action=parse')) return { parse: { wikitext: { '*': WIKITEXT } } }
      return { query: { pages: { '1': { revisions: [{ revid: 541461, timestamp: '2026-01-06T03:09:57Z' }] } } } }
    },
  })
  assert.ok(urls.every((url) => url.startsWith('https://borderlands.fandom.com/api.php?')))
  assert.equal(row.fact, 'Maliwan Incendiary Submachine Gun, damage 20–359')
  assert.equal(row.via, 'fetch')
  assert.equal(row.signal?.revisionId, 541461)
  assert.equal(row.signal?.revisedAt, '2026-01-06T03:09:57Z')
  assert.match(captureText(row.id), /manufacturer = Maliwan/)

  const failed = await fetchSource('proof-wiki-hellfire', {
    wiki: async () => {
      throw new Error('Wiki request failed (403).')
    },
  })
  assert.match(failed.error ?? '', /403/)
  assert.equal(failed.via, 'fetch')
  assert.match(captureText(row.id), /manufacturer = Maliwan/)

  const stored = await storePageCapture(
    'src-health-gate',
    'wiki',
    'https://borderlands.fandom.com/wiki/Health_gate',
    {
      wiki: async (url) => {
        const target = decodeURIComponent(url)
        if (target.includes('action=parse') && target.includes('Health_gate')) {
          return { parse: { wikitext: { '*': '#REDIRECT [[Health#Health gating]]' } } }
        }
        if (target.includes('action=parse')) {
          return {
            parse: {
              wikitext: {
                '*': '== Other ==\nIgnore this.\n== Health gating ==\nThe gate stops healing below a threshold.\n== Later ==\nNo.',
              },
            },
          }
        }
        return { query: { pages: { '1': { revisions: [{ revid: 12, timestamp: '2026-02-02T00:00:00Z' }] } } } }
      },
    },
  )
  assert.match(captureText('src-health-gate'), /The gate stops healing/)
  assert.doesNotMatch(captureText('src-health-gate'), /#REDIRECT|Ignore this/)
  assert.equal(stored.fact, 'Health · Health gating')
  assert.equal(stored.signal.revisionId, 12)
})

test('a LootLemon fetch stores the rendered parts and ignores the page shell', async () => {
  assert.equal(lootlemonFact(RENDERED), 'Maliwan SMG · Body_1, Twisted, Thumper, Maliwan_1 · fire explosion 60%')
  assert.throws(() => lootlemonFact('<html></html>'), /no part names or card numbers/)
  const row = await fetchSource('proof-lootlemon-hellfire', {
    page: async (url) => {
      assert.equal(url, 'https://www.lootlemon.com/weapon/hellfire-bl1')
      return { text: RENDERED, etag: null, lastModified: 'Tue, 24 Nov 2026 09:25:51 GMT' }
    },
  })
  assert.equal(row.fact, 'Maliwan SMG · Body_1, Twisted, Thumper, Maliwan_1 · fire explosion 60%')
  assert.equal(row.signal?.lastModified, 'Tue, 24 Nov 2026 09:25:51 GMT')
  assert.equal(row.signal?.factHash?.length, 64)
  const stored = captureText(row.id)
  assert.match(stored, /Body_1/)
  assert.match(stored, /Twisted/)
  assert.doesNotMatch(stored, /farming guide/)

  const blocked = await fetchSource('proof-lootlemon-hellfire', {
    page: async () => ({ text: 'Just a moment. Verify you are human.', etag: null, lastModified: null }),
  })
  assert.match(blocked.error ?? '', /Open is the way through/)
  assert.match(captureText(row.id), /Body_1/)

  const empty = await fetchSource('proof-lootlemon-hellfire', {
    page: async () => ({ text: '<html></html>', etag: null, lastModified: null }),
  })
  assert.match(empty.error ?? '', /no Hellfire article/)
  assert.match(captureText(row.id), /Body_1/)
  await assert.rejects(fetchSource('missing'), /Unknown source/)

  const clipper = await storePageCapture(
    'src-clipper',
    'lootlemon',
    'https://www.lootlemon.com/weapon/the-clipper-bl1',
    {
      page: async () => ({
        text: 'Support\nBORDERLANDS 1\nThe Clipper\nWeapon Type\nRepeater Pistol\nBody_1\nBarrel_2\nWe value your privacy',
        etag: null,
        lastModified: null,
      }),
    },
    'The Clipper',
  )
  assert.match(clipper.fact, /Body_1/)
  assert.match(captureText('src-clipper'), /The Clipper/)
  assert.doesNotMatch(captureText('src-clipper'), /privacy/)
  await assert.rejects(
    storePageCapture('src-clipper', 'lootlemon', 'https://www.lootlemon.com/weapon/the-clipper-bl1', {
      page: async () => ({ text: RENDERED, etag: null, lastModified: null }),
    }, 'The Clipper'),
    /no The Clipper article/,
  )
  const shield = await storePageCapture(
    'src-healing-shield',
    'lootlemon',
    'https://www.lootlemon.com/shield/healing-shield-bl1',
    {
      page: async () => ({
        text: 'Support\nBORDERLANDS 1\nHealing Shield\nCapacity\n478\nWe value your privacy',
        etag: null,
        lastModified: null,
      }),
    },
    'Healing Shield',
  )
  assert.equal(shield.fact, 'Healing Shield')
})

test('a page search may use the web and a draft may not', () => {
  const search = taskLaunch('claude', 'claude-sonnet-5-5', 'find hellfire', 'search')
  assert.equal(flag(search.args, '--model'), 'claude-sonnet-5-5')
  assert.equal(flag(search.args, '--effort'), 'medium')
  assert.equal(flag(search.args, '--tools'), 'WebSearch,WebFetch')
  assert.equal(flag(search.args, '--allowedTools'), 'WebSearch,WebFetch')
  assert.equal(flag(search.args, '--permission-mode'), 'dontAsk')
  assert.equal(flag(search.args, '--permission-prompts'), 'none')
  assert.equal(search.args.at(-1), 'find hellfire')

  const draft = taskLaunch('claude', 'claude-sonnet-5-5', 'write hellfire', 'draft')
  assert.ok(draft.args.includes('--tools='))
  assert.equal(draft.args.at(-1), 'write hellfire')
  assert.equal(flag(draft.args, '--effort'), 'medium')

  const codex = taskLaunch('codex', 'gpt-6.2-sol', 'find hellfire', 'search')
  assert.equal(flag(codex.args, '-m'), 'gpt-6.2-sol')
  assert.ok(codex.args.includes('read-only'))
  assert.equal(codex.args.at(-1), 'find hellfire')
})

test('Hellfire pages can be stored, shared, drafted, and unapproved', { timeout: 180_000 }, async () => {
  importExtract(ZIP)
  const hellfire = idWhere(`c.path LIKE '%titlem_maliwan1_hellfire'`)
  const crux = idWhere(`c.path LIKE '%titlem_sands1_crux'`)
  const foundReply = async () => ({
    model: 'claude-sonnet-5-5',
    reply: JSON.stringify({
      wiki: 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)',
      lootlemon: 'https://www.lootlemon.com/weapon/hellfire-bl1',
    }),
  })

  await assert.rejects(
    findPages(crux, async () => {
      throw new Error('should not ask')
    }),
    /only on Hellfire/,
  )
  await assert.rejects(
    findPages(hellfire, async () => ({
      model: 'claude-sonnet-5-5',
      reply: '{"wiki":"https://example.com/wiki/Hellfire","lootlemon":null}',
    })),
    /did not find a useful page/,
  )
  assert.equal(researchView(hellfire).sources.length, 0)
  assert.equal(researchView(hellfire).draft, null)

  const found = await findPages(hellfire, foundReply)
  assert.deepEqual(
    found.sources.map((row) => row.url).sort(),
    [
      'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)',
      'https://www.lootlemon.com/weapon/hellfire-bl1',
    ].sort(),
  )
  assert.ok(found.sources.every((row) => row.via === null && !row.rejected))
  assert.equal(found.draft, null)
  const wiki = found.sources.find((row) => row.site === 'wiki')
  const loot = found.sources.find((row) => row.site === 'lootlemon')
  assert.ok(wiki && loot)
  assert.throws(() => captureText(wiki.id), /No capture stored/)

  const rejected = rejectSource(loot.id)
  assert.equal(rejected.sources.find((row) => row.id === loot.id)?.rejected, true)
  const again = await findPages(hellfire, foundReply)
  assert.equal(again.sources.filter((row) => row.url === loot.url).length, 1)
  assert.equal(again.sources.find((row) => row.url === loot.url)?.rejected, true)
  const restored = restoreSource(loot.id)
  assert.equal(restored.sources.find((row) => row.id === loot.id)?.rejected, false)

  assert.throws(() => addSource(hellfire, 'https://example.com/hellfire'), /Borderlands Wiki/)
  const fireUrl = 'https://borderlands.fandom.com/wiki/Incendiary'
  const added = addSource(hellfire, fireUrl)
  const fire = added.sources.find((row) => row.url === fireUrl)
  assert.ok(fire)
  const fetchedFire = await fetchItemSource(fire.id, { wiki: wikiPages('Incendiary is the fire element.') })
  assert.match(captureText(fire.id), /fire element/)
  assert.equal(fetchedFire.sources.find((row) => row.id === fire.id)?.fact, 'Incendiary')
  assert.throws(() => shareSource(fire.id, 'element', 'corrosive'), /scope this weapon matches/)
  const shared = shareSource(fire.id, 'element', 'incendiary')
  assert.equal(shared.sources.some((row) => row.url === fireUrl), false)
  assert.equal(shared.shared.find((row) => row.url === fireUrl)?.scope?.value, 'incendiary')
  assert.match(captureText(fire.id), /fire element/)

  const leftShared = await findPages(hellfire, async () => ({
    model: 'claude-sonnet-5-5',
    reply: JSON.stringify({ wiki: fireUrl, lootlemon: loot.url }),
  }))
  assert.equal(leftShared.sources.some((row) => row.url === fireUrl), false)
  assert.equal(leftShared.shared.some((row) => row.url === fireUrl), true)

  let asked = 0
  await assert.rejects(
    writeDraft(hellfire, async () => {
      asked += 1
      return { model: 'claude-sonnet-5-5', reply: '{}' }
    }),
    /saved page/,
  )
  assert.equal(asked, 0)

  const fetchedWiki = await fetchItemSource(wiki.id, { wiki: wikiPages(WIKITEXT) })
  assert.equal(fetchedWiki.canWrite, true)
  assert.equal(fetchedWiki.sources.find((row) => row.id === wiki.id)?.fact, 'Maliwan Incendiary Submachine Gun, damage 20–359')
  await assert.rejects(
    writeDraft(hellfire, async () => ({ model: 'claude-sonnet-5-5', reply: '{}' })),
    /empty draft/,
  )

  const summary = 'Hellfire is a Maliwan submachine gun that sets targets alight.'
  const notes = 'A target that is already burning can ignore the next burst.'
  let prompt = ''
  const drafted = await writeDraft(hellfire, async (_purpose, text) => {
    prompt = text
    return {
      model: 'claude-sonnet-5-5',
      reply: JSON.stringify({
        summary,
        description: 'The fire burst is part of the shot. It favours heat over a large magazine.',
        notes,
        manufacturer: 'Maliwan',
        element: 'Incendiary',
        rarity: '',
        damage: '20–359',
      }),
    }
  })
  assert.match(prompt, /British spelling/)
  assert.match(prompt, /Leave notes empty/)
  assert.match(prompt, /manufacturer = Maliwan/)
  assert.match(prompt, /fire element/)
  assert.match(prompt, /shared as element incendiary/)
  assert.doesNotMatch(prompt, /lootlemon\.com\/weapon\/hellfire-bl1/)
  assert.equal(drafted.draft?.summary, summary)
  assert.equal(drafted.draft?.notes, notes)
  assert.equal(drafted.draft?.model, 'claude-sonnet-5-5')
  assert.equal(drafted.draft?.approved, false)

  const approved = approveDraft(hellfire)
  assert.equal(approved.draft?.approved, true)
  await assert.rejects(
    writeDraft(hellfire, async () => {
      throw new Error('agent was called')
    }),
    /will not replace it/,
  )
  assert.equal(researchView(hellfire).draft?.summary, summary)

  const edited = saveDraft(hellfire, { summary: 'Edited while approved.' })
  assert.equal(edited.draft?.summary, 'Edited while approved.')
  assert.equal(edited.draft?.approved, true)
  const withdrawn = unapproveDraft(hellfire)
  assert.equal(withdrawn.draft?.summary, summary)
  assert.equal(withdrawn.draft?.notes, notes)
  assert.equal(withdrawn.draft?.approved, false)
  assert.equal(researchView(hellfire).draft?.summary, summary)
})

test('an approved Hellfire migration is tested on 5433 and exported without touching 5432', async () => {
  const realMigrations = '/Users/keogh/Sites/claptrapedia/database/db/migrations'
  const before = readdirSync(realMigrations).sort()
  const databaseDir = mkdtempSync(path.join(tmpdir(), 'workshop-db-'))
  const siteDir = mkdtempSync(path.join(tmpdir(), 'workshop-site-'))
  const migrationsDir = path.join(databaseDir, 'db', 'migrations')
  mkdirSync(path.join(databaseDir, 'node_modules', '.bin'), { recursive: true })
  mkdirSync(migrationsDir, { recursive: true })
  writeFileSync(path.join(databaseDir, 'db', 'schema.sql'), '-- schema\n')
  writeFileSync(path.join(migrationsDir, '20261125142612_DATA_base.sql'), '-- migrate:up\n\n-- migrate:down\n')
  writeFileSync(path.join(databaseDir, 'node_modules', '.bin', 'dbmate'), '')
  mkdirSync(path.join(databaseDir, 'scripts'), { recursive: true })
  writeFileSync(path.join(databaseDir, 'scripts', 'migrate.js'), '')
  process.env.CLAPTRAPEDIA_DATABASE_DIR = databaseDir
  process.env.CLAPTRAPEDIA_SITE_DIR = siteDir
  process.env.CLAPTRAPEDIA_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5432/claptrapedia'
  process.env.CLAPTRAPEDIA_TEST_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5433/claptrapedia'

  const hellfire = idWhere(`c.path LIKE '%titlem_maliwan1_hellfire'`)
  const crux = idWhere(`c.path LIKE '%titlem_sands1_crux'`)
  const summary = 'Hellfire is a Maliwan submachine gun that sets targets alight.'
  const description = "It's the fire gun."
  const notes = 'A target that is already burning can ignore the next burst.'
  const wiki = 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'
  const empty = {
    item: null,
    manufacturerId: 'maliwan',
    elementId: 'incendiary',
    rarityId: 'legendary',
    subtypeId: 'smg',
    manufacturers: [] as string[],
    elements: [] as string[],
    rarities: [] as string[],
    references: [] as string[],
    imagePath: null as string | null,
  }

  assert.throws(() => migrationView(crux), /only on Hellfire/)
  assert.throws(() => migrationView(hellfire), /Approve the draft/)
  saveDraft(hellfire, { summary, description, notes, manufacturer: 'Maliwan', element: 'Incendiary', rarity: 'Legendary', damage: '20–359' })
  approveDraft(hellfire)
  saveDraft(hellfire, { summary: 'one\ntwo' })
  assert.throws(() => migrationView(hellfire, { catalogue: empty }), /one line/)
  saveDraft(hellfire, { summary: '   ' })
  assert.throws(() => migrationView(hellfire, { catalogue: empty }), /one-line summary/)
  saveDraft(hellfire, { summary })

  const loot = researchView(hellfire).sources.find((row) => row.site === 'lootlemon')
  assert.ok(loot)
  rejectSource(loot.id)
  assert.doesNotMatch(migrationView(hellfire, { catalogue: empty }).sql, /lootlemon/)
  restoreSource(loot.id)

  const preview = migrationView(hellfire, { catalogue: empty })
  assert.equal(preview.databaseDir, databaseDir)
  assert.match(preview.filename, /^\d{14}_DATA_bl1_hellfire\.sql$/)
  assert.equal(preview.destination, path.join(migrationsDir, preview.filename))
  assert.equal(preview.changed, true)
  assert.match(preview.sql, /^-- migrate:up\n/)
  const down = preview.sql.split('-- migrate:down\n')[1] ?? ''
  assert.ok(down.indexOf('item_references') < down.indexOf('item_images'))
  assert.ok(down.indexOf('item_images') < down.indexOf('item_rarities'))
  assert.ok(down.indexOf('item_rarities') < down.indexOf('item_elements'))
  assert.ok(down.indexOf('item_elements') < down.indexOf('item_manufacturers'))
  assert.ok(down.indexOf('item_manufacturers') < down.indexOf('DELETE FROM catalogue.items'))
  assert.match(down, /DELETE FROM catalogue\.item_references WHERE "item_id" = 'hellfire' AND "game_id" = 'borderlands' AND "url" = 'https:\/\/www\.lootlemon\.com\/weapon\/hellfire-bl1'/)
  assert.match(down, /DELETE FROM catalogue\.items WHERE "id" = 'hellfire' AND "game_id" = 'borderlands'/)
  assert.match(preview.sql, /'hellfire', 'borderlands', NULL, 'hellfire', 'HellFire', 'weapon', 'smg', NULL, FALSE, NULL, NULL/)
  assert.match(preview.sql, /It''s the fire gun/)
  assert.match(preview.sql, /"notes"/)
  assert.match(preview.sql, /already burning can ignore the next burst/)
  assert.match(preview.sql, /item_manufacturers/)
  assert.match(preview.sql, /'maliwan'/)
  assert.match(preview.sql, /item_elements/)
  assert.match(preview.sql, /'incendiary'/)
  assert.match(preview.sql, /item_rarities/)
  assert.match(preview.sql, /'legendary'/)
  assert.match(preview.sql, /'borderlands\/weapons\/hellfire\.png'/)
  assert.match(preview.sql, /ON CONFLICT \("item_id", "game_id", "kind"\) DO NOTHING/)
  assert.match(preview.sql, new RegExp(wiki.replace(/[()]/g, '\\$&')))
  assert.match(preview.sql, /lootlemon\.com\/weapon\/hellfire-bl1/)
  assert.doesNotMatch(preview.sql, /wiki\/Incendiary/)
  assert.doesNotMatch(preview.sql, /item_rolls|item_stat_ranges|_STRUC_/)
  assert.match(preview.notes.join('\n'), /Damage stays off this migration/)
  assert.equal(preview.queued, false)
  assert.equal(preview.tested, false)

  const unknown = migrationView(hellfire, { catalogue: { ...empty, manufacturerId: null } })
  assert.match(unknown.notes.join('\n'), /Manufacturer “Maliwan” is not a catalogue id/)
  assert.doesNotMatch(unknown.sql, /item_manufacturers/)
  assert.throws(() => migrationView(hellfire, { catalogue: { ...empty, subtypeId: null } }), /subtype smg/)

  const published = migrationView(hellfire, {
    catalogue: {
      ...empty,
      item: {
        dlc_id: null,
        slug: 'hellfire',
        name: 'HellFire',
        item_type_id: 'weapon',
        subtype_id: 'smg',
        character_id: null,
        plain: false,
        projectile_min: null,
        projectile_max: null,
        summary: 'Published line.',
        description,
        notes,
      },
      manufacturers: ['maliwan'],
      elements: ['incendiary'],
      rarities: ['legendary'],
      references: [wiki],
      imagePath: 'borderlands/weapons/other.png',
    },
  })
  assert.match(published.sql, /ON CONFLICT \("id", "game_id"\) DO UPDATE SET\n  "summary" = EXCLUDED\."summary";/)
  assert.doesNotMatch(published.sql, /"name" = EXCLUDED|"description" = EXCLUDED|item_manufacturers|item_elements|item_rarities/)
  assert.doesNotMatch(published.sql, /Hellfire_\(Borderlands\)/)
  assert.match(published.sql, /lootlemon\.com\/weapon\/hellfire-bl1/)
  assert.match(published.sql, /ON CONFLICT \("item_id", "game_id", "kind"\) DO UPDATE SET\n  "path" = EXCLUDED\."path"/)
  const publishedDown = published.sql.split('-- migrate:down\n')[1] ?? ''
  assert.match(publishedDown, /UPDATE catalogue\.items SET\n  "summary" = 'Published line\.'/)
  assert.doesNotMatch(publishedDown, /DELETE FROM catalogue\.items/)
  assert.match(publishedDown, /UPDATE catalogue\.item_images SET\n  "path" = 'borderlands\/weapons\/other\.png'/)

  const appliedFile = '20261127200359_DATA_bl1_hellfire.sql'
  writeFileSync(path.join(migrationsDir, appliedFile), '-- already applied\n')
  const settled = {
    ...empty,
    item: {
      dlc_id: null,
      slug: 'hellfire',
      name: 'HellFire',
      item_type_id: 'weapon',
      subtype_id: 'smg',
      character_id: null,
      plain: false,
      projectile_min: null,
      projectile_max: null,
      summary,
      description,
      notes,
    },
    manufacturers: ['maliwan'],
    elements: ['incendiary'],
    rarities: ['legendary'],
    references: [wiki, 'https://www.lootlemon.com/weapon/hellfire-bl1'],
    imagePath: 'borderlands/weapons/hellfire.png',
  }
  const same = migrationView(hellfire, { catalogue: settled })
  assert.equal(same.changed, false)
  assert.equal(same.filename, appliedFile)
  assert.match(same.notes.join('\n'), /changes nothing/)
  assert.doesNotMatch(same.sql, /DO UPDATE|DELETE FROM/)
  assert.throws(() => exportMigration(hellfire, { catalogue: settled }), /changes nothing/)
  rmSync(path.join(migrationsDir, appliedFile))

  const failing = fakeDocker(preview.sql, migrationsDir, true)
  await assert.rejects(testMigration(hellfire, { catalogue: empty, exec: failing.exec }), /queue before testing/)
  assert.equal(failing.calls.length, 0)
  const queued = queueMigration(hellfire, { catalogue: empty })
  assert.equal(queued.queued, true)
  await assert.rejects(
    testMigration(hellfire, { catalogue: empty, exec: failing.exec }),
    /violates foreign key constraint/,
  )
  assert.equal(failing.seen, preview.sql)
  assert.equal(existsSync(failing.dir), false)
  assert.equal(readdirSync(migrationsDir).some((name) => name.includes('hellfire')), false)
  assert.equal(migrationView(hellfire, { catalogue: empty }).tested, false)
  assert.ok(getDb().prepare('SELECT id FROM queue WHERE id = ?').get(hellfire))
  assert.ok(postgresUrls(failing.calls).every((url) => url.includes('127.0.0.1:5433') && !url.includes(':5432/')))
  assert.ok(failing.calls.some((parts) => parts.includes('claptrapedia-postgres:17.2')))
  assert.ok(failing.calls.some((parts) => parts.includes('127.0.0.1:5433:5432')))
  assert.ok(failing.calls.some((parts) => parts.includes('--no-dump-schema') && parts.at(-1) === 'up'))
  assert.ok(failing.calls.some((parts) => parts[1] === 'rm' && parts.includes('claptrapedia-workshop-test')))
  assert.equal(failing.calls.filter((parts) => parts[1] === 'exec' && parts[2] === 'claptrapedia').length, 0)

  const passing = fakeDocker(preview.sql, migrationsDir, false)
  const tested = await testMigration(hellfire, { catalogue: empty, exec: passing.exec })
  assert.equal(passing.seen, preview.sql)
  assert.equal(existsSync(passing.dir), false)
  assert.equal(tested.tested, true)
  assert.match(tested.result ?? '', /"manufacturer"\s*:\s*"maliwan"/)
  assert.equal(readdirSync(migrationsDir).some((name) => name.includes('hellfire')), false)
  assert.ok(postgresUrls(passing.calls).every((url) => url.includes('127.0.0.1:5433') && !url.includes(':5432/')))

  const destination = path.join(migrationsDir, tested.filename)
  writeFileSync(destination, 'stub')
  assert.throws(() => exportMigration(hellfire, { catalogue: empty }), new RegExp(`already in ${destination}`))
  assert.equal(readFileSync(destination, 'utf8'), 'stub')
  rmSync(destination)
  const extra = path.join(migrationsDir, '20261127100000_DATA_extra.sql')
  writeFileSync(extra, '-- migrate:up\n\n-- migrate:down\n')
  assert.throws(() => exportMigration(hellfire, { catalogue: empty }), /needs a new test/)
  rmSync(extra)

  const exported = exportMigration(hellfire, { catalogue: empty })
  assert.equal(readFileSync(destination, 'utf8'), preview.sql)
  assert.equal(exported.exportedPath, destination)
  assert.equal(exported.queued, false)
  assert.ok(
    readFileSync(path.join(imgDir, 'borderlands/weapons/hellfire.png')).equals(
      readFileSync(path.join(siteDir, 'public/img/borderlands/weapons/hellfire.png')),
    ),
  )
  assert.equal(getDb().prepare('SELECT id FROM queue WHERE id = ?').get(hellfire), undefined)
  assert.throws(() => exportMigration(hellfire, { catalogue: empty }), new RegExp(`already in ${destination}`))
  assert.equal(readFileSync(destination, 'utf8'), preview.sql)
  rmSync(destination)
  const removed = migrationView(hellfire, { catalogue: empty })
  assert.equal(removed.exportedPath, null)
  assert.equal(exportLabel(removed, ''), 'Export')
  const rewritten = exportMigration(hellfire, { catalogue: empty })
  assert.equal(rewritten.exportedPath, destination)
  assert.equal(readFileSync(destination, 'utf8'), preview.sql)
  const stored = getDb().prepare('SELECT body FROM export_history WHERE id = ?').get(`test:${hellfire}`) as { body: string }
  const forgotten = JSON.parse(stored.body) as { sql: string; exportedPath: string | null; exportedAt: string | null }
  forgotten.sql = '-- stale\n'
  forgotten.exportedPath = null
  forgotten.exportedAt = null
  getDb().prepare('UPDATE export_history SET body = ? WHERE id = ?').run(JSON.stringify(forgotten), `test:${hellfire}`)
  const found = migrationView(hellfire, { catalogue: empty })
  assert.equal(found.filename, tested.filename)
  assert.equal(found.exportedPath, destination)
  assert.equal(exportLabel(found, ''), `Already written to ${tested.filename}`)
  assert.throws(() => exportMigration(hellfire, { catalogue: empty }), new RegExp(`already in ${destination}`))

  saveDraft(hellfire, { summary: 'A later sentence.' })
  assert.throws(() => exportMigration(hellfire, { catalogue: empty }), new RegExp(`already in ${destination}`))
  assert.equal(migrationView(hellfire, { catalogue: empty }).exportedPath, destination)
  assert.equal(exportLabel(migrationView(hellfire, { catalogue: empty }), ''), `Already written to ${tested.filename}`)
  rmSync(destination)
  const cleared = migrationView(hellfire, { catalogue: empty })
  assert.equal(cleared.exportedPath, null)
  assert.equal(exportLabel(cleared, ''), 'Test before export')
  assert.throws(() => exportMigration(hellfire, { catalogue: empty }), /needs a new test/)
  saveImage(hellfire, { mode: 'none' })
  const bare = migrationView(hellfire, { catalogue: empty })
  assert.match(bare.notes.join('\n'), /No card image is selected/)
  assert.doesNotMatch(bare.sql, /item_images/)
  saveImage(hellfire, { mode: 'auto' })

  const applied: { command: string; args: string[]; cwd?: string; env?: NodeJS.ProcessEnv }[] = []
  const output = applyLocally({
    exec: (command, args, options) => {
      applied.push({ command, args, cwd: options?.cwd, env: options?.env })
      return 'Applied one migration.\n'
    },
  })
  assert.equal(output, 'Applied one migration.')
  assert.equal(applied.length, 1)
  assert.equal(applied[0]?.command, process.execPath)
  assert.deepEqual(applied[0]?.args, [path.join(databaseDir, 'scripts', 'migrate.js'), 'migrate'])
  assert.equal(applied[0]?.cwd, databaseDir)
  assert.match(applied[0]?.env?.DATABASE_URL ?? '', /127\.0\.0\.1:5432\/claptrapedia\?sslmode=disable/)
  assert.match(applied[0]?.env?.PATH ?? '', new RegExp(path.join(databaseDir, 'node_modules', '.bin').replaceAll('/', '\\/')))

  delete process.env.CLAPTRAPEDIA_DATABASE_DIR
  assert.throws(() => migrationView(hellfire, { catalogue: empty }), /CLAPTRAPEDIA_DATABASE_DIR is not set/)
  process.env.CLAPTRAPEDIA_DATABASE_DIR = databaseDir
  process.env.CLAPTRAPEDIA_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5434/claptrapedia'
  assert.throws(() => applyLocally({ exec: () => '' }), /CLAPTRAPEDIA_DATABASE_URL must point at 127\.0\.0\.1:5432/)
  process.env.CLAPTRAPEDIA_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5432/claptrapedia'
  process.env.CLAPTRAPEDIA_TEST_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5432/claptrapedia'
  await assert.rejects(testMigration(hellfire, { catalogue: empty, exec: () => '' }), /CLAPTRAPEDIA_TEST_DATABASE_URL must point at 127\.0\.0\.1:5433/)
  process.env.CLAPTRAPEDIA_TEST_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5433/claptrapedia'

  const missing = mkdtempSync(path.join(tmpdir(), 'workshop-missing-'))
  process.env.CLAPTRAPEDIA_DATABASE_DIR = missing
  assert.throws(() => migrationView(hellfire, { catalogue: empty }), new RegExp(`migrations directory is missing: ${missing}/db/migrations`))
  mkdirSync(path.join(missing, 'db', 'migrations'), { recursive: true })
  assert.throws(() => migrationView(hellfire, { catalogue: empty }), new RegExp(`db/schema.sql is missing: ${missing}/db/schema.sql`))
  writeFileSync(path.join(missing, 'db', 'schema.sql'), '-- schema\n')
  assert.throws(() => migrationView(hellfire, { catalogue: empty }), new RegExp(`dbmate is missing: ${missing}/node_modules/.bin/dbmate`))
  assert.deepEqual(readdirSync(realMigrations).sort(), before)
})

test('an applied Hellfire migration stays put unless the SQL changes', async () => {
  const databaseDir = mkdtempSync(path.join(tmpdir(), 'workshop-applied-'))
  const siteDir = mkdtempSync(path.join(tmpdir(), 'workshop-applied-site-'))
  const migrationsDir = path.join(databaseDir, 'db', 'migrations')
  mkdirSync(path.join(databaseDir, 'node_modules', '.bin'), { recursive: true })
  mkdirSync(migrationsDir, { recursive: true })
  writeFileSync(path.join(databaseDir, 'db', 'schema.sql'), '-- schema\n')
  writeFileSync(path.join(migrationsDir, '20261125142612_DATA_base.sql'), '-- migrate:up\n\n-- migrate:down\n')
  mkdirSync(path.join(databaseDir, 'scripts'), { recursive: true })
  writeFileSync(path.join(databaseDir, 'node_modules', '.bin', 'dbmate'), '')
  writeFileSync(path.join(databaseDir, 'scripts', 'migrate.js'), '')
  process.env.CLAPTRAPEDIA_DATABASE_DIR = databaseDir
  process.env.CLAPTRAPEDIA_SITE_DIR = siteDir
  process.env.CLAPTRAPEDIA_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5432/claptrapedia'
  process.env.CLAPTRAPEDIA_TEST_DATABASE_URL = 'postgres://claptrapedia:claptrapedia@127.0.0.1:5433/claptrapedia'

  const hellfire = idWhere(`c.path LIKE '%titlem_maliwan1_hellfire'`)
  const summary = 'Hellfire is a Maliwan submachine gun that sets targets alight.'
  const description = "It's the fire gun."
  const wiki = 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'
  saveDraft(hellfire, {
    summary,
    description,
    notes: '',
    manufacturer: 'Maliwan',
    element: 'Incendiary',
    rarity: 'Legendary',
    damage: '20–359',
  })
  approveDraft(hellfire)
  const empty = {
    item: null,
    manufacturerId: 'maliwan',
    elementId: 'incendiary',
    rarityId: 'legendary',
    subtypeId: 'smg',
    manufacturers: [] as string[],
    elements: [] as string[],
    rarities: [] as string[],
    references: [] as string[],
    imagePath: null as string | null,
  }
  const appliedName = '20261127200359_DATA_bl1_hellfire.sql'
  const appliedPath = path.join(migrationsDir, appliedName)
  writeFileSync(appliedPath, '-- already applied\n')
  const settled = {
    ...empty,
    item: {
      dlc_id: null,
      slug: 'hellfire',
      name: 'HellFire',
      item_type_id: 'weapon',
      subtype_id: 'smg',
      character_id: null,
      plain: false,
      projectile_min: null,
      projectile_max: null,
      summary,
      description,
      notes: null,
    },
    manufacturers: ['maliwan'],
    elements: ['incendiary'],
    rarities: ['legendary'],
    references: [wiki, 'https://www.lootlemon.com/weapon/hellfire-bl1'],
    imagePath: 'borderlands/weapons/hellfire.png',
  }

  const same = migrationView(hellfire, { catalogue: settled })
  assert.equal(same.changed, false)
  assert.equal(same.filename, appliedName)
  assert.equal(exportLabel(same, ''), 'Already applied')
  const idle = fakeDocker(same.sql, migrationsDir, true)
  const skipped = await testMigration(hellfire, { catalogue: settled, exec: idle.exec })
  assert.equal(idle.calls.length, 0)
  assert.equal(skipped.changed, false)
  assert.equal(skipped.filename, appliedName)
  assert.throws(() => exportMigration(hellfire, { catalogue: settled }), /changes nothing/)
  assert.equal(readFileSync(appliedPath, 'utf8'), '-- already applied\n')

  const preview = migrationView(hellfire, { catalogue: empty })
  assert.equal(preview.changed, true)
  assert.equal(preview.filename, appliedName)
  assert.equal(exportLabel(preview, ''), `Already written to ${appliedName}`)
  assert.match(preview.sql.split('-- migrate:down\n')[1] ?? '', /DELETE FROM catalogue\.items WHERE "id" = 'hellfire'/)
  queueMigration(hellfire, { catalogue: empty })
  const running = fakeDocker(preview.sql, migrationsDir, false)
  const tested = await testMigration(hellfire, { catalogue: empty, exec: running.exec })
  assert.equal(tested.filename, appliedName)
  assert.equal(exportLabel(tested, ''), `Already written to ${appliedName}`)
  assert.equal(readFileSync(appliedPath, 'utf8'), '-- already applied\n')
  assert.deepEqual(
    readdirSync(migrationsDir).filter((name) => name.includes('hellfire')),
    [appliedName],
  )

  const otherName = '19990101010101_DATA_bl1_hellfire.sql'
  writeFileSync(path.join(migrationsDir, otherName), preview.sql)
  const found = migrationView(hellfire, { catalogue: empty })
  assert.equal(found.filename, appliedName)
  assert.equal(found.exportedPath, appliedPath)
  assert.equal(exportLabel(found, ''), `Already written to ${appliedName}`)
  assert.throws(() => exportMigration(hellfire, { catalogue: empty }), new RegExp(`already in ${appliedPath}`))

  rmSync(appliedPath)
  rmSync(path.join(migrationsDir, otherName))
  const forgotten = migrationView(hellfire, { catalogue: empty })
  assert.equal(forgotten.exportedPath, null)
  assert.equal(exportLabel(forgotten, ''), 'Test before export')
  assert.equal(readdirSync(migrationsDir).some((name) => name.endsWith('_DATA_bl1_hellfire.sql')), false)

  const clipper = idWhere(`c.path LIKE '%titleu_ninetoes_theclipper'`)
  const shield = idWhere(`c.path LIKE '%title_tediore1_healingshield'`)
  assert.equal(researchView(clipper).name, 'The Clipper')
  assert.equal(researchView(clipper).subtype, 'repeater-pistol')
  assert.equal(researchView(shield).name, 'Healing Shield')
  assert.equal(researchView(shield).itemType, 'shield')
  assert.equal(researchView(shield).subtype, 'healing')
  let clipperPrompt = ''
  await assert.rejects(
    findPages(clipper, async (_purpose, text) => {
      clipperPrompt = text
      return { model: 'claude-sonnet-5-5', reply: '{"wiki":null,"lootlemon":null}' }
    }),
    /useful page/,
  )
  assert.match(clipperPrompt, /repeater pistol/)
  assert.match(clipperPrompt, /lootlemon\.com\/weapon\/the-clipper-bl1/)
  assert.match(clipperPrompt, /does not replace it/)
  let shieldPrompt = ''
  await assert.rejects(
    findPages(shield, async (_purpose, text) => {
      shieldPrompt = text
      return { model: 'claude-sonnet-5-5', reply: '{"wiki":null,"lootlemon":null}' }
    }),
    /useful page/,
  )
  assert.match(shieldPrompt, /Tediore shield/)
  assert.match(shieldPrompt, /no page of its own/)
  assert.match(shieldPrompt, /lootlemon\.com\/shield\/healing-shield-bl1/)
  const foundShield = await findPages(shield, async () => ({
    model: 'claude-sonnet-5-5',
    reply: JSON.stringify({
      wiki: [
        'https://borderlands.fandom.com/wiki/Shields/Borderlands',
        'https://borderlands.fandom.com/wiki/Category:Shields',
        'https://borderlands.fandom.com/wiki/Special:Search',
      ],
      lootlemon: [
        'https://www.lootlemon.com/shield/panacea-shield-bl1',
        'https://www.lootlemon.com/search?q=healing',
      ],
    }),
  }))
  assert.deepEqual(
    foundShield.sources.map((row) => row.url).sort(),
    [
      'https://borderlands.fandom.com/wiki/Shields/Borderlands',
      'https://www.lootlemon.com/shield/panacea-shield-bl1',
    ],
  )
  saveDraft(shield, {
    summary: 'Healing Shield restores health while it holds.',
    description: 'The recharge is the heal.',
    manufacturer: 'Tediore',
  })
  approveDraft(shield)
  const shieldSql = migrationView(shield, { catalogue: { ...empty, subtypeId: 'healing', manufacturerId: 'tediore' } })
  assert.match(shieldSql.filename, /_DATA_bl1_healing-shield\.sql$/)
  assert.match(shieldSql.sql, /'healing-shield', 'borderlands', NULL, 'healing-shield', 'Healing Shield', 'shield', 'healing'/)
  assert.match(shieldSql.sql, /borderlands\/shields\/healing-shield\.png/)
  assert.match(shieldSql.sql, /'tediore'/)
  assert.doesNotMatch(shieldSql.sql, /item_elements/)

  const transfusion = idWhere(`c.path LIKE '%title_transfusion'`)
  const fireball = idWhere(`c.path LIKE '%title_fireball'`)
  const phoenix = idWhere(`c.path LIKE '%lilith.shock_level_1'`)
  const lilithMod = idWhere(`c.path LIKE '%prefix_lilith_catalyst'`)
  assert.equal(researchView(transfusion).subtype, 'transfusion')
  assert.equal(researchView(fireball).subtype, 'eridian-weapon')
  assert.equal(researchView(phoenix).characterId, 'lilith')
  assert.equal(researchView(lilithMod).characterId, 'lilith')
  assert.equal(researchView(lilithMod).subtype, null)
  saveDraft(transfusion, { summary: 'Transfusion restores health on a hit.', description: 'The burst heals the thrower.' })
  approveDraft(transfusion)
  const grenadeSql = migrationView(transfusion, { catalogue: { ...empty, subtypeId: 'transfusion' } })
  assert.match(grenadeSql.sql, /'grenade-mod', 'transfusion', NULL/)
  assert.match(grenadeSql.sql, /borderlands\/grenade-mods\/transfusion\.png/)
  saveDraft(fireball, { summary: 'Fireball is an Eridian weapon.', description: 'It recharges instead of using a magazine.' })
  approveDraft(fireball)
  const fireSql = migrationView(fireball, { catalogue: { ...empty, subtypeId: 'eridian-weapon' } })
  assert.match(fireSql.sql, /'weapon', 'eridian-weapon', NULL/)
  assert.match(fireSql.sql, /borderlands\/weapons\/fireball\.png/)
  saveDraft(phoenix, { summary: 'Shock Phoenix arms Lilith with lightning.', description: 'It is worn, not fired.', element: 'Shock' })
  approveDraft(phoenix)
  const phoenixSql = migrationView(phoenix, { catalogue: { ...empty, subtypeId: null, elementId: 'shock' } })
  assert.match(phoenixSql.sql, /'artifact', NULL, 'lilith'/)
  assert.match(phoenixSql.sql, /borderlands\/artifacts\/lilith-shock\.png/)
  saveDraft(lilithMod, { summary: 'A class mod for Lilith.', description: 'It changes her skills.' })
  approveDraft(lilithMod)
  const modSql = migrationView(lilithMod, { catalogue: { ...empty, subtypeId: null } })
  assert.match(modSql.sql, /'class-mod', NULL, 'lilith'/)
  assert.match(modSql.sql, /borderlands\/class-mods\/catalyst\.png/)
  let phoenixPrompt = ''
  await findPages(phoenix, async (_purpose, text) => {
    phoenixPrompt = text
    return {
      model: 'claude-sonnet-5-5',
      reply: JSON.stringify({
        wiki: [
          'https://borderlands.fandom.com/wiki/Artifact',
          'https://borderlands.fandom.com/wiki/Phasewalk',
        ],
        lootlemon: ['https://www.lootlemon.com/skill/phasewalk-lilith'],
      }),
    }
  })
  assert.match(phoenixPrompt, /Phasewalk/)
  assert.match(phoenixPrompt, /phasewalk-lilith/)
  assert.match(phoenixPrompt, /elemental-damage page/)
  const phoenixView = researchView(phoenix)
  const skillPage = phoenixView.sources.find((row) => row.url.includes('/skill/phasewalk-lilith'))
  assert.ok(skillPage)
  const fetchedSkill = await fetchItemSource(skillPage.id, {
    page: async () => ({
      text: 'BORDERLANDS 1\nWeapons\nBORDERLANDS 1\nPhasewalk\nLilith phasewalk deals shock damage.',
      etag: null,
      lastModified: null,
    }),
  })
  assert.equal(fetchedSkill.sources.find((row) => row.id === skillPage.id)?.fact, 'Phasewalk')
  unapproveDraft(phoenix)
  let draftPrompt = ''
  await writeDraft(phoenix, async (_purpose, text) => {
    draftPrompt = text
    return {
      model: 'claude-sonnet-5-5',
      reply: '{"summary":"Lilith\'s Shock artifact makes Phasewalk deal shock damage.","description":"The skill keeps that element.","notes":""}',
    }
  })
  assert.match(draftPrompt, /Lilith's Shock artifact/)
  assert.match(draftPrompt, /Phasewalk/)
  assert.match(draftPrompt, /fetched for this item/)
  assert.match(draftPrompt, /Leave out the parts about other characters/)
})

test('a run stores pages, drafts without approval, and survives pause, cancel, and a failed agent', { timeout: 300_000 }, async () => {
  importExtract(ZIP)
  const anarchy = idWhere(`c.path LIKE '%title_lowaccuracy1_anarchy'`)
  const bone = idWhere(`c.path LIKE '%titleu_bonehead_boneshredder'`)
  const boneUrl = 'https://www.lootlemon.com/weapon/bone-shredder-bl1'
  const sharedUrl = 'https://borderlands.fandom.com/wiki/Shared_Catalogue'
  let mark = '1'
  let draftSummary = 'A first sentence for the catalogue.'
  let signalMode: 'same' | 'changed' = 'same'
  let failMode: 'ok' | 'hard' | 'soft' = 'ok'
  let holdSearches = 0
  let openHold: (() => void) | null = null
  let holdGate = Promise.resolve()
  const prompts: string[] = []
  const fetches: string[] = []
  const exports: string[] = []

  function armHold() {
    holdSearches = 1
    holdGate = new Promise((resolve) => {
      openHold = resolve
    })
  }

  function storedSignal(url: string) {
    const rows = getDb().prepare('SELECT body FROM sources').all() as { body: string }[]
    for (const row of rows) {
      const body = JSON.parse(row.body) as { url?: string; signal?: { revisionId: number | null; revisedAt: string | null; etag: string | null; lastModified: string | null; factHash: string | null } | null }
      if (body.url === url && body.signal) return body.signal
    }
    return null
  }

  function draftOf(id: string) {
    const row = getDb().prepare('SELECT body FROM drafts WHERE id = ?').get(id) as { body: string } | undefined
    return row ? (JSON.parse(row.body) as { summary?: string; approved?: boolean }) : null
  }

  async function until(ready: (view: ReturnType<typeof runView>) => boolean) {
    const start = Date.now()
    let last = runView()
    while (Date.now() - start < 20_000) {
      last = runView()
      if (ready(last)) return last
      await new Promise((resolve) => setTimeout(resolve, 15))
    }
    throw new Error(`run did not settle: ${JSON.stringify(last)}`)
  }

  setRunIO({
    reply: async (purpose, prompt) => {
      if (purpose === 'search') prompts.push(prompt)
      if (failMode === 'hard') throw new Error('claude was not found on PATH')
      if (failMode === 'soft') throw new Error('the model returned nothing')
      if (purpose === 'search' && holdSearches > 0) {
        holdSearches -= 1
        await holdGate
      }
      if (purpose === 'draft') {
        return {
          model: 'claude-sonnet-5-5',
          reply: JSON.stringify({
            summary: draftSummary,
            description: 'It fires in a way the card does not show. The second sentence stays off the card.',
            notes: '',
            manufacturer: '',
            element: '',
            rarity: '',
            damage: '',
          }),
        }
      }
      const name = prompt.match(/^Name: (.+)$/m)?.[1] ?? 'Item'
      const loot = prompt.match(/Check this LootLemon URL first: (\S+)/)?.[1] ?? null
      const wiki = `https://borderlands.fandom.com/wiki/${name.replace(/['’]/g, '').replace(/[^A-Za-z0-9]+/g, '_')}`
      return { model: 'claude-sonnet-5-5', reply: JSON.stringify({ wiki: [wiki], lootlemon: loot ? [loot] : [] }) }
    },
    readers: {
      wiki: async (url) => {
        if (url.includes('action=parse')) fetches.push(decodeURIComponent(url))
        return wikiPages(`{{infobox weapon\n|manufacturer = Maker${mark}\n|type = SMG\n|element = Corrosive\n|damage_low = 1\n|damage_high = 2\n}}`)(url)
      },
      page: async (url) => {
        fetches.push(url)
        return { text: `BORDERLANDS 1\nItem\nBody_${mark}\n`, etag: `W/"${mark}"`, lastModified: null }
      },
    },
    probe: async (_site, url) => {
      if (signalMode === 'same') {
        const stored = storedSignal(url)
        if (stored) return stored
      }
      return { revisionId: 99, revisedAt: '2026-03-03T00:00:00Z', etag: 'W/"changed"', lastModified: null, factHash: null }
    },
    testMigration: async () => {
      if (signalMode !== 'changed') throw new Error('migration on a first pass')
      return { changed: true }
    },
    exportMigration: () => {
      const filename = '20260101010101_DATA_bl1_example.sql'
      exports.push(filename)
      return { filename }
    },
  })

  try {
    assert.equal(runView().refetch, false)
    assert.throws(() => startRun('find-pages', 'item', 'missing-item'), /no items/)

    const found = startRun('find-pages', 'item', anarchy)
    assert.equal(found.scopeLabel, 'Anarchy')
    const anarchyRun = await until((view) => view.status === 'done')
    assert.equal(anarchyRun.done, 1)
    assert.equal(anarchyRun.remaining, 0)
    assert.match(anarchyRun.lines.join('\n'), /Anarchy: pages stored/)
    assert.match(prompts.at(-1) ?? '', /lootlemon\.com\/weapon\/anarchy-bl1/)
    assert.match(prompts.at(-1) ?? '', /does not replace it/)
    const anarchyPages = visibleSources(anarchy)
    assert.ok(anarchyPages.some((row) => row.url.endsWith('/weapon/anarchy-bl1')))
    assert.ok(anarchyPages.every((row) => row.via === null))
    assert.equal(draftOf(anarchy), null)
    assert.equal(fetches.length, 0)

    const loot = anarchyPages.find((row) => row.url.endsWith('/weapon/anarchy-bl1'))
    assert.ok(loot)
    await allowingEveryItem(async () => {
      rejectSource(loot.id)
      const again = await findPages(anarchy, async () => ({
        model: 'claude-sonnet-5-5',
        reply: JSON.stringify({ wiki: [], lootlemon: [loot.url] }),
      }))
      assert.equal(again.sources.find((row) => row.url === loot.url)?.rejected, true)
      restoreSource(loot.id)
    })

    await allowingEveryItem(async () => addSource(anarchy, boneUrl))
    assert.ok(visibleSources(anarchy).some((row) => row.url === boneUrl))

    const smgs = scopeCandidates('subtype', 'weapon/smg')
    assert.equal(smgs[0]?.name, 'Anarchy')
    assert.equal(smgs[1]?.name, 'Bitch')
    armHold()
    startRun('find-pages', 'subtype', 'weapon/smg')
    await until((view) => view.currentName === 'Anarchy')
    assert.throws(() => startRun('find-pages', 'item', anarchy), /already going/)
    const pausing = pauseRun()
    assert.match(pausing.step, /Pausing/)
    openHold?.()
    const paused = await until((view) => view.status === 'paused')
    assert.equal(paused.done, 1)
    assert.equal(paused.remaining, smgs.length - 1)
    assert.equal(visibleSources(smgs[1].id).length, 0)
    resumeRun()
    const smgDone = await until((view) => view.status === 'done')
    assert.equal(smgDone.done, smgs.length)
    assert.ok(visibleSources(bone).some((row) => row.url === boneUrl))
    assert.equal(visibleSources(anarchy).some((row) => row.url === boneUrl), false)

    const grenades = scopeCandidates('type', 'grenade-mod')
    assert.ok(grenades.length > 1)
    armHold()
    startRun('find-pages', 'type', 'grenade-mod')
    await until((view) => view.currentName === grenades[0].name)
    cancelRun()
    openHold?.()
    const cancelled = await until((view) => view.status === 'cancelled')
    assert.equal(cancelled.remaining, 0)
    assert.ok(visibleSources(grenades[0].id).length > 0)
    assert.equal(visibleSources(grenades[1].id).length, 0)

    const repeaters = scopeCandidates('subtype', 'weapon/repeater-pistol').filter((item) => item.name !== 'The Clipper')
    failMode = 'hard'
    startRun('find-pages', 'item', repeaters[0].id)
    const stopped = await until((view) => view.status === 'stopped')
    assert.match(stopped.error ?? '', /was not found on PATH/)
    assert.match(stopped.step, new RegExp(repeaters[0].name))
    assert.equal(stopped.remaining, 1)
    resumeIfNeeded()
    assert.equal(runView().status, 'stopped')
    failMode = 'ok'

    failMode = 'soft'
    startRun('find-pages', 'item', repeaters[1].id)
    await until((view) => view.status === 'done')
    failMode = 'ok'
    const attention = candidateDetail(repeaters[1].id)
    assert.match(attention?.attentionText ?? '', /claude:/)
    assert.match(attention?.attentionText ?? '', /codex:/)
    assert.match(attention?.attentionText ?? '', /the model returned nothing/)
    assert.ok(listCandidates({ group: 'weapon/repeater-pistol', q: repeaters[1].name, missing: false, removed: false, attention: true }).rows.some((row) => row.id === repeaters[1].id))
    await allowingEveryItem(() => findPages(repeaters[1].id, async (_purpose, prompt) => {
      const name = prompt.match(/^Name: (.+)$/m)?.[1] ?? 'Item'
      return { model: 'claude-sonnet-5-5', reply: JSON.stringify({ wiki: [`https://borderlands.fandom.com/wiki/${name.replace(/[^A-Za-z0-9]+/g, '_')}`], lootlemon: [] }) }
    }))
    clearStaleFindAttention(repeaters[1].id)
    assert.equal(candidateDetail(repeaters[1].id)?.attentionText, null)

    const gear = new Set(['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact'])
    const pair = groups(false)
      .filter((parent) => gear.has(parent.key))
      .flatMap((parent) => parent.children.map((child) => ({ parent: parent.key, key: child.key, held: child.held })))
      .find((child) => child.held === 2)
    assert.ok(pair)
    const pairItems = scopeCandidates('subtype', pair.key)
    assert.equal(pairItems.length, 2)
    await allowingEveryItem(async () => {
      const added = addSource(pairItems[0].id, sharedUrl)
      const source = added.sources.find((row) => row.url === sharedUrl)
      assert.ok(source)
      shareSource(source.id, 'item-type', pair.parent)
    })
    fetches.length = 0
    const full = startRun('full', 'subtype', pair.key)
    assert.equal(full.refetch, false)
    const drafted = await until((view) => view.status === 'done')
    assert.match(drafted.lines.join('\n'), /draft saved by claude-sonnet-5-5/)
    assert.match(drafted.lines.join('\n'), /already handled in this run/)
    assert.equal(exports.length, 0)
    assert.equal(fetches.filter((url) => url.includes('Shared_Catalogue')).length, 1)
    for (const item of pairItems) {
      const draft = draftOf(item.id)
      assert.equal(draft?.approved, false)
      assert.equal(draft?.summary, draftSummary)
    }

    const published = pairItems[0].id
    await allowingEveryItem(async () => approveDraft(published))
    assert.equal(draftOf(published)?.approved, true)
    signalMode = 'same'
    startRun('updates', 'item', published)
    const kept = await until((view) => view.status === 'done')
    assert.match(kept.lines.join('\n'), /unchanged/)
    assert.match(kept.lines.join('\n'), /draft stays approved/)
    assert.equal(draftOf(published)?.summary, draftSummary)
    assert.equal(exports.length, 0)

    signalMode = 'changed'
    mark = '2'
    draftSummary = 'A later sentence for the catalogue.'
    startRun('updates', 'item', published)
    const revised = await until((view) => view.status === 'done')
    assert.deepEqual(exports, ['20260101010101_DATA_bl1_example.sql'])
    assert.match(revised.lines.join('\n'), /wrote 20260101010101_DATA_bl1_example.sql/)
    assert.equal(draftOf(published)?.approved, true)
    assert.equal(draftOf(published)?.summary, draftSummary)

    const beforeRefetch = fetches.length
    setRefetch(true)
    assert.equal(runView().refetch, true)
    signalMode = 'same'
    startRun('updates', 'item', published)
    const refetched = await until((view) => view.status === 'done')
    assert.ok(fetches.length > beforeRefetch)
    assert.match(refetched.lines.join('\n'), /draft stays approved/)
    setRefetch(false)
    assert.equal(runView().refetch, false)

    const enemy = scopeCandidates('type', 'enemy')[0]
    assert.ok(enemy)
    startRun('full', 'item', enemy.id)
    const enemyRun = await until((view) => view.status === 'done')
    assert.match(enemyRun.lines.join('\n'), /no draft on this record yet/)
    assert.equal(draftOf(enemy.id), null)

    const fresh = scopeCandidates('subtype', 'weapon/revolver')[0]
    assert.ok(fresh)
    const saved = JSON.parse((getDb().prepare(`SELECT value FROM meta WHERE key = 'run'`).get() as { value: string }).value) as {
      queue: unknown[]
      status: string
      job: string
      done: number
    }
    saved.status = 'paused'
    saved.job = 'find-pages'
    saved.done = 0
    saved.queue = [{ id: fresh.id, name: fresh.name, parentKey: fresh.parentKey }]
    getDb().prepare(`UPDATE meta SET value = ? WHERE key = 'run'`).run(JSON.stringify(saved))
    resumeIfNeeded()
    assert.equal(runView().status, 'paused')
    saved.status = 'running'
    getDb().prepare(`UPDATE meta SET value = ? WHERE key = 'run'`).run(JSON.stringify(saved))
    resumeIfNeeded()
    const resumed = await until((view) => view.status === 'done')
    assert.match(resumed.lines.join('\n'), new RegExp(`${fresh.name}: pages stored`))
    assert.ok(visibleSources(fresh.id).length > 0)
  } finally {
    openHold?.()
    failMode = 'ok'
    holdSearches = 0
    setRunIO({})
    try {
      cancelRun()
    } catch {
      // no run stored
    }
  }
})

function fakeDocker(sql: string, migrationsDir: string, fail: boolean) {
  const calls: string[][] = []
  const state = {
    calls,
    seen: '',
    dir: '',
    exec: (command: string, args: string[]) => {
      calls.push([command, ...args])
      if (command.endsWith(`${path.sep}dbmate`)) {
        state.dir = args[args.indexOf('--migrations-dir') + 1] ?? ''
        assert.notEqual(state.dir, migrationsDir)
        const matched = readdirSync(state.dir)
          .filter((name) => name.includes('hellfire'))
          .find((name) => readFileSync(path.join(state.dir, name), 'utf8') === sql)
        if (!matched) throw new Error('dbmate was given different SQL')
        state.seen = sql
        if (fail) throw new Error('ERROR: insert or update on table "items" violates foreign key constraint')
        return ''
      }
      if ((args.at(-1) ?? '').includes("id = 'hellfire'")) {
        return '{"item":"HellFire · line","manufacturer":"maliwan","element":"incendiary","rarity":"legendary","image":"borderlands/weapons/hellfire.png","references":2}'
      }
      return ''
    },
  }
  return state
}

function postgresUrls(calls: string[][]): string[] {
  return calls.flat().filter((part) => part.startsWith('postgres://'))
}

function wikiPages(text: string) {
  return async (url: string) => {
    if (url.includes('action=parse')) return { parse: { wikitext: { '*': text } } }
    return { query: { pages: { '1': { revisions: [{ revid: 7, timestamp: '2026-01-06T03:09:57Z' }] } } } }
  }
}

function flag(args: string[], name: string): string | undefined {
  return args[args.indexOf(name) + 1]
}

function count(where: string): number {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS n FROM candidates c
       LEFT JOIN corrections cor ON cor.candidate_id = c.id
       WHERE IFNULL(cor.removed, 0) = 0 AND ${where}`,
    )
    .get() as { n: number }
  return Number(row.n)
}

function idWhere(where: string, working = true): string {
  const row = getDb()
    .prepare(
      `SELECT c.id AS id FROM candidates c
       LEFT JOIN corrections cor ON cor.candidate_id = c.id
       WHERE ${working ? 'IFNULL(cor.removed, 0) = 0 AND ' : ''}${where}`,
    )
    .get() as { id: string }
  return row.id
}

function nameWhere(where: string): string {
  const row = getDb()
    .prepare(
      `SELECT c.name AS name FROM candidates c
       LEFT JOIN corrections cor ON cor.candidate_id = c.id
       WHERE IFNULL(cor.removed, 0) = 0 AND ${where}`,
    )
    .get() as { name: string }
  return row.name
}

function characterWhere(where: string): string | null {
  const row = getDb()
    .prepare(
      `SELECT c.character_id AS characterId FROM candidates c
       LEFT JOIN corrections cor ON cor.candidate_id = c.id
       WHERE IFNULL(cor.removed, 0) = 0 AND ${where}`,
    )
    .get() as { characterId: string | null }
  return row.characterId
}

function removedWhere(where: string): number {
  const row = getDb()
    .prepare(
      `SELECT IFNULL(cor.removed, 0) AS removed FROM candidates c
       LEFT JOIN corrections cor ON cor.candidate_id = c.id
       WHERE ${where}`,
    )
    .get() as { removed: number }
  return Number(row.removed)
}
