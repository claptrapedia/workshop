import { createHash } from 'node:crypto'

import { pilotForPath, type Pilot } from '../shared/pilots.ts'
import type { ItemCard, ItemSource, ResearchView, SourceScope, SourceSignal, SourceSite, WeaponDraft } from '../shared/types.ts'
import { completeAgent, getAgent } from './agent.ts'
import { getDb } from './db.ts'
import { captureCard, captureText, openUrl, storePageCapture, type SourceReaders } from './sources.ts'

export type AgentReply = (purpose: 'search' | 'draft', prompt: string) => Promise<{ model: string; reply: string }>

let openDepth = 0

export async function allowingEveryItem<T>(work: () => Promise<T>): Promise<T> {
  openDepth += 1
  try {
    return await work()
  } finally {
    openDepth -= 1
  }
}

export function researchView(candidateId: string): ResearchView {
  const item = subject(candidateId)
  const scopes = itemScopes(item)
  const rows = readSources()
  const sources = rows.filter((row) => row.candidateId === item.id)
  const shared = rows.filter((row) => row.scope && matches(row.scope, scopes) && row.candidateId !== item.id)
  return {
    candidateId: item.id,
    name: item.name,
    itemType: item.itemType,
    subtype: item.subtype,
    characterId: item.characterId,
    sources: sources.map(markCard),
    shared: shared.map(markCard),
    scopes,
    draft: showDraft(readDraft(item.id)),
    canWrite: sources.some((row) => !row.rejected && row.via === 'fetch'),
  }
}

const ACTION_SKILL: Record<string, { name: string; who: string; wiki?: string; lootlemon?: string }> = {
  lilith: {
    name: 'Phasewalk',
    who: 'Lilith',
    wiki: 'https://borderlands.fandom.com/wiki/Phasewalk',
    lootlemon: 'https://www.lootlemon.com/skill/phasewalk-lilith',
  },
  roland: { name: 'Scorpio', who: 'Roland' },
  mordecai: { name: 'Bloodwing', who: 'Mordecai' },
  brick: { name: 'Berserk', who: 'Brick' },
}

function draftFocus(item: { itemType: string; name: string; characterId: string | null }): string[] {
  if (item.itemType !== 'artifact' || !item.characterId) return []
  const skill = ACTION_SKILL[item.characterId]
  if (!skill) return []
  return [
    `This row is ${skill.who}'s ${item.name} artifact. It changes ${skill.name}, ${skill.who}'s action skill.`,
    `From each fetched page, keep what is true of ${skill.who}'s ${item.name} artifact and of ${skill.name}. Leave out the parts about other characters or other elements.`,
  ]
}

function captureExpect(url: string, item: { name: string; itemType: string; characterId: string | null }): string {
  if (pageNames(url, item.name)) return item.name
  if (item.itemType === 'artifact' && item.characterId && url.includes('/skill/')) {
    const skill = ACTION_SKILL[item.characterId]
    if (skill && pageNames(url, skill.name)) return skill.name
  }
  return ''
}

function artifactLines(item: { itemType: string; characterId: string | null }): string[] {
  if (item.itemType !== 'artifact' || !item.characterId) return []
  const skill = ACTION_SKILL[item.characterId]
  if (!skill) return []
  const lines = [
    `This artifact improves ${skill.name}, ${skill.who}'s action skill. Include that skill's wiki page and its LootLemon skill page.`,
  ]
  if (skill.wiki) lines.push(`The action skill wiki page is ${skill.wiki}.`)
  if (skill.lootlemon) lines.push(`The action skill LootLemon page is ${skill.lootlemon}.`)
  lines.push(
    'Keep an overview of Borderlands 1 artifacts when you find one.',
    'Do not return an elemental-damage page, a skill-tree page, or a page that only shares the artifact name.',
  )
  return lines
}

