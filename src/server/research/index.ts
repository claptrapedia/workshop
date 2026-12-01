import { parse } from 'node-html-parser'
import { metaGet, metaSet } from '../store/db.ts'
import { capturesFor } from '../sources/captures.ts'
import { normaliseUrl } from '../sources/captures.ts'
import { WIKI_HOST, wikiCategoriesMany, wikiPreviews, wikiSearch, wikiSubpages, wikiTitle, wikiUrl, type WikiPreview } from '../sources/wiki.ts'
import { activeUrls, sourceRows } from './sources.ts'
import { one } from '../store/db.ts'
import { slugify } from '../../shared/vocab.ts'
import { namesBl1, wikiGame } from '../sources/game-check.ts'
import type { Row } from '../library.ts'

/**
 * Where Find pages gets its candidate addresses. Nothing here guesses a URL: every address
 * comes from LootLemon's own sitemap, the wiki's own search and page index, or a link on a
 * page already captured for this entity. The agent then decides which are about the entity.
 */

export type PageCandidate = {
  url: string
  title: string
  from: 'lootlemon sitemap' | 'wiki search' | 'wiki title' | 'wiki subpage' | 'link on a captured page'
  note?: string
  /** Set when the page itself identifies this entity, such as a wiki infobox naming its part. Kept without the agent. */
  match?: string
  /** A LootLemon address that does not say which game it is for (enemy and location pages); its title is checked before it is offered. */
  checkGame?: boolean
  /** Set when the page is left out before the agent sees it, with the reason: another game's page, or a plain title with a Borderlands 1 twin. */
  dropped?: string
}

const SITEMAP = 'https://www.lootlemon.com/sitemap.xml'
const DAY = 24 * 60 * 60 * 1000

let sitemapMemo: { at: number; urls: string[] } | null = null

/** Every LootLemon address, from its sitemap, read at most once a day. */
export async function lootlemonUrls(): Promise<string[]> {
  if (sitemapMemo && Date.now() - sitemapMemo.at < DAY) return sitemapMemo.urls
  const stored = metaGet('lootlemon_sitemap')
  if (stored) {
    const parsed = JSON.parse(stored) as { at: number; urls: string[] }
    if (Date.now() - parsed.at < DAY) return (sitemapMemo = parsed).urls
  }
  try {
    const res = await fetch(SITEMAP, { headers: { 'user-agent': 'Mozilla/5.0 ClaptrapediaWorkshop' } })
    const xml = await res.text()
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.trim())
    if (urls.length) {
      sitemapMemo = { at: Date.now(), urls }
      metaSet('lootlemon_sitemap', JSON.stringify(sitemapMemo))
    }
    return urls
  } catch {
    return sitemapMemo?.urls ?? []
  }
}

function words(text: string): string[] {
  return slugify(text).split('-').filter((w) => w && w !== 'the' && w !== 'of')
}

/** LootLemon pages whose address names this entity, Borderlands 1 pages first. */
export function matchLootlemon(row: Pick<Row, 'name' | 'characterId' | 'group'>, urls: string[]): PageCandidate[] {
  const name = words(row.name)
  if (!name.length) return []
  const scored: { url: string; score: number; checkGame: boolean }[] = []
  for (const url of urls) {
    const path = new URL(url).pathname.split('/').filter(Boolean)
    const last = path[path.length - 1] ?? ''
    const bl1 = last.endsWith('-bl1')
    const parts = last.replace(/-bl1$/, '').split('-')
    if (!name.every((w) => parts.includes(w))) continue
    // Pages for another game are left out; LootLemon marks Borderlands 1 item pages with -bl1.
    // Enemy, mission and location pages (loot-source, location) carry no game in the address,
    // so they are kept here and their page title is checked before the agent sees them.
    const shared = path[0] === 'loot-source' || path[0] === 'location'
    if (!bl1 && !shared && path[0] !== 'class' && path[0] !== 'manufacturer') continue
    let score = 50
    if (parts.join('-') === name.join('-')) score += 40
    if (row.characterId && parts.includes(row.characterId)) score += 20
    score -= parts.length - name.length
    scored.push({ url, score, checkGame: shared && !bl1 })
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((s) => ({ url: normaliseUrl(s.url), title: new URL(s.url).pathname, from: 'lootlemon sitemap' as const, ...(s.checkGame ? { checkGame: true } : {}) }))
}

/** The game a LootLemon page title names, such as "Bone Head • BL1 – Unique Enemy | Lootlemon". */
export function lootlemonTitleGame(title: string): string | null {
  return title.match(/•\s*(BL\d|TPS|TTW|[A-Z]{2,4})\b/)?.[1] ?? null
}

/** A LootLemon page's title, fetched once and kept: a page's game does not change. */
export async function lootlemonTitle(url: string): Promise<string | null> {
  const key = `lootlemon_title:${url}`
  const stored = metaGet(key)
  if (stored) return stored
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) ClaptrapediaWorkshop' } })
    if (!res.ok) return null
    const title = (await res.text()).match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() ?? null
    if (title) metaSet(key, title)
    return title
  } catch {
    return null
  }
}

