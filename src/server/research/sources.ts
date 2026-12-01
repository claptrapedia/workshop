import { all, now, one, run, tx } from '../store/db.ts'
import { captureSummary as summary, capturesFor, normaliseUrl, siteOf } from '../sources/captures.ts'
import { GAME_ID } from '../../shared/vocab.ts'
import { groupKey, groupKeyLabel, topGroup } from '../../shared/groups.ts'
import { findRow, loadRows, type Row } from '../library.ts'
import { getDraft } from './drafts.ts'
import type { Draft } from '../../shared/draft.ts'

/**
 * The pages behind a candidate, and the shared pages. A rejected URL stays rejected for that
 * candidate. A shared page sits on one or more places in the Library tree (Everything, Weapons,
 * Weapons → SMG, Artifacts → Roland, Enemies → Bandits), or on an element or a manufacturer, and
 * applies to every row under that place. It is captured once, and an item gets it once however
 * many of its places share it. Sharing a page takes it off every row's own pages under that
 * place, and off any lower place, so the same page never reaches a draft twice.
 */

export type ScopeKind = 'game' | 'group' | 'element' | 'manufacturer'
export type Scope = { kind: ScopeKind; value: string }

export const SCOPE_KINDS: ScopeKind[] = ['game', 'group', 'element', 'manufacturer']

export function scopeLabel(scope: Scope): string {
  if (scope.kind === 'game') return 'Everything'
  if (scope.kind === 'group') return groupKeyLabel(scope.value)
  return `${scope.kind === 'element' ? 'Element' : 'Manufacturer'} · ${scope.value}`
}

const keyOf = (s: Scope) => `${s.kind}:${s.value}`
const same = (a: Scope, b: Scope) => a.kind === b.kind && a.value === b.value

/** One level up: Weapons → SMG goes to Weapons, Weapons to Everything. An element or a brand sits under Everything. */
export function parentScope(scope: Scope): Scope | null {
  if (scope.kind === 'game') return null
  if (scope.kind === 'group' && scope.value.includes('/')) return { kind: 'group', value: topGroup(scope.value) }
  return { kind: 'game', value: GAME_ID }
}

/** The scope and every place above it. */
function chain(scope: Scope): Scope[] {
  const out: Scope[] = []
  for (let s: Scope | null = scope; s; s = parentScope(s)) out.push(s)
  return out
}

/** The lowest place in the tree a row sits in: Weapons → SMG for Hellfire, Locations for a location. */
export function leafScope(row: RowLike): Scope {
  return { kind: 'group', value: groupKey(row) }
}

type RowLike = { group: string; subtype: string | null; characterId: string | null; family: string | null }
type History = { from: { kind: 'item'; candidateId: string; name: string } | { kind: 'scope'; scope: Scope } | null; removed: string[]; replaced: Scope[] }[]
type SharedRow = { id: number; url: string; site: string; scope_kind: ScopeKind; scope_value: string; history: string; added_at: string }
type SourceRow = { id: number; candidate_id: string; url: string; site: string; state: string; added_by: string; note: string | null; added_at: string }

const scopeOf = (r: SharedRow): Scope => ({ kind: r.scope_kind, value: r.scope_value })
const historyOf = (r: SharedRow): History => JSON.parse(r.history || '[]') as History

export function sharedRows(): SharedRow[] {
  return all<SharedRow>('SELECT * FROM shared_sources ORDER BY scope_kind, scope_value, url')
}

function sharedById(id: number): SharedRow {
  const r = one<SharedRow>('SELECT * FROM shared_sources WHERE id = ?', id)
  if (!r) throw new Error('That shared page is not there any more.')
  return r
}

export function sharesOf(url: string): SharedRow[] {
  return all<SharedRow>('SELECT * FROM shared_sources WHERE url = ?', url)
}

