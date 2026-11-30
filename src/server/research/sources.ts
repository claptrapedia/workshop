import { all, now, one, run } from '../store/db.ts'
import { captureSummary as summary, capturesFor, normaliseUrl, siteOf } from '../sources/captures.ts'
import { GAME_ID, characterLabel, itemType, subtypeLabel } from '../../shared/vocab.ts'
import type { Draft } from '../../shared/draft.ts'

/**
 * The pages behind a candidate, and the shared pages. A rejected URL stays rejected for that
 * candidate. A shared URL belongs to one scope and is captured once for every item it matches.
 */

export type ScopeKind = 'game' | 'item_type' | 'subtype' | 'character' | 'element' | 'manufacturer'
export type Scope = { kind: ScopeKind; value: string }

export const SCOPE_LABEL: Record<ScopeKind, string> = {
  game: 'Game',
  item_type: 'Item type',
  subtype: 'Subtype',
  character: 'Character',
  element: 'Element',
  manufacturer: 'Manufacturer',
}

export function scopeLabel(scope: Scope): string {
  if (scope.kind === 'game') return 'Game · Borderlands 1'
  if (scope.kind === 'item_type') return `Item type · ${itemType(scope.value)?.label ?? scope.value}`
  if (scope.kind === 'subtype') {
    const [type, sub] = scope.value.split('/')
    return `Subtype · ${subtypeLabel(type, sub)}`
  }
  if (scope.kind === 'character') return `Character · ${characterLabel(scope.value)}`
  return `${SCOPE_LABEL[scope.kind]} · ${scope.value}`
}

type SourceRow = { id: number; candidate_id: string; url: string; site: string; state: string; added_by: string; note: string | null; added_at: string }
type SharedRow = { id: number; url: string; site: string; scope_kind: ScopeKind; scope_value: string; added_at: string }

export function sharedRows(): SharedRow[] {
  return all<SharedRow>('SELECT * FROM shared_sources ORDER BY scope_kind, scope_value, url')
}

export function sharedFor(url: string): SharedRow | undefined {
  return one<SharedRow>('SELECT * FROM shared_sources WHERE url = ?', url)
}

/** The scopes an item matches: the game, its bucket, its subtype, its character, each element it can roll and each brand printed on it. */
export function scopesOf(row: { itemType: string | null; subtype: string | null; characterId: string | null }, draft: Draft | null): Scope[] {
  const scopes: Scope[] = [{ kind: 'game', value: GAME_ID }]
  if (row.itemType) scopes.push({ kind: 'item_type', value: row.itemType })
  if (row.itemType && row.subtype) scopes.push({ kind: 'subtype', value: `${row.itemType}/${row.subtype}` })
  if (row.characterId && (row.itemType === 'class-mod' || row.itemType === 'artifact')) scopes.push({ kind: 'character', value: row.characterId })
  if (draft?.kind === 'item') {
    for (const e of draft.elements) scopes.push({ kind: 'element', value: e.element_id })
    for (const m of draft.manufacturers) scopes.push({ kind: 'manufacturer', value: m })
  }
  return scopes
}

export function matchingShared(scopes: Scope[]): SharedRow[] {
  const keys = new Set(scopes.map((s) => `${s.kind}:${s.value}`))
  return sharedRows().filter((r) => keys.has(`${r.scope_kind}:${r.scope_value}`))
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
  const shared = sharedFor(url)
  if (shared && scopes.some((s) => s.kind === shared.scope_kind && s.value === shared.scope_value)) return 'shared'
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

/** Share with: moves the URL onto one scope and takes it off the item. The capture stays. */
export function shareSource(candidateId: string, url: string, scope: Scope): void {
  const existing = sharedFor(url)
  if (existing && (existing.scope_kind !== scope.kind || existing.scope_value !== scope.value)) {
    throw new Error(`${url} is already shared with ${scopeLabel({ kind: existing.scope_kind, value: existing.scope_value })}. One URL belongs to one scope.`)
  }
  if (!existing) run('INSERT INTO shared_sources (url, site, scope_kind, scope_value, added_at) VALUES (?, ?, ?, ?, ?)', url, siteOf(url), scope.kind, scope.value, now())
  run('DELETE FROM sources WHERE candidate_id = ? AND url = ?', candidateId, url)
}

export function addShared(rawUrl: string, scope: Scope): void {
  const url = normaliseUrl(rawUrl)
  const existing = sharedFor(url)
  if (existing) throw new Error(`${url} is already shared with ${scopeLabel({ kind: existing.scope_kind, value: existing.scope_value })}.`)
  run('INSERT INTO shared_sources (url, site, scope_kind, scope_value, added_at) VALUES (?, ?, ?, ?, ?)', url, siteOf(url), scope.kind, scope.value, now())
}

/** Removing the shared URL is how it stops applying. */
export function removeShared(id: number): SharedRow | undefined {
  const row = one<SharedRow>('SELECT * FROM shared_sources WHERE id = ?', id)
  run('DELETE FROM shared_sources WHERE id = ?', id)
  return row
}

export type SourceView = { url: string; site: string; state: string; addedBy: string; note: string | null; capture: ReturnType<typeof summary> }
export type SharedView = { id: number; url: string; site: string; scope: Scope; scopeLabel: string; capture: ReturnType<typeof summary> }

export function sourcesView(candidateId: string, scopes: Scope[]): { own: SourceView[]; rejected: SourceView[]; shared: SharedView[] } {
  const rows = sourceRows(candidateId)
  const view = (r: SourceRow): SourceView => ({ url: r.url, site: r.site, state: r.state, addedBy: r.added_by, note: r.note, capture: summary(r.url) })
  return {
    own: rows.filter((r) => r.state === 'active').map(view),
    rejected: rows.filter((r) => r.state === 'rejected').map(view),
    shared: matchingShared(scopes).map((r) => ({ id: r.id, url: r.url, site: r.site, scope: { kind: r.scope_kind, value: r.scope_value }, scopeLabel: scopeLabel({ kind: r.scope_kind, value: r.scope_value }), capture: summary(r.url) })),
  }
}

export function sharedView(): SharedView[] {
  return sharedRows().map((r) => ({ id: r.id, url: r.url, site: r.site, scope: { kind: r.scope_kind, value: r.scope_value }, scopeLabel: scopeLabel({ kind: r.scope_kind, value: r.scope_value }), capture: summary(r.url) }))
}

/** The captures an item's own active pages hold. A source with no capture is not ready. */
export function ownCaptures(candidateId: string) {
  return capturesFor(activeUrls(candidateId))
}