let titleOf: (url: string) => Promise<string | null> = lootlemonTitle
/** Tests replace the LootLemon title lookup so they do not touch the network. */
export function setLootlemonTitle(fn: typeof titleOf): void {
  titleOf = fn
}

/** Enemy and location pages are shared across games on LootLemon: keep the Borderlands 1 ones, say so, drop the rest. */
export async function checkLootlemonGames(candidates: PageCandidate[]): Promise<PageCandidate[]> {
  const checked = await Promise.all(
    candidates.map(async (c) => {
      if (!c.checkGame) return c
      const title = await titleOf(c.url)
      const { checkGame: _, ...rest } = c
      if (!title) return { ...rest, note: 'the address does not say which game; check the page is Borderlands 1' }
      const game = lootlemonTitleGame(title)
      if (game && game !== 'BL1') return { ...rest, title, dropped: `a ${game} page, not Borderlands 1 (its title: ${title.replace(/\s*\|\s*Lootlemon$/i, '')})` }
      return { ...rest, title, note: `page title: ${title.replace(/\s*\|\s*Lootlemon$/i, '')}` }
    }),
  )
  return checked.filter((c): c is PageCandidate => !!c)
}

/** The game part a row stands for: the last segment of its asset path, such as Title_Firerate1_Havoc. */
export function assetPart(row: Pick<Row, 'pathOriginal'>): string {
  return (row.pathOriginal.split('.').pop() ?? '').replace(/[^\w]/g, '')
}

/** One line on what a wiki page is, for the agent: its infobox type, model, rarity and part, and its first sentence or two. */
export function previewNote(p: WikiPreview): string {
  const box = ['type', 'model', 'rarity', 'manufacturer1', 'manufacturer', 'game'].map((k) => (p.infobox[k] ? `${k.replace(/1$/, '')} ${p.infobox[k]}` : '')).filter(Boolean)
  if (p.parts.length) box.push(`part ${p.parts.join(', ')}`)
  return [box.length ? `infobox: ${box.join(' · ')}` : '', p.lead].filter(Boolean).join(' · ')
}

/**
 * The wiki's own search for the name, the article whose title is the name, and the subpages of
 * that article. Each page comes with what it is (infobox and first lines). A page whose infobox
 * names this row's part is marked as a match.
 */
export async function wikiCandidates(row: Pick<Row, 'name' | 'pathOriginal'>): Promise<PageCandidate[]> {
  const hits = await wikiSearch(row.name, 10)
  const exact = [row.name, `${row.name} (Borderlands)`]
  const lower = row.name.toLowerCase()
  const subs: { title: string; url: string }[] = []
  for (const t of [...new Set([...hits.map((h) => h.title), ...exact])].filter((t) => t.toLowerCase() === lower || t.toLowerCase() === `${lower} (borderlands)`)) {
    subs.push(...(await wikiSubpages(t)))
  }
  const previews = await wikiPreviews([...hits.map((h) => h.title), ...exact, ...subs.map((s) => s.title)])
  const part = assetPart(row).toLowerCase()
  const out: PageCandidate[] = []
  const add = (title: string, from: PageCandidate['from'], snippet?: string) => {
    const p = previews.get(title)
    if (!p && from === 'wiki title') return
    const match = p && part && p.parts.some((x) => x.toLowerCase() === part) ? `the wiki infobox gives this item's part, ${assetPart(row)}` : undefined
    out.push({ url: wikiUrl(p?.title ?? title), title: p?.title ?? title, from, note: p ? previewNote(p) : snippet, match })
  }
  for (const h of hits) add(h.title, 'wiki search', h.snippet)
  for (const t of exact) add(t, 'wiki title')
  for (const s of subs) add(s.title, 'wiki subpage')
  return out
}

const SKIP_NS = /^(file|image|category|special|template|user|user talk|help|forum|message wall|blog|board|mediawiki|module|portal):/i