/** The places a row matches: Everything, its group and subgroup, and each element and brand on its draft. */
export function scopesOf(row: RowLike, draft: Draft | null): Scope[] {
  const key = groupKey(row)
  const scopes: Scope[] = [{ kind: 'game', value: GAME_ID }, { kind: 'group', value: topGroup(key) }]
  if (key.includes('/')) scopes.push({ kind: 'group', value: key })
  if (draft?.kind === 'item') {
    for (const e of draft.elements) scopes.push({ kind: 'element', value: e.element_id })
    for (const m of draft.manufacturers) scopes.push({ kind: 'manufacturer', value: m })
  }
  return scopes
}

/** Rows by id, loaded once for a share step; a base row is looked up on its own. */
function rowLookup(): (id: string) => Row | null {
  const byId = new Map(loadRows().map((r) => [r.id, r]))
  return (id) => byId.get(id) ?? (id.startsWith('base:') ? findRow(id) : null)
}

function rowInScope(candidateId: string, scope: Scope, lookup: (id: string) => Row | null = findRow): boolean {
  const row = lookup(candidateId)
  if (!row) return false
  return scopesOf(row, getDraft(candidateId)?.data ?? null).some((s) => same(s, scope))
}

/** The shared pages a row gets, each page once: the lowest place that shares it names it. */
export function matchingShared(scopes: Scope[]): SharedRow[] {
  const rank = new Map(scopes.map((s, i) => [keyOf(s), i]))
  const hits = sharedRows()
    .filter((r) => rank.has(keyOf(scopeOf(r))))
    .sort((a, b) => rank.get(keyOf(scopeOf(b)))! - rank.get(keyOf(scopeOf(a)))!)
  const seen = new Set<string>()
  return hits.filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true)))
}

export type ShareOutcome = { url: string; scope: Scope; label: string; removedFrom: { id: string; name: string }[]; replaced: string[] }

/**
 * Shares a page with a place. Refused when a place above already shares it. Any lower place
 * that shared it is folded in, and every row under the place loses its own copy. The history
 * records what this step changed, so Back down can undo it.
 * origin: the row whose own page this was, or the shared row it was moved from.
 */
export function shareUrl(rawUrl: string, scope: Scope, origin: { kind: 'item'; candidateId: string } | { kind: 'shared'; id: number } | null = null): ShareOutcome {
  const url = normaliseUrl(rawUrl)
  const lookup = rowLookup()
  return tx(() => {
    const shares = sharesOf(url)
    if (shares.some((r) => same(scopeOf(r), scope))) throw new Error(`This page is already shared with ${scopeLabel(scope)}.`)
    const above = shares.find((r) => chain(scope).slice(1).some((s) => same(s, scopeOf(r))))
    if (above) throw new Error(`This page is already shared with ${scopeLabel(scopeOf(above))}, which covers ${scopeLabel(scope)}.`)
    const below = shares.filter((r) => chain(scopeOf(r)).slice(1).some((s) => same(s, scope)))
    for (const r of below) run('DELETE FROM shared_sources WHERE id = ?', r.id)
    const owners = all<{ candidate_id: string }>(`SELECT candidate_id FROM sources WHERE url = ? AND state = 'active'`, url).map((r) => r.candidate_id)
    // An element or a brand covers a row once its draft names it; the row the page was shared from counts as covered already.
    const side = scope.kind === 'element' || scope.kind === 'manufacturer'
    const removed = owners.filter((id) => rowInScope(id, scope, lookup) || (side && origin?.kind === 'item' && origin.candidateId === id))
    for (const id of removed) run('DELETE FROM sources WHERE candidate_id = ? AND url = ?', id, url)
    const carried = origin?.kind === 'shared' ? below.find((r) => r.id === origin.id) : undefined
    const from: History[number]['from'] =
      carried ? { kind: 'scope', scope: scopeOf(carried) }
      : origin?.kind === 'item' ? { kind: 'item', candidateId: origin.candidateId, name: lookup(origin.candidateId)?.name ?? origin.candidateId }
      : null
    const replaced = below.filter((r) => r !== carried).map(scopeOf)
    const history: History = [...(carried ? historyOf(carried) : [])]
    if (from || removed.length || replaced.length) history.push({ from, removed, replaced })
    run('INSERT INTO shared_sources (url, site, scope_kind, scope_value, history, added_at) VALUES (?, ?, ?, ?, ?, ?)', url, siteOf(url), scope.kind, scope.value, JSON.stringify(history), now())
    return {
      url,
      scope,
      label: scopeLabel(scope),
      removedFrom: removed.map((id) => ({ id, name: lookup(id)?.name ?? id })),
      replaced: replaced.map(scopeLabel),
    }
  })
}

