import { all, now, one, run, tx } from '../store/db.ts'
import { captureSummary as summary, capturesFor, normaliseUrl, siteOf } from '../sources/captures.ts'
import { GAME_ID } from '../../shared/vocab.ts'
import { groupKey, groupKeyLabel, topGroup } from '../../shared/groups.ts'
import { findRow, loadRows, type Row } from '../library.ts'
import { getDraft } from './drafts.ts'
import { invalidate, log } from '../work.ts'
import type { Draft } from '../../shared/draft.ts'

/**
 * The pages behind a candidate, and the page library. A rejected URL stays rejected for that
 * candidate. The library is one global list of pages. Each library page is used by any number
 * of places: Everything, a Library group (Weapons, Weapons → SMG, Artifacts → Roland), an
 * element, a manufacturer, or one item. A row gets every library page linked to it or to a
 * place it sits in, each page once. A URL in the library is never also a row's own page:
 * putting it in the library turns every row's own copy into a link.
 */

export type ScopeKind = 'item' | 'game' | 'group' | 'element' | 'manufacturer'
export type Scope = { kind: ScopeKind; value: string }

export const SCOPE_KINDS: ScopeKind[] = ['item', 'game', 'group', 'element', 'manufacturer']

export function scopeLabel(scope: Scope, name?: (id: string) => string | undefined): string {
  if (scope.kind === 'item') return name?.(scope.value) ?? findRow(scope.value)?.name ?? scope.value
  if (scope.kind === 'game') return 'Everything'
  if (scope.kind === 'group') return groupKeyLabel(scope.value)
  return `${scope.kind === 'element' ? 'Element' : 'Manufacturer'} · ${scope.value}`
}

const keyOf = (s: Scope) => `${s.kind}:${s.value}`

/** One level up: Weapons → SMG goes to Weapons, Weapons to Everything. An element or a brand sits under Everything. */
export function parentScope(scope: Scope): Scope | null {
  if (scope.kind === 'game' || scope.kind === 'item') return null
  if (scope.kind === 'group' && scope.value.includes('/')) return { kind: 'group', value: topGroup(scope.value) }
  return { kind: 'game', value: GAME_ID }
}

type RowLike = { id: string; group: string; subtype: string | null; characterId: string | null; family: string | null }
type PageRow = { id: number; url: string; site: string; added_from: string | null; added_at: string }
type LinkRow = { id: number; page_id: number; target_kind: ScopeKind; target_value: string; added_at: string }
type SourceRow = { id: number; candidate_id: string; url: string; site: string; state: string; added_by: string; note: string | null; added_at: string }

const linkScope = (l: LinkRow): Scope => ({ kind: l.target_kind, value: l.target_value })

export function libraryPages(): PageRow[] {
  return all<PageRow>('SELECT * FROM library_pages ORDER BY url')
}

export function libraryLinks(): LinkRow[] {
  return all<LinkRow>('SELECT * FROM library_links ORDER BY id')
}

function pageById(id: number): PageRow {
  const p = one<PageRow>('SELECT * FROM library_pages WHERE id = ?', id)
  if (!p) throw new Error('That page is not in the library any more.')
  return p
}

export function pageByUrl(url: string): PageRow | undefined {
  return one<PageRow>('SELECT * FROM library_pages WHERE url = ?', normaliseUrl(url))
}

export function linksOf(pageId: number): LinkRow[] {
  return all<LinkRow>('SELECT * FROM library_links WHERE page_id = ? ORDER BY id', pageId)
}

/**
 * The places a row matches, lowest first: the row itself, its subgroup, its group, each element
 * and brand on its draft, then Everything.
 */
export function scopesOf(row: RowLike, draft: Draft | null): Scope[] {
  const key = groupKey(row)
  const scopes: Scope[] = [{ kind: 'item', value: row.id }]
  if (key.includes('/')) scopes.push({ kind: 'group', value: key })
  scopes.push({ kind: 'group', value: topGroup(key) })
  if (draft?.kind === 'item') {
    for (const e of draft.elements) scopes.push({ kind: 'element', value: e.element_id })
    for (const m of draft.manufacturers) scopes.push({ kind: 'manufacturer', value: m })
  }
  scopes.push({ kind: 'game', value: GAME_ID })
  return scopes
}

