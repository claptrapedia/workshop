import { findRow, type Row } from '../library.ts'
import { runAgentJson } from '../agents/run.ts'
import { normaliseUrl, siteOf } from '../sources/captures.ts'
import { cardTalkPage, wikiCategories, wikiRevision, wikiTitle } from '../sources/wiki.ts'
import { lootlemonGame, wikiGame } from '../sources/game-check.ts'
import { linkCandidates, pageCandidates, type PageCandidate } from './index.ts'
import { addSource, matchingLibrary, scopesOf, sourceRows } from './sources.ts'
import { describeRow } from './evidence.ts'
import { getDraft } from './drafts.ts'
import { log } from '../work.ts'
import { now, run } from '../store/db.ts'

/**
 * Find pages: the selected agent searches LootLemon and the wiki and returns the pages that
 * describe the entity. The workshop checks each address exists before storing it, never
 * invents one, and never stores a URL the operator rejected for this candidate.
 */

type Reply = { pages: { url: string; why: string }[]; none_reason?: string }

function validate(value: unknown): Reply {
  const v = value as Reply
  if (!v || !Array.isArray(v.pages)) throw new Error('Expected {"pages": [...]}')
  for (const p of v.pages) if (typeof p?.url !== 'string') throw new Error('Each page needs a url')
  return v
}

function kindHint(row: Row): string {
  switch (row.group) {
    case 'weapon':
    case 'shield':
    case 'grenade-mod':
    case 'class-mod':
    case 'artifact':
      return 'item'
    case 'enemy':
      return 'enemy'
    case 'location':
      return 'location'
    case 'mission':
      return 'mission'
    case 'base':
      return `shared catalogue row (${row.className.replace(/_/g, ' ').replace(/s$/, '')})`
    case 'skill':
      return 'player skill'
    default:
      return row.group
  }
}