export async function findPages(candidateId: string, replyWith?: AgentReply): Promise<ResearchView> {
  const item = subject(candidateId)
  const { reply } = await ask(
    'search',
    [
      `Find pages that help write the catalogue draft for one Borderlands 1 ${item.pilot.noun}.`,
      `Name: ${item.name}`,
      `It is a ${item.pilot.kind}.`,
      'Use the item’s own page when one exists.',
      'A common item often has no page of its own. Then return an overview of that kind of item, and a specific example that works the same way.',
      'Return every useful page, up to six from each site.',
      'Return JSON only, with no markdown:',
      `{"wiki":["https://borderlands.fandom.com/wiki/Page"],"lootlemon":["https://www.lootlemon.com${item.pilot.lootlemon}slug"]}`,
      siteRule(item),
      ...ownPageLines(item),
      ...artifactLines(item),
      'Use an empty list when you cannot find a useful page. Do not invent a URL. The LootLemon URL named above is the one to check. Do not return a search page.',
    ].join('\n'),
    replyWith,
  )
  const urls = pagesIn(reply)
  const own = ownLootlemon(item)
  const confirmed = await confirmedOwnPage(item)
  if (confirmed && !urls.some((page) => page.url === confirmed)) urls.unshift({ site: 'lootlemon', url: confirmed })
  if (!urls.length) throw new Error(`The agent did not find a useful page.\n\n${clip(reply)}`)
  const scopes = itemScopes(item)
  const existing = readSources()
  for (const page of urls) {
    const prior = existing.find((row) => row.url === page.url)
    if (prior?.rejected && prior.candidateId === item.id) continue
    if (prior?.scope && matches(prior.scope, scopes)) continue
    if (prior && !prior.rejected) {
      if (!prior.scope && prior.candidateId !== item.id && page.url === own) {
        writeSource({ ...prior, candidateId: item.id })
      }
      continue
    }
    writeSource(blankSource(item.id, page.site, page.url))
  }
  return researchView(item.id)
}

export function visibleSources(candidateId: string): ItemSource[] {
  return readSources().filter((row) => row.candidateId === candidateId)
}

export function clearStaleFindAttention(candidateId: string): void {
  if (!visibleSources(candidateId).some((row) => !row.rejected)) return
  const row = getDb().prepare('SELECT body FROM attention WHERE candidate_id = ?').get(candidateId) as
    | { body: string }
    | undefined
  if (!row) return
  try {
    const body = JSON.parse(row.body) as { step?: string }
    if (body.step !== 'find-pages') return
  } catch {
    return
  }
  getDb().prepare('DELETE FROM attention WHERE candidate_id = ?').run(candidateId)
}

export function addSource(candidateId: string, rawUrl: string): ResearchView {
  const item = subject(candidateId)
  const accepted = acceptUrl('wiki', rawUrl) ?? acceptUrl('lootlemon', rawUrl)
  if (!accepted) throw new Error('Use a Borderlands Wiki page or a LootLemon weapon or shield page.')
  const existing = readSources()
  const prior = existing.find((row) => row.url === accepted.url)
  if (prior?.rejected && prior.candidateId === item.id) throw new Error('That URL stays rejected.')
  if (prior?.scope && matches(prior.scope, itemScopes(item))) throw new Error('That URL is already shared.')
  if (prior && !prior.rejected) throw new Error('That URL is already saved.')
  writeSource(blankSource(item.id, accepted.site, accepted.url))
  return researchView(item.id)
}

export function rejectSource(sourceId: string, viewerId = ''): ResearchView {
  const source = mustSource(sourceId)
  const owner = source.candidateId ?? viewer(viewerId)
  if (source.candidateId) subject(source.candidateId)
  writeSource({ ...source, rejected: true })
  return researchView(owner)
}

export function restoreSource(sourceId: string, viewerId = ''): ResearchView {
  const source = mustSource(sourceId)
  if (!source.rejected) throw new Error('That URL is not rejected.')
  const owner = source.candidateId ?? viewer(viewerId)
  if (source.candidateId) subject(source.candidateId)
  writeSource({ ...source, rejected: false })
  return researchView(owner)
}

export function removeShared(sourceId: string, viewerId = ''): ResearchView {
  const source = mustSource(sourceId)
  if (source.candidateId) throw new Error('Reject an item URL. Remove is for a shared page.')
  const owner = viewer(viewerId)
  getDb().prepare('DELETE FROM sources WHERE id = ?').run(sourceId)
  return researchView(owner)
}