/** Rows by id, loaded once for a library step; a base row is looked up on its own. */
function rowLookup(): (id: string) => Row | null {
  const byId = new Map(loadRows().map((r) => [r.id, r]))
  return (id) => byId.get(id) ?? (id.startsWith('base:') ? findRow(id) : null)
}

export type LibraryMatch = { page: PageRow; link: LinkRow; url: string; label: string; direct: boolean }

/** The library pages a row gets, each page once, named by the lowest place that links it. */
export function matchingLibrary(scopes: Scope[]): LibraryMatch[] {
  const rank = new Map(scopes.map((s, i) => [keyOf(s), i]))
  const pages = new Map(libraryPages().map((p) => [p.id, p]))
  const best = new Map<number, LinkRow>()
  for (const l of libraryLinks()) {
    const r = rank.get(keyOf(linkScope(l)))
    if (r === undefined) continue
    const had = best.get(l.page_id)
    if (!had || r < rank.get(keyOf(linkScope(had)))!) best.set(l.page_id, l)
  }
  return [...best.values()]
    .filter((l) => pages.has(l.page_id))
    .map((l) => ({ page: pages.get(l.page_id)!, link: l, url: pages.get(l.page_id)!.url, label: scopeLabel(linkScope(l)), direct: l.target_kind === 'item' }))
    .sort((a, b) => rank.get(keyOf(linkScope(a.link)))! - rank.get(keyOf(linkScope(b.link)))! || a.url.localeCompare(b.url))
}

/** The library URLs a row gets. */
export function libraryUrls(row: RowLike): string[] {
  return matchingLibrary(scopesOf(row, getDraft(row.id)?.data ?? null)).map((m) => m.url)
}

type Named = { id: string; name: string }

function ensurePage(url: string, from: string | null): PageRow {
  const had = one<PageRow>('SELECT * FROM library_pages WHERE url = ?', url)
  if (had) return had
  run('INSERT INTO library_pages (url, site, added_from, added_at) VALUES (?, ?, ?, ?)', url, siteOf(url), from, now())
  return one<PageRow>('SELECT * FROM library_pages WHERE url = ?', url)!
}

function putLink(pageId: number, scope: Scope): boolean {
  return run('INSERT OR IGNORE INTO library_links (page_id, target_kind, target_value, added_at) VALUES (?, ?, ?, ?)', pageId, scope.kind, scope.value, now()).changes > 0
}

/** Every row that has the URL as its own page loses that copy and links to the library page instead. */
function convertOwners(page: PageRow, lookup: (id: string) => Row | null): Named[] {
  const owners = all<{ candidate_id: string }>(`SELECT candidate_id FROM sources WHERE url = ? AND state = 'active'`, page.url).map((r) => r.candidate_id)
  for (const id of owners) {
    run(`DELETE FROM sources WHERE candidate_id = ? AND url = ? AND state = 'active'`, id, page.url)
    putLink(page.id, { kind: 'item', value: id })
  }
  return owners.map((id) => ({ id, name: lookup(id)?.name ?? id }))
}

export type LibraryOutcome = { pageId: number; url: string; converted: Named[]; label?: string }

/**
 * Move to library: the page leaves the row's own pages and goes in the library, and the row
 * links to it. Any other row that had the same page as its own is linked the same way.
 */
export function moveToLibrary(candidateId: string, rawUrl: string): LibraryOutcome {
  const url = normaliseUrl(rawUrl)
  const lookup = rowLookup()
  const row = lookup(candidateId)
  if (!row) throw new Error(`There is no candidate ${candidateId}.`)
  return tx(() => {
    const page = ensurePage(url, row.name)
    const converted = convertOwners(page, lookup)
    putLink(page.id, { kind: 'item', value: candidateId })
    return { pageId: page.id, url, converted }
  })
}

/** Adds a page to the library by URL. Rows that had it as their own page link to it instead. */
export function addToLibrary(rawUrl: string): LibraryOutcome {
  const url = normaliseUrl(rawUrl)
  const lookup = rowLookup()
  return tx(() => {
    const page = ensurePage(url, null)
    return { pageId: page.id, url, converted: convertOwners(page, lookup) }
  })
}

