import { htmlToText } from './text.ts'

/**
 * The Borderlands Wiki on Fandom through the MediaWiki parse API. A browser is not needed.
 * A redirect is followed, and a redirect to a section stores that section.
 */

export const WIKI_HOST = 'borderlands.fandom.com'
const API = `https://${WIKI_HOST}/api.php`
const UA = 'ClaptrapediaWorkshop/1.0 (local catalogue research)'

export function wikiTitle(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.hostname !== WIKI_HOST) return null
    const m = /^\/wiki\/(.+)$/.exec(u.pathname)
    if (m) return decodeURIComponent(m[1]!).replace(/_/g, ' ')
    const t = u.searchParams.get('title')
    return t ? t.replace(/_/g, ' ') : null
  } catch {
    return null
  }
}

export function wikiUrl(title: string): string {
  return `https://${WIKI_HOST}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%28/g, '(').replace(/%29/g, ')')}`
}

async function api<T>(params: Record<string, string>): Promise<T> {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } })
  const body = await res.text()
  if (!res.ok) throw new Error(`The wiki API returned ${res.status} for ${url}\n\n${body.slice(0, 4000)}`)
  let data: T & { error?: { code: string; info: string } }
  try {
    data = JSON.parse(body)
  } catch {
    throw new Error(`The wiki API did not return JSON for ${url}\n\n${body.slice(0, 4000)}`)
  }
  if (data.error) throw new Error(`The wiki API said ${data.error.code}: ${data.error.info} (${url})`)
  return data
}

export type WikiRevision = { title: string; revid: number; timestamp: string; missing: boolean }

/** The change signal: the revision id and timestamp. Checked before downloading the page. */
export async function wikiRevision(title: string): Promise<WikiRevision> {
  const data = await api<{ query: { pages: { title: string; missing?: boolean; revisions?: { revid: number; timestamp: string }[] }[] } }>({
    action: 'query',
    prop: 'revisions',
    titles: title,
    rvprop: 'ids|timestamp',
    redirects: '1',
  })
  const page = data.query.pages[0]
  if (!page || page.missing || !page.revisions?.[0]) return { title, revid: 0, timestamp: '', missing: true }
  return { title: page.title, revid: page.revisions[0].revid, timestamp: page.revisions[0].timestamp, missing: false }
}

/** A page's categories, following a redirect. A Talk page or a subpage has few, so its article's are used when it has none. */
export async function wikiCategories(title: string): Promise<string[]> {
  const get = async (t: string) => {
    const data = await api<{ query: { pages: { categories?: { title: string }[] }[] } }>({ action: 'query', prop: 'categories', titles: t, cllimit: '100', redirects: '1' })
    return (data.query.pages[0]?.categories ?? []).map((c) => c.title)
  }
  const own = await get(title)
  if (own.length) return own
  const article = title.replace(/^Talk:/i, '').split('/')[0]!
  return article !== title ? get(article) : own
}

/**
 * Categories of many pages at once (50 a request), keyed by the title asked for, following
 * redirects. A title the wiki does not have is left out of the map.
 */
export async function wikiCategoriesMany(titles: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  const list = [...new Set(titles)]
  for (let i = 0; i < list.length; i += 50) {
    const batch = list.slice(i, i + 50)
    const cats = new Map<string, string[]>()
    let cont: Record<string, string> = {}
    // Categories come back in pages of 500 across the batch; follow clcontinue until done.
    for (let guard = 0; guard < 20; guard++) {
      const data = await api<{ continue?: Record<string, string>; query: { redirects?: { from: string; to: string }[]; normalized?: { from: string; to: string }[]; pages: { title: string; missing?: boolean; categories?: { title: string }[] }[] } }>({ action: 'query', prop: 'categories', titles: batch.join('|'), cllimit: 'max', redirects: '1', ...cont })
      const q = data.query
      for (const p of q.pages) {
        if (p.missing) continue
        cats.set(p.title, [...(cats.get(p.title) ?? []), ...(p.categories ?? []).map((c) => c.title)])
      }
      const norm = new Map((q.normalized ?? []).map((n) => [n.from, n.to]))
      const redir = new Map((q.redirects ?? []).map((r) => [r.from, r.to]))
      for (const t of batch) {
        const n = norm.get(t) ?? t
        const final = redir.get(n) ?? n
        if (cats.has(final)) out.set(t, cats.get(final)!)
      }
      if (!data.continue?.clcontinue) break
      cont = data.continue
    }
  }
  return out
}

export type WikiPage = {
  title: string
  revid: number
  timestamp: string
  html: string
  text: string
  wikitext: string
  redirectedFrom: string | null
  section: string | null
}

export async function wikiParse(requested: string): Promise<WikiPage> {
  type Parse = { parse: { title: string; revid: number; text: string; wikitext?: string; redirects?: { from: string; to: string; tofragment?: string }[]; sections?: { index: string; line: string; anchor: string }[] } }
  const base = await api<Parse>({ action: 'parse', page: requested, prop: 'text|revid|wikitext|sections', redirects: '1', disableeditsection: '1' })
  const redirect = base.parse.redirects?.[0]
  let html = base.parse.text
  let wikitext = base.parse.wikitext ?? ''
  let section: string | null = null
  if (redirect?.tofragment) {
    const anchor = redirect.tofragment.replace(/ /g, '_')
    const hit = base.parse.sections?.find((s) => s.anchor === anchor || s.line === redirect.tofragment)
    if (hit) {
      const part = await api<Parse>({ action: 'parse', page: base.parse.title, prop: 'text|wikitext', section: hit.index, disableeditsection: '1' })
      html = part.parse.text
      wikitext = part.parse.wikitext ?? wikitext
      section = hit.line
    }
  }
  const revision = await wikiRevision(base.parse.title)
  return {
    title: base.parse.title,
    revid: base.parse.revid,
    timestamp: revision.timestamp,
    html,
    text: `${base.parse.title}${section ? ` § ${section}` : ''}\n\n${htmlToText(html, '.mw-parser-output')}`,
    wikitext,
    redirectedFrom: redirect ? redirect.from : null,
    section,
  }
}