export function shareSource(sourceId: string, kind: unknown, value: unknown): ResearchView {
  const source = mustSource(sourceId)
  if (!source.candidateId) throw new Error('That URL is already shared.')
  const item = subject(source.candidateId)
  const scope = itemScopes(item).find((entry) => entry.kind === kind && entry.value === value)
  if (!scope) throw new Error('Choose a scope this weapon matches.')
  writeSource({ ...source, candidateId: null, scope, rejected: false })
  return researchView(item.id)
}

export function markSourceStale(sourceId: string): void {
  const source = mustSource(sourceId)
  writeSource({ ...source, stale: true })
}

export async function fetchItemSource(sourceId: string, readers: SourceReaders = {}, viewerId = ''): Promise<ResearchView> {
  const source = mustSource(sourceId)
  const owner = source.candidateId ?? viewer(viewerId)
  try {
    const item = source.candidateId ? subject(source.candidateId) : null
    const stored = await storePageCapture(source.id, source.site, source.url, readers, item ? captureExpect(source.url, item) : '')
    writeSource({
      ...source,
      fact: stored.fact,
      via: 'fetch',
      capturedAt: new Date().toISOString(),
      signal: stored.signal,
      error: null,
      stale: false,
    })
  } catch (error) {
    writeSource({ ...source, error: error instanceof Error ? error.message : String(error) })
  }
  return researchView(owner)
}

export async function openItemSource(sourceId: string): Promise<void> {
  const source = mustSource(sourceId)
  await openUrl(source.url)
}

export async function writeDraft(
  candidateId: string,
  replyWith?: AgentReply,
  mode?: { keepApproved?: boolean },
): Promise<ResearchView> {
  const view = researchView(candidateId)
  if (view.draft?.approved && !mode?.keepApproved) {
    throw new Error('This draft is approved. A new proposal will not replace it.')
  }
  if (!view.canWrite) throw new Error('Fetch a saved page before writing the draft.')
  const item = subject(view.candidateId)
  const records = recordText(view.candidateId)
  const evidence = [
    ...view.sources.filter((row) => !row.rejected && row.via),
    ...view.shared.filter((row) => !row.rejected && row.via),
  ]
  const cardImage = firstCard(view.sources) ?? firstCard(view.shared)
  const { model, reply } = await ask(
    'draft',
    [
      `Write the catalogue draft for the Borderlands 1 ${item.pilot.noun} ${view.name}.`,
      ...draftFocus(item),
      'Every source below was fetched for this item. Use each one. A heading, a site section, or a fact label is not a reason to skip a page.',
      'A page may also cover other things. Keep the parts that are about this item.',
      'Use British spelling. Write sentences that belong to this catalogue.',
      'Do not copy a sentence from the sources. Do not quote the wiki or LootLemon.',
      'Leave a field empty when the evidence does not support it.',
      'Return JSON only, with no markdown:',
      cardPrompt(item),
      ...cardLines(cardImage),
      'summary is one sentence. description is two or three sentences.',
      'notes is a bug, a quirk, or an exception that does not belong in the description. Leave notes empty when there is nothing of that kind. Do not put the summary, the red text, a card number, or a fact that already has its own field into notes.',
      '',
      'Game records:',
      records,
      '',
      ...evidence.flatMap((row) => [
        `Source ${row.url}${row.scope ? ` shared as ${row.scope.kind} ${row.scope.value}` : ''}`,
        clip(captureText(row.id)),
        '',
      ]),
    ].join('\n'),
    replyWith,
    Boolean(cardImage),
  )
  const body = jsonObject(reply) as Record<string, unknown>
  const draft: WeaponDraft = {
    candidateId: view.candidateId,
    name: view.name,
    summary: text(body.summary),
    description: text(body.description),
    notes: text(body.notes),
    manufacturer: text(body.manufacturer),
    element: text(body.element),
    rarity: text(body.rarity),
    damage: text(body.damage),
    card: cardFrom(body.card),
    approved: Boolean(mode?.keepApproved && view.draft?.approved),
    model,
  }
  if (!draft.summary && !draft.description) throw new Error('The agent returned an empty draft.')
  const previous = readDraft(view.candidateId)
  storeDraft({
    ...draft,
    held: mode?.keepApproved ? (previous?.held ?? (previous ? fields(previous) : undefined)) : undefined,
  })
  return researchView(view.candidateId)
}