/** Uses a library page for a place or an item. */
export function linkPage(pageId: number, scope: Scope): LibraryOutcome {
  const page = pageById(pageId)
  const label = scopeLabel(scope)
  if (scope.kind === 'item' && !findRow(scope.value)) throw new Error(`There is no candidate ${scope.value}.`)
  if (!putLink(page.id, scope)) throw new Error(`${label} already uses this page.`)
  return { pageId: page.id, url: page.url, converted: [], label }
}

/** Stops one place or item using a library page. The page stays in the library. */
export function unlink(linkId: number): { url: string; label: string } {
  const l = one<LinkRow>('SELECT * FROM library_links WHERE id = ?', linkId)
  if (!l) throw new Error('That link is not there any more.')
  run('DELETE FROM library_links WHERE id = ?', linkId)
  return { url: pageById(l.page_id).url, label: scopeLabel(linkScope(l)) }
}

/**
 * Take out of the library: each item linked to it gets it back as its own page, and the places
 * that used it stop using it. From an item's References, that item keeps it as its own page
 * even when it only had it through a place.
 */
export function takeOut(pageId: number, keepFor?: string): { url: string; restored: Named[]; dropped: string[] } {
  const page = pageById(pageId)
  const lookup = rowLookup()
  return tx(() => {
    const links = linksOf(page.id)
    const restored: Named[] = []
    const owners = links.filter((x) => x.target_kind === 'item').map((x) => x.target_value)
    if (keepFor && !owners.includes(keepFor)) {
      if (!lookup(keepFor)) throw new Error(`There is no candidate ${keepFor}.`)
      owners.push(keepFor)
    }
    for (const id of owners) {
      const r = lookup(id)
      if (!r || r.removed) continue
      // The row it was taken out from keeps it active even if it had once rejected it; the others keep their choice.
      run(
        `INSERT INTO sources (candidate_id, url, site, state, added_by, note, added_at) VALUES (?, ?, ?, 'active', 'operator', NULL, ?)
         ON CONFLICT DO ${id === keepFor ? "UPDATE SET state = 'active'" : 'NOTHING'}`,
        id, page.url, page.site, now(),
      )
      restored.push({ id, name: r.name })
    }
    run('DELETE FROM library_links WHERE page_id = ?', page.id)
    run('DELETE FROM library_pages WHERE id = ?', page.id)
    return { url: page.url, restored, dropped: links.filter((x) => x.target_kind !== 'item').map((x) => scopeLabel(linkScope(x))) }
  })
}

export function sourceRows(candidateId: string): SourceRow[] {
  return all<SourceRow>('SELECT * FROM sources WHERE candidate_id = ? ORDER BY state, site, url', candidateId)
}

export function activeUrls(candidateId: string): string[] {
  return sourceRows(candidateId).filter((r) => r.state === 'active').map((r) => r.url)
}

export type AddResult = 'added' | 'rejected' | 'library' | 'exists' | 'moved'

/**
 * Stores a URL for a candidate. A rejected URL is not added again by a run. A URL that is in the
 * library is linked to the candidate instead of becoming its own page. A URL another row already
 * has as its own page is shared, so it goes in the library ('moved'): that row and this one both
 * link to it there, and any row that finds it later picks it up from the library.
 */
export function addSource(candidateId: string, rawUrl: string, addedBy: 'agent' | 'operator', scopes: Scope[], note?: string): AddResult {
  const url = normaliseUrl(rawUrl)
  const existing = one<SourceRow>('SELECT * FROM sources WHERE candidate_id = ? AND url = ?', candidateId, url)
  if (existing?.state === 'rejected') {
    if (addedBy === 'agent') return 'rejected'
    run(`UPDATE sources SET state = 'active' WHERE id = ?`, existing.id)
    return 'added'
  }
  if (existing) return 'exists'
  const page = pageByUrl(url)
  if (page) {
    if (!matchingLibrary(scopes).some((m) => m.page.id === page.id)) putLink(page.id, { kind: 'item', value: candidateId })
    return 'library'
  }
  const others = all<{ candidate_id: string }>(`SELECT candidate_id FROM sources WHERE url = ? AND state = 'active' AND candidate_id != ?`, url, candidateId)
  if (others.length) {
    const lookup = rowLookup()
    const converted = tx(() => {
      const shared = ensurePage(url, lookup(others[0]!.candidate_id)?.name ?? null)
      const moved = convertOwners(shared, lookup)
      putLink(shared.id, { kind: 'item', value: candidateId })
      return moved
    })
    const name = lookup(candidateId)?.name ?? candidateId
    log({ level: 'success', action: 'library', candidate_id: candidateId, message: `${url} is shared: ${converted.map((r) => r.name).join(', ')} already had it, so it went in the page library. ${name} and ${converted.length === 1 ? 'it' : 'they'} use it from there.` })
    invalidate('library')
    return 'moved'
  }
  run('INSERT INTO sources (candidate_id, url, site, state, added_by, note, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)', candidateId, url, siteOf(url), 'active', addedBy, note ?? null, now())
  return 'added'
}