/** ↑ on an item's own page: shares it with the lowest place the item sits in. */
export function shareUp(candidateId: string, url: string): ShareOutcome {
  const row = findRow(candidateId)
  if (!row) throw new Error(`There is no candidate ${candidateId}.`)
  return shareUrl(url, leafScope(row), { kind: 'item', candidateId })
}

/** Share with: from an item's own page. The item keeps its copy only when it is not under the place. */
export function shareSource(candidateId: string, url: string, scope: Scope): ShareOutcome {
  return shareUrl(url, scope, { kind: 'item', candidateId })
}

export function addShared(rawUrl: string, scope: Scope): ShareOutcome {
  return shareUrl(rawUrl, scope, null)
}

/** ↑ on a shared page: one place up. */
export function moveSharedUp(id: number): ShareOutcome {
  const row = sharedById(id)
  const parent = parentScope(scopeOf(row))
  if (!parent) throw new Error('This page is already shared with everything.')
  return shareUrl(row.url, parent, { kind: 'shared', id })
}

/** Also share with: another place, keeping this one. Folds this one in when the new place covers it. */
export function alsoShare(id: number, scope: Scope): ShareOutcome {
  const row = sharedById(id)
  return shareUrl(row.url, scope, { kind: 'shared', id })
}

export type UndoOutcome = { url: string; label: string; to: string; restored: { id: string; name: string }[] }

/**
 * ↓ Back down: undoes the last step that brought the page here. It goes back to the place or
 * the item it came from, the rows that lost their own copy get it back unless another place
 * still shares the page with them, and any lower place it folded in is shared again.
 */
export function moveSharedDown(id: number): UndoOutcome {
  const row = sharedById(id)
  const history = historyOf(row)
  const last = history.pop()
  if (!last) throw new Error('There is nothing to undo for this shared page.')
  const lookup = rowLookup()
  return tx(() => {
    run('DELETE FROM shared_sources WHERE id = ?', row.id)
    const put = (scope: Scope, h: History) => {
      if (!sharesOf(row.url).some((r) => same(scopeOf(r), scope))) run('INSERT INTO shared_sources (url, site, scope_kind, scope_value, history, added_at) VALUES (?, ?, ?, ?, ?, ?)', row.url, row.site, scope.kind, scope.value, JSON.stringify(h), now())
    }
    let to = 'removed'
    if (last.from?.kind === 'scope') {
      put(last.from.scope, history)
      to = scopeLabel(last.from.scope)
    }
    for (const s of last.replaced) put(s, [])
    const own = new Set(last.removed)
    if (last.from?.kind === 'item') {
      own.add(last.from.candidateId)
      to = last.from.name
    }
    const still = sharesOf(row.url).map(scopeOf)
    const restored: { id: string; name: string }[] = []
    for (const cid of own) {
      const r = lookup(cid)
      if (!r || r.removed) continue
      if (still.some((s) => rowInScope(cid, s, lookup))) continue
      const had = one<SourceRow>('SELECT * FROM sources WHERE candidate_id = ? AND url = ?', cid, row.url)
      if (had) continue
      run('INSERT INTO sources (candidate_id, url, site, state, added_by, note, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)', cid, row.url, row.site, 'active', 'operator', null, now())
      restored.push({ id: cid, name: r.name })
    }
    return { url: row.url, label: scopeLabel(scopeOf(row)), to, restored }
  })
}

/** Remove: the page stops applying to that place. Rows under it do not get their copies back. */
export function removeShared(id: number): (SharedRow & { label: string }) | undefined {
  const row = one<SharedRow>('SELECT * FROM shared_sources WHERE id = ?', id)
  run('DELETE FROM shared_sources WHERE id = ?', id)
  return row ? { ...row, label: scopeLabel(scopeOf(row)) } : undefined
}

