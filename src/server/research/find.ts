import { findRow, type Row } from '../library.ts'
import { runAgentJson } from '../agents/run.ts'
import { normaliseUrl, siteOf } from '../sources/captures.ts'
import { cardTalkPage, wikiRevision, wikiSearch, wikiTitle } from '../sources/wiki.ts'
import { addSource, scopesOf, sourceRows } from './sources.ts'
import { describeRow } from './evidence.ts'
import { getDraft } from './drafts.ts'
import { log } from '../work.ts'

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

export function findPrompt(row: Row, rejected: string[], existing: string[], wikiHits: { title: string; url: string; snippet: string }[] = []): string {
  return `You are researching one entry for Claptrapedia, a catalogue of Borderlands 1 (Game of the Year Enhanced, including the four DLCs).

Find the pages on LootLemon (www.lootlemon.com) and on the Borderlands Wiki on Fandom (borderlands.fandom.com) that describe this ${kindHint(row)} in Borderlands 1.

${describeRow(row)}

Rules:
- Search the web. Return only addresses you actually found or opened. Do not invent or guess a URL.
- Use the page that describes this entity. A named item, enemy, place or mission uses its own page.
- A common item with no page of its own may use an overview page of that kind, and one specific example page that works the same way.
- The page must be about Borderlands 1, not Borderlands 2, 3, the Pre-Sequel or Tiny Tina. Fandom pages for Borderlands 1 often end in _(Borderlands). LootLemon Borderlands 1 pages usually end in -bl1.
- Do not return a search page, a category page, a list of many unrelated things, or a homepage.
${row.group === 'base' || row.group === 'manufacturer' || row.group === 'character' || row.group === 'skill' ? '- This entry is itself a shared thing (a class, an element, a manufacturer, a skill and so on), so its own page is the page about that thing.' : '- Do not return an element, manufacturer or general mechanics page here. Those are shared pages and are handled separately.'}
- For an item, the wiki often keeps example item cards (level, damage, accuracy, fire rate, magazine, capacity) on the article's Talk page. When the article says examples are on the talk page, or the talk page holds item cards, include that Talk page as well.
- Usually there is one wiki page and one LootLemon page. LootLemon does not cover enemies, places or missions, so for those the wiki is usually the only source.
${rejected.length ? `- The operator rejected these for this entity. Do not return them:\n${rejected.map((u) => `  - ${u}`).join('\n')}\n` : ''}${existing.length ? `- Already stored (you may return them again):\n${existing.map((u) => `  - ${u}`).join('\n')}\n` : ''}
- Fandom often refuses automated page fetches (HTTP 402 or 403). That does not mean the page is missing: return a wiki address you saw in search results or in the list below, and the workshop checks it through the wiki's API.
${wikiHits.length ? `\nWIKI SEARCH RESULTS for "${row.name}" (from the wiki's own search API; every title here exists):\n${wikiHits.map((h) => `- ${h.url}${h.snippet ? ` · ${h.snippet}` : ''}`).join('\n')}\n` : ''}
Reply with JSON only, no prose around it:
{"pages": [{"url": "https://...", "why": "one short line"}], "none_reason": "only when pages is empty: why nothing was found"}`
}

/** True when the page exists: the wiki API knows the title, or the address answers 200. */
export async function pageExists(url: string): Promise<{ ok: boolean; why: string }> {
  const site = siteOf(url)
  try {
    if (site === 'wiki') {
      const title = wikiTitle(url)
      if (!title) return { ok: false, why: 'not a wiki article address' }
      const rev = await wikiRevision(title)
      return rev.missing ? { ok: false, why: 'the wiki has no page with that title' } : { ok: true, why: `revision ${rev.revid}` }
    }
    const res = await fetch(url, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) ClaptrapediaWorkshop' } })
    const ok = res.status >= 200 && res.status < 400
    return { ok, why: `HTTP ${res.status}` }
  } catch (error) {
    return { ok: false, why: (error as Error).message }
  }
}

let check: (url: string) => Promise<{ ok: boolean; why: string }> = pageExists
let talkCheck: (url: string) => Promise<string | null> = cardTalkPage
let searchWiki: (text: string) => Promise<{ title: string; url: string; snippet: string }[]> = (text) => wikiSearch(text)
/** Tests replace the wiki search so they do not touch the network. */
export function setWikiSearch(fn: typeof searchWiki): void {
  searchWiki = fn
}
/** Tests replace the Talk page lookup so they do not touch the network. */
export function setTalkCheck(fn: typeof cardTalkPage): void {
  talkCheck = fn
}
/** Tests replace the existence check so they do not touch the network. */
export function setPageCheck(fn: typeof pageExists): void {
  check = fn
}

export type FindResult = { stored: string[]; rejected: string[]; shared: string[]; dropped: { url: string; why: string }[]; agent: string; model: string; noneReason: string | null }

export async function findPages(id: string): Promise<FindResult> {
  const row = findRow(id)
  if (!row) throw new Error(`There is no candidate ${id}.`)
  const rows = sourceRows(id)
  const rejected = rows.filter((r) => r.state === 'rejected').map((r) => r.url)
  const existing = rows.filter((r) => r.state === 'active').map((r) => r.url)
  const wikiHits = await searchWiki(row.name)
  const result = await runAgentJson({ prompt: findPrompt(row, rejected, existing, wikiHits), step: `finding pages for ${row.name}`, candidateId: id, web: true }, validate)
  const scopes = scopesOf(row, getDraft(id)?.data ?? null)
  const out: FindResult = { stored: [], rejected: [], shared: [], dropped: [], agent: result.agent, model: result.model, noneReason: result.value.none_reason ?? null }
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
    else if (added === 'shared') out.shared.push(url)
  }
  // The wiki keeps an item's example cards on the article's Talk page. When it has them, that page belongs to the item too.
  if (['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact'].includes(row.group)) {
    for (const url of [...out.stored]) {
      if (siteOf(url) !== 'wiki') continue
      const talk = await talkCheck(url)
      if (!talk || rejected.includes(talk)) continue
      const added = addSource(id, talk, 'agent', scopes, 'Example item cards on the wiki talk page.')
      if (added === 'added' || added === 'exists') out.stored.push(talk)
    }
  }
  if (out.dropped.length) {
    log({ level: 'note', action: 'find', candidate_id: id, message: `${row.name} · ${out.dropped.length} address${out.dropped.length > 1 ? 'es' : ''} from the agent did not exist and were not stored.`, detail: out.dropped.map((d) => `${d.url}: ${d.why}`).join('\n') })
  }
  return out
}
