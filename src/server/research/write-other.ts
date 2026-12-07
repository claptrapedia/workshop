import { runAgentJson } from '../agents/run.ts'
import { vocab, type Vocab } from '../catalogue/db.ts'
import { schemaForPrompt } from '../catalogue/schema.ts'
import { capturesText, describeRow, gatherEvidence, hasEvidence } from './evidence.ts'
import { saveProposal } from './drafts.ts'
import { NoEvidence, STYLE, deps, inputsHash, originDlc, type WriteResult } from './write.ts'
import { idFor, nameShared } from './ids.ts'
import type { EnemyDraft, LocationDraft, MissionDraft, SourceRef } from '../../shared/draft.ts'
import type { Row } from '../library.ts'

/**
 * Enemies, locations and missions (chunk 9). The same two calls as an item: facts at medium
 * effort from the extract and the captures, then prose at a lower effort from those facts.
 */

type Kind = 'enemy' | 'location' | 'mission'
const TABLE: Record<Kind, 'enemies' | 'locations' | 'missions'> = { enemy: 'enemies', location: 'locations', mission: 'missions' }

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const refs = (v: unknown): SourceRef[] =>
  arr<unknown>(v)
    .map((x) => (typeof x === 'string' ? x : str((x as { name?: unknown })?.name)))
    .filter((n): n is string => !!n)
    .map((name) => ({ id: null, candidate_id: null, name }))

function factsPrompt(kind: Kind, row: Row, evidence: ReturnType<typeof gatherEvidence>, v: Vocab, published: Record<string, unknown> | null): string {
  const shape =
    kind === 'enemy'
      ? `{"dlc_id": null, "enemy_kind": "named", "family_id": null, "rank_id": null, "locations": [{"name": ""}], "missions": [{"name": ""}], "behaviour": [], "conflicts": []}`
      : kind === 'mission'
        ? `{"dlc_id": null, "story": false, "enemies": [{"name": ""}], "behaviour": [], "conflicts": []}`
        : `{"dlc_id": null, "behaviour": [], "conflicts": []}`
  const rules =
    kind === 'enemy'
      ? `- enemy_kind is named, boss or mob. ${row.named ? 'The extract marks this enemy Named, so it is named until a page says it is a boss.' : 'The extract does not mark this enemy Named. A repeating enemy type is a mob; a unique creature is named.'} A named enemy is not always a boss: use boss only when a captured page calls it a boss.
- family_id: the shared species from the families list, such as bandit or skag. Not a rank and not a person. A corpse eater is trash-feeder; the long-legged burrower is drifter, not a zombie.
- rank_id: the tier from the ranks list, such as badass, only when this enemy is that tier. Null otherwise.
- dlc_id: the pack that introduced this enemy, not the place where it appears.
- locations: the places a page says it appears. missions: the missions a page says send the player to fight it. Not drops.`
      : kind === 'mission'
        ? `- story is true for a main story mission, false for a side mission.
- enemies: each named enemy or boss this mission sends the player to fight. Not a mob in the area, and not a drop.
- dlc_id: the pack that introduced the mission.`
        : `- dlc_id: the pack that introduced the place.`
  return `You are preparing one catalogue entry for Claptrapedia, the Borderlands 1 catalogue. Decide the ${kind} facts. Do not write any descriptive prose in this step.

ENTITY
${describeRow(row)}

THE CATALOGUE SCHEMA (the column comments are the rules)
${schemaForPrompt(kind === 'enemy' ? ['enemies', 'families', 'ranks'] : kind === 'mission' ? ['missions', 'mission_enemies'] : ['locations'])}

PUBLISHED IDS
dlcs: ${v.dlcs.map((d) => `${d.id} (${d.name})`).join(', ')} (null is the base game)
${kind === 'enemy' ? `families: ${v.families.map((f) => `${f.id} (${f.name})`).join(', ')}\nranks: ${v.ranks.map((f) => `${f.id} (${f.name})`).join(', ')}` : ''}

${published ? `THE CURRENT PUBLISHED ROW\n${JSON.stringify(published)}\n` : 'There is no published row yet.\n'}
GAME EXTRACT RECORDS
${evidence.extract || (row.origin === 'manual' ? 'None: the operator added this row by hand because the extract has no record of it. Take every fact, the DLC included, from the captured pages.' : '(none)')}

CAPTURED PAGES
${capturesText(evidence)}

RULES
- Use only facts the extract or the captured pages support. Leave a value null or a list empty when the evidence does not settle it, and say so in "conflicts".
${rules}
- behaviour: short factual notes for the prose writer: who or what this is, what happens there, how the fight or the mission goes. Each one a fact the evidence states.

Reply with JSON only:
${shape}`
}