/** The infobox fields in the wikitext, such as manufacturer = Maliwan. */
export function infobox(wikitext: string): Record<string, string> {
  const out: Record<string, string> = {}
  const start = wikitext.search(/\{\{\s*infobox/i)
  if (start < 0) return out
  let depth = 0
  let end = start
  for (let i = start; i < wikitext.length - 1; i++) {
    if (wikitext[i] === '{' && wikitext[i + 1] === '{') {
      depth++
      i++
    } else if (wikitext[i] === '}' && wikitext[i + 1] === '}') {
      depth--
      i++
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  for (const line of wikitext.slice(start, end).split('\n')) {
    const m = /^\s*\|\s*([\w ]+?)\s*=\s*(.*)$/.exec(line)
    if (m && m[2]!.trim()) out[m[1]!.trim()] = m[2]!.replace(/‎/g, '').trim()
  }
  return out
}

/** The wikitext of a page, or null when there is no such page. */
export async function wikiWikitext(title: string): Promise<string | null> {
  try {
    const data = await api<{ parse: { wikitext?: string } }>({ action: 'parse', page: title, prop: 'wikitext', redirects: '1' })
    return data.parse.wikitext ?? null
  } catch {
    return null
  }
}

/** The article's Talk page, when it holds example item cards (the wiki keeps them there). */
export async function cardTalkPage(articleUrl: string): Promise<string | null> {
  const title = wikiTitle(articleUrl)
  if (!title || /^talk:/i.test(title)) return null
  const talk = `Talk:${title}`
  const text = await wikiWikitext(talk)
  if (!text) return null
  return /table row|\|\s*level\s*=|\|\s*damage\s*=|\|\s*capacity\s*=/i.test(text) ? wikiUrl(talk) : null
}

/** The wiki's own search: article titles that exist, for the agent to choose from. */
export async function wikiSearch(text: string, limit = 10): Promise<{ title: string; url: string; snippet: string }[]> {
  try {
    const data = await api<{ query: { search: { title: string; snippet?: string }[] } }>({ action: 'query', list: 'search', srsearch: text, srlimit: String(limit), srnamespace: '0' })
    return data.query.search.map((r) => ({ title: r.title, url: wikiUrl(r.title), snippet: (r.snippet ?? '').replace(/<[^>]+>/g, '').slice(0, 140) }))
  } catch {
    return []
  }
}

/** The subpages of an article, such as Hellfire (Borderlands)/Mechanics. */
export async function wikiSubpages(title: string): Promise<{ title: string; url: string }[]> {
  try {
    const data = await api<{ query: { allpages: { title: string }[] } }>({ action: 'query', list: 'allpages', apprefix: `${title}/`, aplimit: '20' })
    return data.query.allpages.map((p) => ({ title: p.title, url: wikiUrl(p.title) }))
  } catch {
    return []
  }
}

export type WikiPreview = { title: string; infobox: Record<string, string>; lead: string; parts: string[] }

/** Plain text of a wikitext fragment: templates, files and markup dropped, links reduced to their text. */
function plainWikitext(text: string): string {
  let out = text
  for (let i = 0; i < 5 && /\{\{[^{}]*\}\}/.test(out); i++) out = out.replace(/\{\{[^{}]*\}\}/g, '')
  return out
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
}

/**
 * What each title is, from one batched API call: its infobox, the part names the infobox gives,
 * and the first paragraph. Missing titles are left out; a redirect is reported under the title
 * it lands on. The agent sees this because Fandom often refuses to let it open the page.
 */
export async function wikiPreviews(titles: string[]): Promise<Map<string, WikiPreview>> {
  const out = new Map<string, WikiPreview>()
  const unique = [...new Set(titles)]
  for (let i = 0; i < unique.length; i += 50) {
    try {
      const data = await api<{ query: { pages: { title: string; missing?: boolean; revisions?: { slots: { main: { content: string } } }[] }[] } }>({
        action: 'query',
        prop: 'revisions',
        rvprop: 'content',
        rvslots: 'main',
        redirects: '1',
        titles: unique.slice(i, i + 50).join('|'),
      })
      for (const p of data.query.pages) {
        const text = p.revisions?.[0]?.slots.main.content
        if (p.missing || text === undefined) continue
        const box = infobox(text)
        const parts = Object.entries(box)
          .filter(([k]) => /^part\d*$/i.test(k))
          .flatMap(([, v]) => v.split(/[,;<\n]|br\s*\/?>/))
          .map((v) => v.replace(/[^\w]/g, ''))
          .filter(Boolean)
        const lead = plainWikitext(text).replace(/^=+[^=\n]*=+\s*$/gm, '').split(/\n\s*\n|\n==/).map((s) => s.trim()).find((s) => s.length > 40 && !s.startsWith('|')) ?? ''
        out.set(p.title, { title: p.title, infobox: box, lead: lead.replace(/\s*\n\s*/g, ' ').slice(0, 300), parts })
      }
    } catch {
      /* the search results still stand without previews */
    }
  }
  return out
}
