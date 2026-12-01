import { findRow, rawRecords, type Row } from '../library.ts'
import { capturesFor, type Capture } from '../sources/captures.ts'
import { activeUrls, matchingLibrary, scopesOf } from './sources.ts'
import { getDraft } from './drafts.ts'
import { characterLabel, groupLabel, originLabel, subtypeLabel } from '../../shared/vocab.ts'

/**
 * What the agent reads: the extract records behind the candidate, the item's own captures
 * and the library pages it gets. Page text goes into the prompt as evidence only.
 */

const NOISE = /^(VfTable_|ObjectArchetype$|bDebug|DebugDisplay)/

function compact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return undefined
  if (Array.isArray(value)) {
    const items = value.map((v) => compact(v, depth + 1)).filter((v) => v !== undefined)
    return items.length ? items.slice(0, 40) : undefined
  }
  if (typeof value !== 'object') return value
  const obj = value as Record<string, unknown>
  if (obj.$type === 'array') return compact(obj.items, depth)
  if (obj.$type === 'struct') return compact(obj.fields, depth)
  if (obj.$ref) return obj.$ref
  if (depth > 5) return '…'
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (NOISE.test(k) || k === 'context' || k === 'issues' || k === 'complete' || k === 'is_default' || k === 'related_fields') continue
    const c = compact(v, depth + 1)
    if (c === undefined || c === 0 || c === false || c === 'None' || c === '') continue
    out[k] = c
  }
  return Object.keys(out).length ? out : undefined
}

export function extractEvidence(id: string, budget = 24_000): string {
  const records = rawRecords(id)
  const lines: string[] = []
  let used = 0
  const order = ['identity', 'object', 'binding', 'folded', 'mention']
  records.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))
  let skipped = 0
  for (const r of records) {
    const text = `[${r.role} · ${r.recordType} · ${r.recordId}]\n${JSON.stringify(compact(r.body))}`
    if (used + text.length > budget) {
      skipped++
      continue
    }
    lines.push(text)
    used += text.length
  }
  if (skipped) lines.push(`(${skipped} more extract records behind this candidate were left out for length.)`)
  return lines.join('\n\n')
}

export function describeRow(row: Row): string {
  const parts = [
    `Candidate id: ${row.id}`,
    `Display name: ${row.name}`,
    `Extract name: ${row.extractName}`,
    `Asset path: ${row.pathOriginal}`,
    `Class: ${row.className}`,
    `Bucket: ${groupLabel(row.group)}`,
  ]
  if (row.itemType) parts.push(`Subtype: ${subtypeLabel(row.itemType, row.subtype)}`)
  if (row.characterId) parts.push(`Character: ${characterLabel(row.characterId)}`)
  if (row.family) parts.push(`Family label in the extract path: ${row.family}`)
  if (row.named) parts.push('The extract path has a Named segment: a unique enemy.')
  parts.push(`Origin in the extract: ${originLabel(row.origin)}`)
  return parts.join('\n')
}

export type Evidence = {
  row: Row
  extract: string
  own: Capture[]
  /** Library pages, each once. direct: linked to this row itself, not to a place it sits in. */
  shared: { capture: Capture; scope: string; direct: boolean }[]
  missing: string[]
}

export function gatherEvidence(id: string): Evidence {
  const row = findRow(id)
  if (!row) throw new Error(`There is no candidate ${id}.`)
  const urls = activeUrls(id)
  const caps = capturesFor(urls)
  const draft = getDraft(id)?.data ?? null
  // Each page once: a library page the item also has as its own page is sent as its own page only.
  const shared = matchingLibrary(scopesOf(row, draft)).filter((s) => !urls.includes(s.url))
  const sharedCaps = capturesFor(shared.map((s) => s.url))
  return {
    row,
    extract: extractEvidence(id),
    own: urls.map((u) => caps.get(u)).filter((c): c is Capture => !!c),
    shared: shared.filter((s) => sharedCaps.has(s.url)).map((s) => ({ capture: sharedCaps.get(s.url)!, scope: s.label, direct: s.direct })),
    missing: [...urls, ...shared.map((s) => s.url)].filter((u) => !caps.has(u) && !sharedCaps.has(u)),
  }
}

export function capturesText(evidence: Evidence, budget = 60_000): string {
  const out: string[] = []
  let used = 0
  const add = (head: string, text: string) => {
    const room = Math.max(0, Math.min(text.length, budget - used))
    if (!room) return
    out.push(`${head}\n${text.slice(0, room)}${room < text.length ? '\n(truncated)' : ''}`)
    used += room
  }
  for (const c of evidence.own) add(`=== Page about this entity: ${c.url} (captured ${c.method === 'extension' ? 'by the operator with the extension' : 'automatically'}) ===`, c.text)
  for (const s of evidence.shared) {
    const head = s.direct
      ? `=== Library page linked to this entity: ${s.capture.url}. It may cover more than this entity; use what applies to it. ===`
      : `=== Library page for ${s.scope}: ${s.capture.url}. It describes that group or scope, not this entity alone. ===`
    add(head, s.capture.text)
  }
  return out.join('\n\n')
}

/** Whether there is any captured page to write from: the row's own or one from the library. */
export function hasEvidence(evidence: Evidence): boolean {
  return evidence.own.length > 0 || evidence.shared.length > 0
}