export function saveDraft(candidateId: string, patch: Partial<WeaponDraft>): ResearchView {
  const weapon = subject(candidateId)
  const current = readDraft(weapon.id)
  const next: StoredDraft = {
    candidateId: weapon.id,
    name: weapon.name,
    summary: text(patch.summary ?? current?.summary),
    description: text(patch.description ?? current?.description),
    notes: text(patch.notes ?? current?.notes),
    manufacturer: text(patch.manufacturer ?? current?.manufacturer),
    element: text(patch.element ?? current?.element),
    rarity: text(patch.rarity ?? current?.rarity),
    damage: text(patch.damage ?? current?.damage),
    card: cardFrom({ ...current?.card, ...patch.card }),
    approved: current?.approved ?? false,
    model: current?.model ?? null,
    held: current?.approved ? current.held : undefined,
  }
  storeDraft(next)
  return researchView(weapon.id)
}

export function approveDraft(candidateId: string): ResearchView {
  const weapon = subject(candidateId)
  const current = readDraft(weapon.id)
  if (!current) throw new Error('There is no draft to approve.')
  storeDraft({ ...current, approved: true, held: fields(current) })
  return researchView(weapon.id)
}

export function unapproveDraft(candidateId: string): ResearchView {
  const weapon = subject(candidateId)
  const current = readDraft(weapon.id)
  if (!current?.approved) throw new Error('That draft is not approved.')
  const held = current.held ?? fields(current)
  storeDraft({ ...current, ...held, approved: false, held: undefined })
  return researchView(weapon.id)
}

async function ask(
  purpose: 'search' | 'draft',
  prompt: string,
  replyWith?: AgentReply,
  readImage = false,
): Promise<{ model: string; reply: string }> {
  if (replyWith) return replyWith(purpose, prompt)
  return completeAgent(getAgent(), prompt, purpose, { readImage })
}

function markCard(row: ItemSource): ItemSource {
  return captureCard(row.id) ? { ...row, card: true } : row
}

function firstCard(rows: { id: string; rejected?: boolean; via?: string | null; site?: string }[]): string | null {
  for (const row of rows) {
    if (row.rejected || !row.via || row.site !== 'lootlemon') continue
    const file = captureCard(row.id)
    if (file) return file
  }
  return null
}

function cardLines(file: string | null): string[] {
  if (!file) return []
  return [
    `God-roll card image. Read this file and no other file: ${file}`,
    'The image is one example card. Copy the level requirement, damage, accuracy, fire rate and magazine from the numbers printed on it.',
    'The x1 to x4 mark is the tech rating on that card. When the two ends of the rating differ, put the mark in multiplier. When the image shows one rating and no spread, put that same number in multiplierMin and multiplierMax.',
    'An xN beside the damage is the projectile count. Leave the projectile fields empty when the card shows none.',
    'A shield card shows level, capacity and recharge rate. It has no recharge delay.',
    'Do not invent a number that is not printed on the image. Red text is not a card figure. A spread still comes from the page text, not from this one card.',
  ]
}

type Subject = {
  id: string
  name: string
  path: string
  itemType: string
  subtype: string | null
  characterId: string | null
  pilot: Pilot
}

function subject(candidateId: string): Subject {
  const row = getDb()
    .prepare(
      `SELECT c.id AS id, c.name AS name, c.path AS path, c.item_type AS itemType, c.subtype AS subtype,
              c.character_id AS characterId, r.character_set AS characterSet, r.character_id AS overrideCharacter,
              r.type_set AS typeSet, r.item_type AS overrideType, r.subtype AS overrideSubtype
       FROM candidates c
       LEFT JOIN corrections r ON r.candidate_id = c.id
       WHERE c.id = ? AND IFNULL(r.removed, 0) = 0`,
    )
    .get(candidateId) as
    | {
        id: string
        name: string
        path: string
        itemType: string | null
        subtype: string | null
        characterId: string | null
        characterSet: number | bigint | null
        overrideCharacter: string | null
        typeSet: number | bigint | null
        overrideType: string | null
        overrideSubtype: string | null
      }
    | undefined
  const named = row ? pilotForPath(row.path) : null
  const corrected = Number(row?.typeSet ?? 0) === 1
  const realType = (corrected ? row?.overrideType : row?.itemType) || ''
  const pilot = named ?? (row && openDepth > 0 ? genericPilot(realType) : null)
  if (!row || !pilot) throw new Error('Find pages is only on Hellfire, The Clipper, the Healing Shield, Transfusion, Fireball, Shock, and Catalyst in this pass.')
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    itemType: realType || named?.itemType || '',
    subtype: (corrected ? row.overrideSubtype : row.subtype) ?? named?.subtype ?? null,
    characterId: Number(row.characterSet ?? 0) === 1 ? row.overrideCharacter : row.characterId,
    pilot,
  }
}