export function findPrompt(row: Row, rejected: string[], existing: string[], candidates: PageCandidate[] = [], library: { url: string; label: string }[] = []): string {
  candidates = candidates.filter((c) => !c.dropped)
  return `You are researching one entry for Claptrapedia, a catalogue of Borderlands 1 (Game of the Year Enhanced, including the four DLCs).

Find the pages on LootLemon (www.lootlemon.com) and on the Borderlands Wiki on Fandom (borderlands.fandom.com) that describe this ${kindHint(row)} in Borderlands 1.

${describeRow(row)}

Rules:
- Search the web. Return only addresses you actually found or opened. Do not invent or guess a URL.
- Use the page that describes this entity. A named item, enemy, place or mission uses its own page.
- A common item with no page of its own may use an overview page of that kind, and one specific example page that works the same way.
- The page must be about Borderlands 1 (the base game, Game of the Year or Enhanced, and its four DLCs: The Zombie Island of Dr. Ned, Mad Moxxi's Underdome Riot, The Secret Armory of General Knoxx, Claptrap's New Robot Revolution). Not Borderlands 2, 3 or 4, the Pre-Sequel, Tiny Tina or Tales. Many names come back in later games (Raider, Thug, Psycho, Scar), so a page with the right name can be the wrong game: check the page itself. A wiki page for Borderlands 1 sits in categories such as Appears in Borderlands or Borderlands characters, and its infobox lists Borderlands as the game; Fandom pages for Borderlands 1 often end in _(Borderlands). LootLemon Borderlands 1 item pages end in -bl1, and its enemy and place pages say BL1 in the title. The workshop checks the game of every page and drops the ones for another game.
- Do not return a search page, a category page, a list of many unrelated things, or a homepage.
${row.group === 'base' || row.group === 'manufacturer' || row.group === 'character' || row.group === 'skill' ? '- This entry is itself a shared thing (a class, an element, a manufacturer, a skill and so on), so its own page is the page about that thing.' : '- Do not return an element, manufacturer or general mechanics page here. Those go in the page library and are handled separately.'}
- For an item, the wiki often keeps example item cards (level, damage, accuracy, fire rate, magazine, capacity) on the article's Talk page. When the article says examples are on the talk page, or the talk page holds item cards, include that Talk page as well.
- Keep every page that is about this entity: its own page on each site, a Talk page with its example cards, a Mechanics or other subpage of its article, and for a common item the overview of its kind plus one example. There is no fixed number; some entities have one page and some have five.
- A common (non-unique) weapon or item is often named by the title or prefix the game gives a whole group of them: Havoc is the title of fire-rate support machine guns. The wiki usually has a page for that title as a weapon line, and that page is this entity's own page; keep it alongside any overview page of the titles. Check LootLemon as well, though it rarely has a page for a common item.
- A candidate marked MATCH identifies this exact entity (for example its infobox names this entity's game part). Keep it.
- Leave out a page that only mentions the entity in passing, a list of many things, a page for another game, and a page about something else with a similar name.
- LootLemon also has pages for named enemies and bosses and for quest rewards (www.lootlemon.com/loot-source/...) and for places (www.lootlemon.com/location/...). Those addresses do not end in -bl1 and are shared by every game, so check the page is the Borderlands 1 one (its title says BL1). Keep a named enemy's, mission's or place's LootLemon page alongside its wiki page.
${rejected.length ? `- The operator rejected these for this entity. Do not return them:\n${rejected.map((u) => `  - ${u}`).join('\n')}\n` : ''}${existing.length ? `- Already stored (you may return them again):\n${existing.map((u) => `  - ${u}`).join('\n')}\n` : ''}${library.length ? `- This entity already gets these pages from the page library, so the draft reads them anyway. Do not look for them or return them; spend the search on this entity's own pages:\n${library.map((l) => `  - ${l.url} (${l.label})`).join('\n')}\n` : ''}
- Fandom often refuses automated page fetches (HTTP 402 or 403). That does not mean the page is missing: return a wiki address you saw in search results or in the list below, and the workshop checks it through the wiki's API.
${candidates.length ? `\nCANDIDATE PAGES (every address here exists: from LootLemon's sitemap, the wiki's own search and page index, or a link on a page already captured for this entity). Choose the ones about this entity; you may add others you find by searching.\n${candidates.map((c) => `- ${c.url} · ${c.from}${c.match ? ` · MATCH: ${c.match}` : ''}${c.note ? ` · ${c.note}` : ''}`).join('\n')}\n` : ''}
Reply with JSON only, no prose around it:
{"pages": [{"url": "https://...", "why": "one short line"}], "none_reason": "only when pages is empty: why nothing was found"}`
}

/**
 * True when the page exists and is about Borderlands 1: the wiki API knows the title and its
 * categories do not put it only in another game, or the LootLemon address answers 200 and is
 * not another game's page.
 */
export async function pageExists(url: string): Promise<{ ok: boolean; why: string }> {
  const site = siteOf(url)
  try {
    if (site === 'wiki') {
      const title = wikiTitle(url)
      if (!title) return { ok: false, why: 'not a wiki article address' }
      const rev = await wikiRevision(title)
      if (rev.missing) return { ok: false, why: 'the wiki has no page with that title' }
      const game = wikiGame(await wikiCategories(rev.title))
      return game.ok ? { ok: true, why: `revision ${rev.revid}` } : { ok: false, why: game.why }
    }
    const res = await fetch(url, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) ClaptrapediaWorkshop' } })
    const ok = res.status >= 200 && res.status < 400
    if (!ok) return { ok, why: `HTTP ${res.status}` }
    if (site === 'lootlemon') {
      const title = /<title>([^<]*)<\/title>/i.exec(await res.text())?.[1] ?? null
      const game = lootlemonGame(url, title)
      if (!game.ok) return { ok: false, why: game.why }
    }
    return { ok, why: `HTTP ${res.status}` }
  } catch (error) {
    return { ok: false, why: (error as Error).message }
  }
}

let check: (url: string) => Promise<{ ok: boolean; why: string }> = pageExists
let talkCheck: (url: string) => Promise<string | null> = cardTalkPage
let candidateSource: (id: string, row: Row) => Promise<PageCandidate[]> = pageCandidates
/** Tests replace the page index so they do not touch the network. */
export function setCandidateSource(fn: typeof candidateSource): void {
  candidateSource = fn
}
/** Tests replace the Talk page lookup so they do not touch the network. */
export function setTalkCheck(fn: typeof cardTalkPage): void {
  talkCheck = fn
}
/** Tests replace the existence check so they do not touch the network. */
export function setPageCheck(fn: typeof pageExists): void {
  check = fn
}

/** dropped: addresses left out, with why. before: left out of the list the agent saw; otherwise the agent returned it and the check refused it. */
export type FindResult = { stored: string[]; rejected: string[]; shared: string[]; dropped: { url: string; why: string; before?: boolean }[]; agent: string; model: string; noneReason: string | null }

export async function findPages(id: string): Promise<FindResult> {
  const row = findRow(id)
  if (!row) throw new Error(`There is no candidate ${id}.`)
  const rows = sourceRows(id)
  const rejected = rows.filter((r) => r.state === 'rejected').map((r) => r.url)
  const existing = rows.filter((r) => r.state === 'active').map((r) => r.url)
  const candidates = await candidateSource(id, row)
  const scopes = scopesOf(row, getDraft(id)?.data ?? null)
  const library = matchingLibrary(scopes).map((m) => ({ url: m.url, label: m.direct ? 'linked to this entity' : `for ${m.label}` }))
  const result = await runAgentJson({ prompt: findPrompt(row, rejected, existing, candidates, library), step: `finding pages for ${row.name}`, candidateId: id, web: true }, validate)
  const out: FindResult = { stored: [], rejected: [], shared: [], dropped: candidates.filter((c) => c.dropped).map((c) => ({ url: c.url, why: c.dropped!, before: true })), agent: result.agent, model: result.model, noneReason: result.value.none_reason ?? null }
  for (const page of result.value.pages) {
    let url: string
    try {
      url = normaliseUrl(page.url)
    } catch {
      out.dropped.push({ url: page.url, why: 'not a valid address' })
      continue
    }
    if (rejected.includes(url)) {
      out.rejected.push(url)
      continue
    }
    const exists = existing.includes(url) ? { ok: true, why: 'already stored' } : await check(url)
    if (!exists.ok) {
      out.dropped.push({ url, why: exists.why })
      continue
    }
    const added = addSource(id, url, 'agent', scopes, page.why)
    if (added === 'added' || added === 'exists') out.stored.push(url)
    else if (added === 'rejected') out.rejected.push(url)
    else if (added === 'library' || added === 'moved') out.shared.push(url)
  }
  // A page that names this entity's own game part is its page, whatever the agent judged.
  for (const c of candidates) {
    if (!c.match || rejected.includes(c.url) || out.stored.includes(c.url)) continue
    const added = addSource(id, c.url, 'agent', scopes, `Matched: ${c.match}.`)
    if (added === 'added' || added === 'exists') out.stored.push(c.url)
    else if ((added === 'library' || added === 'moved') && !out.shared.includes(c.url)) out.shared.push(c.url)
  }
  // The wiki keeps an item's example cards on the article's Talk page. When it has them, that page belongs to the item too.
  if (['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact'].includes(row.group)) {
    for (const url of [...out.stored, ...out.shared]) {
      if (siteOf(url) !== 'wiki') continue
      const talk = await talkCheck(url)
      if (!talk || rejected.includes(talk) || out.stored.includes(talk) || out.shared.includes(talk)) continue
      const added = addSource(id, talk, 'agent', scopes, 'Example item cards on the wiki talk page.')
      if (added === 'added' || added === 'exists') out.stored.push(talk)
      else if (added === 'library' || added === 'moved') out.shared.push(talk)
    }
  }
  // Find pages finished for this candidate, whatever it stored.
  run('INSERT INTO finds (candidate_id, found_at, pages) VALUES (?, ?, ?) ON CONFLICT(candidate_id) DO UPDATE SET found_at = excluded.found_at, pages = excluded.pages', id, now(), out.stored.length)
  if (out.dropped.length) {
    log({ level: 'note', action: 'find', candidate_id: id, message: `${row.name} · ${out.dropped.length} address${out.dropped.length > 1 ? 'es' : ''} from the agent did not exist and were not stored.`, detail: out.dropped.map((d) => `${d.url}: ${d.why}`).join('\n') })
  }
  return out
}

type LinkReply = { keep: { url: string; why: string }[] }

/**
 * One hop: links on this entity's captured pages that name it, or are subpages or the Talk page
 * of its article, and are not stored yet. The agent decides which are about it. No web search.
 */
export async function findLinkedPages(id: string): Promise<string[]> {
  const row = findRow(id)
  if (!row) return []
  const links = linkCandidates(id, row)
  if (!links.length) return []
  const prompt = `These links appear on pages already captured for ${row.name}, a Borderlands 1 ${kindHint(row)} on Claptrapedia. Keep only the ones whose whole page is about ${row.name} (such as a Mechanics subpage or a Talk page with its example cards). Leave out pages that only mention it, lists, other games and other things.

${describeRow(row)}

LINKS
${links.map((l) => `- ${l.url}${l.note ? ` · link text: ${l.note}` : ''}`).join('\n')}

Reply with JSON only:
{"keep": [{"url": "https://...", "why": "one short line"}]}`
  const result = await runAgentJson({ prompt, step: `checking the links on the ${row.name} pages`, candidateId: id }, (v) => {
    const r = v as LinkReply
    if (!r || !Array.isArray(r.keep)) throw new Error('Expected {"keep": [...]}')
    return r
  })
  const scopes = scopesOf(row, getDraft(id)?.data ?? null)
  const allowed = new Set(links.map((l) => l.url))
  const added: string[] = []
  for (const k of result.value.keep) {
    let url: string
    try {
      url = normaliseUrl(k.url)
    } catch {
      continue
    }
    if (!allowed.has(url)) continue
    // A link on a Borderlands 1 page can still lead to another game's page.
    if (!(await check(url)).ok) continue
    const result = addSource(id, url, 'agent', scopes, k.why)
    if (result === 'added' || result === 'moved') added.push(url)
  }
  if (added.length) log({ level: 'success', action: 'find', candidate_id: id, message: `${row.name} · ${added.length} more page${added.length > 1 ? 's' : ''} found through links on its captured pages.` })
  return added
}