/** How a shared page's Back down reads: Down to Weapons → SMG, Back to Hellfire, or Undo. */
function downLabel(r: SharedRow): string | null {
  const last = historyOf(r).at(-1)
  if (!last) return null
  if (last.from?.kind === 'scope') return `Down to ${scopeLabel(last.from.scope)}`
  if (last.from?.kind === 'item') return `Back to ${last.from.name}`
  return 'Undo share'
}

export function sourceRows(candidateId: string): SourceRow[] {
  return all<SourceRow>('SELECT * FROM sources WHERE candidate_id = ? ORDER BY state, site, url', candidateId)
}

export function activeUrls(candidateId: string): string[] {
  return sourceRows(candidateId).filter((r) => r.state === 'active').map((r) => r.url)
}

export type AddResult = 'added' | 'rejected' | 'shared' | 'exists'

/** Stores a URL for a candidate. A rejected URL is not added again by a run; a shared one stays shared. */
export function addSource(candidateId: string, rawUrl: string, addedBy: 'agent' | 'operator', scopes: Scope[], note?: string): AddResult {
  const url = normaliseUrl(rawUrl)
  const existing = one<SourceRow>('SELECT * FROM sources WHERE candidate_id = ? AND url = ?', candidateId, url)
  if (existing?.state === 'rejected') {
    if (addedBy === 'agent') return 'rejected'
    run(`UPDATE sources SET state = 'active' WHERE id = ?`, existing.id)
    return 'added'
  }
  if (existing) return 'exists'
  if (matchingShared(scopes).some((r) => r.url === url)) return 'shared'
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

export type SourceView = { url: string; site: string; state: string; addedBy: string; note: string | null; capture: ReturnType<typeof summary>; up: string | null }
export type SharedView = { id: number; url: string; site: string; scope: Scope; scopeLabel: string; capture: ReturnType<typeof summary>; up: string | null; down: string | null; also: string[]; covers: number }

function sharedViewOf(r: SharedRow, all: SharedRow[]): SharedView {
  const scope = scopeOf(r)
  const parent = parentScope(scope)
  return {
    id: r.id,
    url: r.url,
    site: r.site,
    scope,
    scopeLabel: scopeLabel(scope),
    capture: summary(r.url),
    up: parent ? `Up to ${scopeLabel(parent)}` : null,
    down: downLabel(r),
    also: all.filter((o) => o.url === r.url && o.id !== r.id).map((o) => scopeLabel(scopeOf(o))),
    covers: 0,
  }
}

export function sourcesView(candidateId: string, scopes: Scope[]): { own: SourceView[]; rejected: SourceView[]; shared: SharedView[] } {
  const rows = sourceRows(candidateId)
  const row = findRow(candidateId)
  const up = row ? `Up to ${scopeLabel(leafScope(row))}` : null
  const view = (r: SourceRow): SourceView => ({ url: r.url, site: r.site, state: r.state, addedBy: r.added_by, note: r.note, capture: summary(r.url), up })
  const everyShare = sharedRows()
  return {
    own: rows.filter((r) => r.state === 'active').map(view),
    rejected: rows.filter((r) => r.state === 'rejected').map(view),
    shared: matchingShared(scopes).map((r) => sharedViewOf(r, everyShare)),
  }
}

/** Every shared page, for the Sources tab and the Library groups. covers: how many working rows get it. */
export function sharedView(rows: { id: string; group: string; subtype: string | null; characterId: string | null; family: string | null }[] = []): SharedView[] {
  const everyShare = sharedRows()
  const scopeSets = rows.map((r) => new Set(scopesOf(r, getDraft(r.id)?.data ?? null).map(keyOf)))
  return everyShare.map((r) => ({ ...sharedViewOf(r, everyShare), covers: scopeSets.filter((s) => s.has(keyOf(scopeOf(r)))).length }))
}

/** The captures an item's own active pages hold. A source with no capture is not ready. */
export function ownCaptures(candidateId: string) {
  return capturesFor(activeUrls(candidateId))
}