/** Links on this entity's captured pages to the wiki or LootLemon that name the entity, or are subpages of a stored article. */
export function linkCandidates(id: string, row: Pick<Row, 'name'>): PageCandidate[] {
  const stored = new Set(sourceRows(id).map((s) => s.url))
  const caps = capturesFor(activeUrls(id))
  const nameWords = words(row.name)
  const articles = [...stored].map((u) => wikiTitle(u)).filter((t): t is string => !!t)
  const out = new Map<string, PageCandidate>()
  for (const [pageUrl] of caps) {
    const html = one<{ html: string | null }>('SELECT html FROM captures WHERE url = ?', pageUrl)?.html
    if (!html) continue
    for (const a of parse(html).querySelectorAll('a[href]')) {
      let href = a.getAttribute('href') ?? ''
      if (href.startsWith('/wiki/')) href = `https://${WIKI_HOST}${href}`
      if (href.startsWith('/') && pageUrl.includes('lootlemon.com')) href = `https://www.lootlemon.com${href}`
      let url: string
      try {
        url = normaliseUrl(href)
      } catch {
        continue
      }
      const host = new URL(url).hostname
      if (host !== WIKI_HOST && !host.endsWith('lootlemon.com')) continue
      if (stored.has(url) || out.has(url)) continue
      const title = wikiTitle(url) ?? new URL(url).pathname
      if (SKIP_NS.test(title)) continue
      const subpage = articles.some((t) => title.startsWith(`${t}/`) || title === `Talk:${t}`)
      const named = nameWords.length > 0 && nameWords.every((w) => slugify(title).split('-').includes(w))
      if (!subpage && !named) continue
      out.set(url, { url, title, from: 'link on a captured page', note: a.text.trim().slice(0, 80) })
    }
  }
  return [...out.values()].slice(0, 15)
}

/** Every candidate for one entity, deduplicated, rejected ones left out. */
export async function pageCandidates(id: string, row: Row): Promise<PageCandidate[]> {
  const rejected = new Set(sourceRows(id).filter((s) => s.state === 'rejected').map((s) => s.url))
  const all = [...(await checkLootlemonGames(matchLootlemon(row, await lootlemonUrls()))), ...(await wikiCandidates(row)), ...linkCandidates(id, row)]
  const seen = new Set<string>()
  const unique = all.filter((c) => {
    if (rejected.has(c.url) || seen.has(c.url)) return false
    seen.add(c.url)
    return true
  })
  return checkWikiGames(unique)
}

/** A plain wiki title and its Borderlands 1 twin: Badass Psycho and Badass Psycho (Borderlands). */
const twinOf = (title: string) => (/\(.*\)$/.test(title) || title.includes(':') || title.includes('/') ? null : `${title} (Borderlands)`)

/**
 * Wiki candidates are checked before the agent sees them. A plain title with a "(Borderlands)"
 * twin on the wiki gives way to the twin, unless its own categories name Borderlands 1. Then a
 * page whose categories put it only in another game is marked dropped.
 * A Talk page or a subpage is judged by its article. A matched page is never dropped.
 */
let categoriesOf: (titles: string[]) => Promise<Map<string, string[]>> = wikiCategoriesMany
/** Tests replace the wiki category lookup so they do not touch the network. */
export function setWikiCategories(fn: typeof categoriesOf): void {
  categoriesOf = fn
}

export async function checkWikiGames(candidates: PageCandidate[]): Promise<PageCandidate[]> {
  const titled = candidates.map((c) => ({ c, title: c.dropped ? null : wikiTitle(c.url) }))
  const article = (t: string) => t.replace(/^Talk:/i, '').split('/')[0]!
  const asked = titled.flatMap(({ title }) => (title ? [title, article(title), twinOf(title)].filter((t): t is string => !!t) : []))
  if (!asked.length) return candidates
  let cats: Map<string, string[]>
  try {
    cats = await categoriesOf(asked)
  } catch {
    return candidates // the wiki API is down: offer them all, and the check on store still applies
  }
  const offered = new Set(titled.map(({ title }) => title).filter(Boolean))
  return titled.map(({ c, title }) => {
    if (!title || c.match) return c
    const own = cats.get(title)?.length ? cats.get(title)! : (cats.get(article(title)) ?? [])
    // The Borderlands 1 twin first: a plain page that does not name Borderlands 1 gives way to it.
    const twin = twinOf(title)
    if (twin && cats.has(twin) && !namesBl1(own)) {
      if (!offered.has(twin)) {
        offered.add(twin)
        return { ...c, url: wikiUrl(twin), title: twin, from: 'wiki title', note: `the Borderlands 1 page; ${title} is the general or later-game page` }
      }
      return { ...c, dropped: `the wiki has a Borderlands 1 page for it, ${twin}, and this page does not name Borderlands 1` }
    }
    const game = wikiGame(own)
    return game.ok ? c : { ...c, dropped: game.why }
  })
}
