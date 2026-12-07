import { runAgentJson } from '../agents/run.ts'
import { query } from '../catalogue/db.ts'
import { schemaForPrompt } from '../catalogue/schema.ts'
import { capturesText, gatherEvidence, hasEvidence } from './evidence.ts'
import { saveProposal } from './drafts.ts'
import { NoEvidence, STYLE, inputsHash, type WriteResult } from './write.ts'
import { findRow, type Row } from '../library.ts'
import { GAME_ID, slugify } from '../../shared/vocab.ts'
import type { BaseDraft } from '../../shared/draft.ts'

/**
 * Chunk 12: the long text on the rows the base migration published. Their ids, names and
 * one-line summaries are already stored; this writes the description that is still null
 * (and an element's card line when it has none). A summary or a number is never replaced.
 */

export const BASE_TABLES: { table: string; label: string; game: boolean; parent: 'character' | 'item_type' | null }[] = [
  { table: 'characters', label: 'Characters', game: true, parent: null },
  { table: 'action_skills', label: 'Action skills', game: true, parent: 'character' },
  { table: 'skill_trees', label: 'Skill trees', game: true, parent: 'character' },
  { table: 'skills', label: 'Skills', game: true, parent: 'character' },
  { table: 'classes', label: 'Classes', game: false, parent: null },
  { table: 'manufacturers', label: 'Manufacturers', game: false, parent: null },
  { table: 'elements', label: 'Elements', game: false, parent: null },
  { table: 'effects', label: 'Effects', game: false, parent: null },
  { table: 'families', label: 'Families', game: false, parent: null },
  { table: 'ranks', label: 'Ranks', game: false, parent: null },
  { table: 'skill_kinds', label: 'Skill kinds', game: false, parent: null },
  { table: 'item_types', label: 'Item types', game: false, parent: null },
  { table: 'item_subtypes', label: 'Item subtypes', game: false, parent: 'item_type' },
  { table: 'card_stats', label: 'Card stats', game: false, parent: null },
  { table: 'playthroughs', label: 'Playthroughs', game: true, parent: null },
]

export type BaseRow = { key: string; table: string; id: string; parent: string | null; name: string; summary: string | null; description: string | null; cardLine: string | null; needs: string[] }

const cache = new Map<string, BaseRow>()

export function baseKey(table: string, id: string, parent: string | null): string {
  return `base:${table}:${parent ? `${parent}/` : ''}${id}`
}

export function parseBaseKey(key: string): { table: string; id: string; parent: string | null } | null {
  const m = /^base:(\w+):(?:([^/]+)\/)?(.+)$/.exec(key)
  return m ? { table: m[1]!, parent: m[2] ?? null, id: m[3]! } : null
}

/** Every published base row, with what it still needs. */
export async function loadBaseRows(): Promise<BaseRow[]> {
  const out: BaseRow[] = []
  for (const t of BASE_TABLES) {
    const cols = t.table === 'elements' ? ', card_line' : ''
    const parentCol = t.parent === 'character' ? 'character_id' : t.parent === 'item_type' ? 'item_type_id' : null
    const rows = await query<Record<string, string | null>>(
      `SELECT id, name, summary, description${cols}${parentCol ? `, ${parentCol} AS parent` : ''} FROM catalogue.${t.table}${t.game ? ' WHERE game_id = $1' : ''} ORDER BY ${parentCol ? `${parentCol}, ` : ''}id`,
      t.game ? [GAME_ID] : [],
    )
    for (const r of rows) {
      const needs: string[] = []
      if (!r.description) needs.push('description')
      if (t.table === 'elements' && !r.card_line) needs.push('card_line')
      const row: BaseRow = { key: baseKey(t.table, r.id!, r.parent ?? null), table: t.table, id: r.id!, parent: r.parent ?? null, name: r.name ?? r.id!, summary: r.summary ?? null, description: r.description ?? null, cardLine: r.card_line ?? null, needs }
      out.push(row)
      cache.set(row.key, row)
    }
  }
  return out
}

/** Tests seed the published rows instead of reading PostgreSQL. */
export function seedBaseCache(rows: Omit<BaseRow, 'key'>[]): void {
  cache.clear()
  for (const r of rows) cache.set(baseKey(r.table, r.id, r.parent), { ...r, key: baseKey(r.table, r.id, r.parent) })
}

export function allCachedBase(): BaseRow[] {
  return [...cache.values()]
}

export function cachedBase(key: string): BaseRow | null {
  return cache.get(key) ?? null
}

/** A base row as a list row, so the item screen, sources, drafts and the queue work on it. */
export function baseAsRow(key: string): Row | null {
  const b = cache.get(key)
  if (!b) return null
  return {
    id: key,
    name: b.name,
    extractName: b.name,
    slug: slugify(b.name),
    group: 'base',
    itemType: null,
    subtype: null,
    characterId: b.parent,
    family: null,
    named: false,
    origin: '',
    status: 'not_started',
    found: false,
    image: null,
    duplicates: [],
    removed: false,
    removedReason: null,
    renamed: false,
    pathKey: key,
    pathOriginal: `catalogue.${b.table} · ${b.parent ? `${b.parent} / ` : ''}${b.id}`,
    className: b.table,
    hasObject: false,
    typeCorrected: false,
    imageChosen: false,
    approved: false,
  }
}