function prosePrompt(kind: Kind, name: string, facts: Record<string, unknown>, published: Record<string, unknown> | null): string {
  return `You write the catalogue prose for one Borderlands 1 ${kind} on Claptrapedia. The facts are decided. Write the sentences from them.

${kind.toUpperCase()}: ${name}
FACTS: ${JSON.stringify({ ...facts, behaviour: undefined, conflicts: undefined })}
WHAT THE EVIDENCE SAYS: ${JSON.stringify(facts.behaviour ?? [])}

Use only these facts and evidence notes. Do not add a fact, a number or a name that is not in them.

COLUMN RULES
${schemaForPrompt([TABLE[kind]])}

${published ? `THE CURRENT PUBLISHED SENTENCES\nsummary: ${JSON.stringify(published.summary ?? null)}\ndescription: ${JSON.stringify(published.description ?? null)}\n\nKeep a published sentence exactly as it is while it still says the right thing. Replace it only when it is wrong or misses a fact above, and say which in "changed". Write description only where the published value is null.` : 'Nothing is published yet.'}

${STYLE}
- summary: one line, no line breaks.
- description: the longer body: who or what this is and the lore around it, in one or two short paragraphs. Do not repeat the summary.

Reply with JSON only:
{"summary": "", "description": null, "changed": {"summary": null, "description": null}}`
}

export async function writeOtherDraft(id: string, onStep?: (label: string) => void): Promise<WriteResult> {
  const evidence = gatherEvidence(id)
  const row = evidence.row
  const kind = row.group as Kind
  if (kind !== 'enemy' && kind !== 'location' && kind !== 'mission') {
    const { writeBaseDraftForCandidate } = await import('./base.ts')
    return writeBaseDraftForCandidate(id, onStep)
  }
  if (!hasEvidence(evidence)) throw new NoEvidence(`${row.name} has no captured page, of its own or from the library. Find pages, or add one from the library, and capture it first.`)
  const v = await deps.vocab()
  const slug = idFor(row)
  const published = await deps.published(TABLE[kind], row.name, slug, nameShared(row))
  const entityId = (published?.id as string | undefined) ?? slug

  onStep?.(`Waiting on the agent: deciding the facts for ${row.name}`)
  const facts = await runAgentJson(
    { prompt: factsPrompt(kind, row, evidence, v, published), step: `deciding the facts for ${row.name}`, candidateId: id },
    (raw) => {
      const r = raw as Record<string, unknown>
      if (!r || typeof r !== 'object') throw new Error('Expected an object')
      return r
    },
  )
  const f = facts.value
  const conflicts = arr<string>(f.conflicts).filter((c) => typeof c === 'string')
  const dlc = str(f.dlc_id)
  const known = dlc && v.dlcs.some((d) => d.id === dlc) ? dlc : null
  if (dlc && !known) conflicts.push(`The agent proposed dlc "${dlc}", which is not a published id. Left out.`)
  const dlcId = originDlc(row, known, conflicts)

  onStep?.(`Waiting on the agent: writing the ${row.name} prose`)
  const prose = await runAgentJson({ prompt: prosePrompt(kind, row.name, f, published), step: `writing the ${row.name} prose`, candidateId: id, effort: 'low', agent: facts.agent }, (raw) => {
    const r = raw as Record<string, unknown>
    const summary = str(r.summary)?.replace(/\s*\n+\s*/g, ' ')
    if (!summary) throw new Error('summary is required')
    return { summary, description: str(r.description), changed: (r.changed ?? {}) as Record<string, string | null> }
  })
  const changed = Object.fromEntries(Object.entries(prose.value.changed).filter(([, why]) => !!why)) as Record<string, string>
  const base = { id: entityId, slug, name: row.name, dlc_id: dlcId, summary: prose.value.summary, description: prose.value.description, conflicts: [...conflicts, ...Object.entries(changed).map(([k, why]) => `${k} replaced: ${why}`)], changed }
  let draft: EnemyDraft | LocationDraft | MissionDraft
  if (kind === 'enemy') {
    let enemyKind = ['named', 'boss', 'mob'].includes(String(f.enemy_kind)) ? (f.enemy_kind as EnemyDraft['enemy_kind']) : row.named ? 'named' : 'mob'
    if (row.named && enemyKind === 'mob') enemyKind = 'named'
    const family = str(f.family_id)
    const rank = str(f.rank_id)
    draft = {
      kind: 'enemy',
      ...base,
      enemy_kind: enemyKind,
      family_id: family && v.families.some((x) => x.id === family) ? family : null,
      rank_id: rank && v.ranks.some((x) => x.id === rank) ? rank : null,
      locations: refs(f.locations),
      missions: refs(f.missions),
    }
    if (family && !draft.family_id) draft.conflicts.push(`Family "${family}" is not published. A new family needs its own row; left null for review.`)
    if (rank && !draft.rank_id) draft.conflicts.push(`Rank "${rank}" is not published. Left null for review.`)
  } else if (kind === 'mission') {
    draft = { kind: 'mission', ...base, story: f.story === true, enemies: refs(f.enemies) }
  } else {
    draft = { kind: 'location', ...base }
  }
  const saved = saveProposal(id, draft, { agent: facts.agent, model: facts.model, proseModel: `${prose.model} (low effort)`, published, inputsHash: inputsHash(evidence) })
  return { draft: saved.data, facts, prose }
}