export function rejectSource(candidateId: string, url: string): void {
  const changed = run(`UPDATE sources SET state = 'rejected' WHERE candidate_id = ? AND url = ?`, candidateId, url).changes
  if (!changed) run('INSERT INTO sources (candidate_id, url, site, state, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)', candidateId, url, siteOf(url), 'rejected', 'operator', now())
}

export function restoreSource(candidateId: string, url: string): void {
  run(`UPDATE sources SET state = 'active' WHERE candidate_id = ? AND url = ?`, candidateId, url)
}

export type SourceView = { url: string; site: string; state: string; addedBy: string; note: string | null; capture: ReturnType<typeof summary> }
export type UseView = { id: number; scope: Scope; label: string; covers: number }
export type LibraryView = { id: number; url: string; site: string; capture: ReturnType<typeof summary>; addedFrom: string | null; uses: UseView[]; covers: number }
/** A library page as a row sees it: which link brings it here, and who else uses it. */
export type LibraryHit = LibraryView & { via: UseView; direct: boolean }

function useView(l: LinkRow, name: (id: string) => string | undefined, covers = 0): UseView {
  return { id: l.id, scope: linkScope(l), label: scopeLabel(linkScope(l), name), covers }
}

export function sourcesView(candidateId: string, scopes: Scope[]): { own: SourceView[]; rejected: SourceView[]; library: LibraryHit[] } {
  const rows = sourceRows(candidateId)
  const view = (r: SourceRow): SourceView => ({ url: r.url, site: r.site, state: r.state, addedBy: r.added_by, note: r.note, capture: summary(r.url) })
  const lookup = rowLookup()
  const name = (id: string) => lookup(id)?.name
  const own = rows.filter((r) => r.state === 'active').map(view)
  const ownUrls = new Set(own.map((o) => o.url))
  return {
    own,
    rejected: rows.filter((r) => r.state === 'rejected').map(view),
    library: matchingLibrary(scopes)
      .filter((m) => !ownUrls.has(m.url))
      .map((m) => ({ id: m.page.id, url: m.url, site: m.page.site, capture: summary(m.url), addedFrom: m.page.added_from, uses: linksOf(m.page.id).map((l) => useView(l, name)), covers: 0, via: useView(m.link, name), direct: m.direct })),
  }
}

/** The whole library, for the Sources tab and the Library groups. covers: how many working rows get each page, and through each link. */
export function libraryView(rows: RowLike[] = []): LibraryView[] {
  const lookup = rowLookup()
  const name = (id: string) => lookup(id)?.name
  const scopeSets = rows.map((r) => new Set(scopesOf(r, getDraft(r.id)?.data ?? null).map(keyOf)))
  const links = libraryLinks()
  return libraryPages().map((p) => {
    const mine = links.filter((l) => l.page_id === p.id)
    const keys = mine.map((l) => keyOf(linkScope(l)))
    return {
      id: p.id,
      url: p.url,
      site: p.site,
      capture: summary(p.url),
      addedFrom: p.added_from,
      uses: mine.map((l, i) => useView(l, name, scopeSets.filter((s) => s.has(keys[i]!)).length)),
      covers: scopeSets.filter((s) => keys.some((k) => s.has(k))).length,
    }
  })
}

/** The captures an item's own active pages hold. A source with no capture is not ready. */
export function ownCaptures(candidateId: string) {
  return capturesFor(activeUrls(candidateId))
}