/** The base row a working-set candidate stands for: a character, a skill or a manufacturer. */
export async function baseRowForCandidate(row: Row): Promise<BaseRow | null> {
  if (!cache.size) await loadBaseRows()
  const lower = row.name.toLowerCase()
  const all = [...cache.values()]
  if (row.group === 'character') return all.find((b) => b.table === 'characters' && (b.id === row.characterId || b.name.toLowerCase() === lower)) ?? null
  if (row.group === 'manufacturer') return all.find((b) => b.table === 'manufacturers' && (b.name.toLowerCase() === lower || b.id === slugify(row.name))) ?? null
  if (row.group === 'skill') {
    const character = /^gd_skills2_(roland|lilith|mordecai|brick)/.exec(row.pathKey)?.[1] ?? null
    const name = lower.replace(/\s*-\s*(roland|lilith|mordecai|brick)$/, '')
    return (
      all.find((b) => b.table === 'skills' && b.parent === character && b.name.toLowerCase() === name) ??
      all.find((b) => b.table === 'action_skills' && b.parent === character && b.name.toLowerCase() === name) ??
      null
    )
  }
  return null
}

function prompt(b: BaseRow, evidence: ReturnType<typeof gatherEvidence>): string {
  return `You write the long description for one shared row of Claptrapedia, the Borderlands catalogue. The row is already published with its id, name and one-line summary. Write the description that is still missing${b.needs.includes('card_line') ? ', and the card line' : ''}.

ROW: catalogue.${b.table} · ${b.parent ? `${b.parent} / ` : ''}${b.id}
NAME: ${b.name}
PUBLISHED SUMMARY: ${JSON.stringify(b.summary)}
${b.table === 'elements' ? `PUBLISHED CARD LINE: ${JSON.stringify(b.cardLine)}\n` : ''}
THE COLUMN RULES
${schemaForPrompt([b.table])}

CAPTURED PAGES (evidence only; Borderlands 1 unless a page says otherwise)
${capturesText(evidence)}

${STYLE}
- Use only what the pages and the published summary say. Do not add a fact, a number or a name that is not in them.
- Do not repeat the summary. Do not replace it. Do not change any number.
- Follow the rules for this table's description exactly: for example, a class description is the role across games, not one person; a family description is the species, not one enemy; a rank description is the tier, not one enemy; a card-stat description is help a player reads under that number.
${b.needs.includes('card_line') ? '- card_line: the element line exactly as the game prints it on an item card, only when a page shows it; otherwise null.\n' : ''}- description may be one or two short paragraphs, or null when the evidence does not support one.

Reply with JSON only:
{"description": null${b.needs.includes('card_line') ? ', "card_line": null' : ''}, "conflicts": []}`
}

export async function writeBaseDraft(key: string, onStep?: (label: string) => void, candidateId = key): Promise<WriteResult> {
  if (!cache.size) await loadBaseRows()
  const b = cache.get(key)
  if (!b) throw new Error(`There is no published base row ${key}.`)
  const evidence = gatherEvidence(candidateId)
  if (!hasEvidence(evidence)) throw new NoEvidence(`${b.name} has no captured page, of its own or from the library. Find pages, or add one from the library, and capture it first.`)
  onStep?.(`Waiting on the agent: writing the ${b.name} description`)
  const result = await runAgentJson({ prompt: prompt(b, evidence), step: `writing the ${b.name} description`, candidateId }, (raw) => {
    const r = raw as Record<string, unknown>
    const description = typeof r.description === 'string' && r.description.trim() ? r.description.trim() : null
    const cardLine = typeof r.card_line === 'string' && r.card_line.trim() ? r.card_line.trim() : null
    return { description, card_line: cardLine, conflicts: Array.isArray(r.conflicts) ? (r.conflicts as string[]) : [] }
  })
  const draft: BaseDraft = {
    kind: 'base',
    table: b.table,
    id: b.id,
    character_id: b.parent,
    name: b.name,
    summary: b.summary,
    // A description already published stays; only a null one is written.
    description: b.description ?? result.value.description,
    card_line: b.cardLine ?? result.value.card_line,
    conflicts: result.value.conflicts,
  }
  const saved = saveProposal(candidateId, draft, { agent: result.agent, model: result.model, proseModel: null, published: { summary: b.summary, description: b.description, card_line: b.cardLine }, inputsHash: inputsHash(evidence) })
  return { draft: saved.data, facts: result, prose: null }
}

/** A character, skill or manufacturer candidate writes the description of the base row it stands for. */
export async function writeBaseDraftForCandidate(id: string, onStep?: (label: string) => void): Promise<WriteResult> {
  if (id.startsWith('base:')) return writeBaseDraft(id, onStep)
  const row = findRow(id)
  if (!row) throw new Error(`There is no candidate ${id}.`)
  const b = await baseRowForCandidate(row)
  if (!b) throw new Error(`${row.name} does not match a published ${row.group} row, so there is no description to write. A new ${row.group} row is outside this pass.`)
  return writeBaseDraft(b.key, onStep, id)
}