function genericPilot(itemType: string): Pilot {
  const known: Record<string, { noun: string; kind: string; lootlemon: string }> = {
    weapon: { noun: 'weapon', kind: 'weapon', lootlemon: '/weapon/' },
    shield: { noun: 'shield', kind: 'shield', lootlemon: '/shield/' },
    'grenade-mod': { noun: 'grenade mod', kind: 'grenade mod', lootlemon: '/grenade-mod/' },
    'class-mod': { noun: 'class mod', kind: 'class mod', lootlemon: '/class-mod/' },
    artifact: { noun: 'artifact', kind: 'artifact', lootlemon: '/artifact/' },
  }
  const match = known[itemType]
  return {
    path: '',
    kind: match?.kind ?? (itemType || 'record'),
    noun: match?.noun ?? 'entry',
    itemType: (match ? itemType : 'weapon') as Pilot['itemType'],
    lootlemon: match?.lootlemon ?? '',
    subtype: null,
    scopes: [],
  }
}

function ownLootlemon(item: Subject): string | null {
  const slug = item.name
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!slug || !item.pilot.lootlemon) return null
  const who = item.itemType === 'class-mod' && item.characterId ? `${slug}-${item.characterId}` : slug
  return `https://www.lootlemon.com${item.pilot.lootlemon}${who}-bl1`
}

async function confirmedOwnPage(item: Subject): Promise<string | null> {
  const url = ownLootlemon(item)
  if (!url || process.env.WORKSHOP_HOME) return null
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'ClaptrapediaWorkshop/0.1' },
      signal: AbortSignal.timeout(15_000),
      redirect: 'follow',
    })
    if (!response.ok) return null
    const text = (await response.text()).toLowerCase()
    if (!text.includes(item.name.toLowerCase())) return null
    return url
  } catch {
    return null
  }
}

function ownPageLines(item: Subject): string[] {
  const url = ownLootlemon(item)
  if (!url) return []
  return [
    `Check this LootLemon URL first: ${url}`,
    'If that page is this item, it must be in the list. A related item, a hybrid, or a part does not replace it.',
    'The wiki page for this item comes first. A boss, a manufacturer, or a different item is extra.',
  ]
}

function siteRule(item: Subject): string {
  if (!item.pilot.lootlemon) return 'Wiki URLs must be on borderlands.fandom.com. Do not return a LootLemon URL.'
  if (item.itemType === 'artifact') {
    return 'Wiki URLs must be on borderlands.fandom.com. LootLemon URLs must be an artifact page or that action skill page on www.lootlemon.com.'
  }
  return `Wiki URLs must be on borderlands.fandom.com. LootLemon URLs must be ${item.pilot.noun} pages on www.lootlemon.com.`
}

function viewer(viewerId: string): string {
  if (viewerId) return subject(viewerId).id
  const row = getDb()
    .prepare(
      `SELECT c.id AS id FROM candidates c
       LEFT JOIN corrections cor ON cor.candidate_id = c.id
       WHERE lower(c.path) LIKE '%titlem_maliwan1_hellfire' AND IFNULL(cor.removed, 0) = 0`,
    )
    .get() as { id: string } | undefined
  if (!row) throw new Error('That item is not in the working set.')
  return row.id
}

function itemScopes(item: Subject): SourceScope[] {
  const scopes: SourceScope[] = [
    { kind: 'game', value: 'borderlands' },
    { kind: 'item-type', value: item.itemType },
  ]
  if (item.subtype) scopes.push({ kind: 'subtype', value: item.subtype })
  scopes.push(...item.pilot.scopes)
  return scopes
}

function matches(scope: SourceScope, scopes: SourceScope[]): boolean {
  return scopes.some((item) => item.kind === scope.kind && item.value === scope.value)
}

function pagesIn(reply: string): { site: SourceSite; url: string }[] {
  let body: { wiki?: unknown; lootlemon?: unknown } = {}
  try {
    body = jsonObject(reply) as { wiki?: unknown; lootlemon?: unknown }
  } catch {
    body = {}
  }
  const chosen = collect(body)
  if (chosen.length) return chosen
  const found: { site: SourceSite; url: string }[] = []
  for (const match of reply.matchAll(/https?:\/\/[^\s"'<>)\]]+/g)) {
    const raw = match[0].replace(/[.,]$/, '')
    for (const site of ['wiki', 'lootlemon'] as const) pushUrl(found, acceptUrl(site, raw))
  }
  return found
}

function collect(body: { wiki?: unknown; lootlemon?: unknown }): { site: SourceSite; url: string }[] {
  const found: { site: SourceSite; url: string }[] = []
  for (const site of ['wiki', 'lootlemon'] as const) {
    const values = Array.isArray(body[site]) ? body[site] : [body[site]]
    for (const value of values) pushUrl(found, acceptUrl(site, value))
  }
  return found
}

function pushUrl(found: { site: SourceSite; url: string }[], accepted: { site: SourceSite; url: string } | null): void {
  if (!accepted || found.some((item) => item.url === accepted.url)) return
  if (found.filter((item) => item.site === accepted.site).length >= 6) return
  found.push(accepted)
}

function pageNames(url: string, name: string): boolean {
  const slug = name
    .replace(/['’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (!slug) return false
  return decodeURIComponent(url).toLowerCase().includes(slug)
}

function acceptUrl(site: SourceSite, value: unknown): { site: SourceSite; url: string } | null {
  if (typeof value !== 'string' || !value.trim()) return null
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (site === 'wiki' && url.hostname === 'borderlands.fandom.com' && url.pathname.startsWith('/wiki/') && url.pathname.length > 6) {
    const page = decodeURIComponent(url.pathname.slice('/wiki/'.length))
    if (/^(special:|category:|file:|template:)/i.test(page)) return null
    return { site, url: url.toString() }
  }
  if (
    site === 'lootlemon' &&
    (url.hostname === 'www.lootlemon.com' || url.hostname === 'lootlemon.com') &&
    ['/weapon/', '/shield/', '/grenade-mod/', '/grenade/', '/class-mod/', '/artifact/', '/skill/'].some((prefix) =>
      url.pathname.startsWith(prefix),
    ) &&
    url.pathname.length > 8
  ) {
    return { site, url: url.toString() }
  }
  return null
}

function blankSource(candidateId: string, site: SourceSite, url: string): ItemSource {
  return {
    id: `src-${createHash('sha256').update(url).digest('hex').slice(0, 16)}`,
    candidateId,
    site,
    url,
    rejected: false,
    scope: null,
    fact: null,
    via: null,
    capturedAt: null,
    signal: null as SourceSignal | null,
    error: null,
  }
}

function readSources(): ItemSource[] {
  const rows = getDb().prepare(`SELECT id, body FROM sources WHERE id LIKE 'src-%'`).all() as { id: string; body: string }[]
  return rows.flatMap((row) => {
    try {
      return [JSON.parse(row.body) as ItemSource]
    } catch {
      return []
    }
  })
}

function mustSource(id: string): ItemSource {
  const source = readSources().find((row) => row.id === id)
  if (!source) throw new Error('Unknown source.')
  return source
}

function writeSource(source: ItemSource): void {
  getDb()
    .prepare(
      `INSERT INTO sources (id, body) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
    )
    .run(source.id, JSON.stringify(source))
}

type HeldFields = {
  summary: string
  description: string
  notes: string
  manufacturer: string
  element: string
  rarity: string
  damage: string
  card: ItemCard
  model: string | null
}

type StoredDraft = WeaponDraft & { held?: HeldFields }

function fields(draft: WeaponDraft): HeldFields {
  return {
    summary: draft.summary,
    description: draft.description,
    notes: draft.notes,
    manufacturer: draft.manufacturer,
    element: draft.element,
    rarity: draft.rarity,
    damage: draft.damage,
    card: draft.card,
    model: draft.model,
  }
}

export function blankCard(): ItemCard {
  return {
    level: '',
    damage: '',
    accuracy: '',
    fireRate: '',
    magazine: '',
    capacity: '',
    rechargeRate: '',
    rechargeDelay: '',
    projectileMin: '',
    projectileMax: '',
    projectiles: '',
    multiplierMin: '',
    multiplierMax: '',
    multiplier: '',
    accuracyMin: '',
    accuracyMax: '',
    fireRateMin: '',
    fireRateMax: '',
    magazineMin: '',
    magazineMax: '',
    rechargeDelayMin: '',
    rechargeDelayMax: '',
  }
}

export function cardFrom(value: unknown): ItemCard {
  const body = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const card = blankCard()
  for (const key of Object.keys(card) as (keyof ItemCard)[]) card[key] = text(body[key])
  return card
}

function cardPrompt(item: { itemType: string }): string {
  const base = '{"summary":"","description":"","notes":"","manufacturer":"","element":"","rarity":"","damage":""'
  if (item.itemType === 'weapon') {
    return [
      `${base},"card":{"level":"","damage":"","accuracy":"","fireRate":"","magazine":"","projectileMin":"","projectileMax":"","projectiles":"","multiplierMin":"","multiplierMax":"","multiplier":"","accuracyMin":"","accuracyMax":"","fireRateMin":"","fireRateMax":"","magazineMin":"","magazineMax":""}}`,
      'damage outside card is the wiki span across levels, such as 20-359, when a page prints one. It is not the number on one card.',
      'card is one example card at one printed level. level, damage, accuracy, fireRate and magazine are the figures on that card.',
      'projectileMin and projectileMax are the xN beside damage. Use the same number twice when the count is fixed. projectiles is the count that card picked, and only when the two ends differ.',
      'multiplierMin and multiplierMax are the x1 to x4 tech rating for the element. multiplier is the rating that card picked, and only when the two ends differ.',
      'accuracyMin and accuracyMax, fireRateMin and fireRateMax, magazineMin and magazineMax are the part spread, not the one card. Leave a spread empty when the pages show only one figure.',
      'Do not invent a number. Leave a card field empty when no fetched page prints it.',
    ].join('\n')
  }
  if (item.itemType === 'shield') {
    return [
      `${base},"card":{"level":"","capacity":"","rechargeRate":"","damage":""}}`,
      'card is one shield card. level, capacity and rechargeRate are the figures on that card. A Borderlands 1 shield has no recharge delay, so leave rechargeDelay empty.',
      'damage is set only when the shield itself deals damage.',
      'Do not invent a number. Leave a card field empty when no fetched page prints it.',
    ].join('\n')
  }
  if (item.itemType === 'grenade-mod') {
    return [
      `${base},"card":{"level":"","damage":""}}`,
      'card is one grenade card. level and damage are the figures on that card. damage outside card is a span across levels, when a page prints one.',
      'Do not invent a number. Leave a card field empty when no fetched page prints it.',
    ].join('\n')
  }
  return `${base}}\nThis item has no card roll. Do not return card numbers.`
}

function showDraft(draft: StoredDraft | null): WeaponDraft | null {
  if (!draft) return null
  const { held: _held, ...shown } = draft
  return { ...shown, notes: shown.notes ?? '', card: cardFrom(shown.card) }
}

function readDraft(candidateId: string): StoredDraft | null {
  const row = getDb().prepare('SELECT body FROM drafts WHERE id = ?').get(candidateId) as { body: string } | undefined
  if (!row) return null
  try {
    return JSON.parse(row.body) as StoredDraft
  } catch {
    return null
  }
}

function storeDraft(draft: StoredDraft): void {
  getDb()
    .prepare(
      `INSERT INTO drafts (id, body) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body`,
    )
    .run(draft.candidateId, JSON.stringify(draft))
}

function recordText(candidateId: string): string {
  const rows = getDb()
    .prepare('SELECT record_type, body FROM records WHERE candidate_id = ? ORDER BY sort')
    .all(candidateId) as { record_type: string; body: string | null }[]
  return clip(rows.map((row) => `${row.record_type}\n${row.body ?? ''}`).join('\n'))
}

function clip(value: string): string {
  return value.length > 6000 ? `${value.slice(0, 6000)}\n…` : value
}

function jsonObject(value: string): unknown {
  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('The agent did not return JSON.')
  try {
    return JSON.parse(value.slice(start, end + 1)) as unknown
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'The agent did not return JSON.')
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}
