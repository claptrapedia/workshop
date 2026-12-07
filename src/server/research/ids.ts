import { workingRows, type Row } from '../library.ts'
import { all, one } from '../store/db.ts'
import { topRarityOf } from '../extract/rarity.ts'
import { ITEM_TYPE_IDS, ORIGINS, slugify } from '../../shared/vocab.ts'

/**
 * The catalogue id (and slug, the page address) for a row. The name stays exactly as the game
 * shows it, but two things can share a name: the Cobra combat rifle title and the Cobra sniper,
 * the Defender shotgun and Lilith's Defender class mod, each character's Corrosive artifact, the
 * base game's Gatling Turret and Robot Revolution's. They must not share an id, or the second
 * row written replaces the first.
 *
 * A name only one row has keeps the plain slug. When several rows share it, the one that ranks
 * first on its own keeps the plain slug and the others get a suffix saying what is different:
 * - items: a legendary or pearlescent weapon, shield or grenade mod ranks first, then the other
 *   weapons, shields and grenade mods, then class mods, then artifacts. A weapon's suffix is its
 *   subtype (cobra-combat-rifle), a class mod's is class-mod, an artifact's is artifact; when more
 *   than one of a kind shares the name, the character goes on too (corrosive-artifact-lilith).
 * - enemies, locations and missions: the base game ranks first, and the others get their DLC
 *   (gatling-turret-robot-revolution).
 * Anything still equal after that gets a number, in a fixed order, so the id never depends on
 * which draft was written first.
 */

type Kind = 'item' | 'enemy' | 'location' | 'mission'

function kindOf(r: Pick<Row, 'group'>): Kind | null {
  if (ITEM_TYPE_IDS.has(r.group)) return 'item'
  if (r.group === 'enemy' || r.group === 'location' || r.group === 'mission') return r.group
  return null
}

const dlcOf = (r: Pick<Row, 'origin'>) => ORIGINS[r.origin ?? '']?.dlcId ?? null

function itemRank(r: Row): number {
  if (r.group === 'artifact') return 3
  if (r.group === 'class-mod') return 2
  const top = topRarityOf(r.pathKey)
  return top === 'legendary' || top === 'pearlescent' ? 0 : 1
}

function itemSuffix(r: Row, sharers: Row[]): string[] {
  const sameGroup = sharers.filter((s) => s.group === r.group)
  if (r.group === 'class-mod' || r.group === 'artifact') return [r.group, ...(sameGroup.length > 1 && r.characterId ? [r.characterId] : [])]
  return [r.subtype ?? r.group]
}

/** The ids of every row sharing a name with others of its kind, worked out together. */
export function idsFor(rows: Row[] = workingRows()): Map<string, string> {
  const groups = new Map<string, Row[]>()
  for (const r of rows) {
    const kind = kindOf(r)
    if (!kind) continue
    const key = `${kind}:${slugify(r.name)}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const out = new Map<string, string>()
  for (const [key, list] of groups) {
    const base = key.slice(key.indexOf(':') + 1)
    if (list.length === 1) {
      out.set(list[0]!.id, base)
      continue
    }
    const kind = kindOf(list[0]!)!
    const rank = (r: Row) => (kind === 'item' ? itemRank(r) : dlcOf(r) ? 1 : 0)
    const best = Math.min(...list.map(rank))
    const plain = list.filter((r) => rank(r) === best).length === 1 ? list.find((r) => rank(r) === best)! : null
    const proposed = new Map<string, string>()
    for (const r of list) {
      if (r === plain) proposed.set(r.id, base)
      else proposed.set(r.id, slugify([base, ...(kind === 'item' ? itemSuffix(r, list) : [dlcOf(r) ?? 'base-game'])].join(' ')))
    }
    // Still equal (two of the same kind, subtype and DLC): number them in a fixed order.
    const byId = new Map<string, Row[]>()
    for (const r of [...list].sort((a, b) => a.id.localeCompare(b.id))) byId.set(proposed.get(r.id)!, [...(byId.get(proposed.get(r.id)!) ?? []), r])
    for (const [id, same] of byId) same.forEach((r, i) => out.set(r.id, same.length > 1 && i > 0 ? `${id}-${i + 1}` : id))
  }
  return out
}

/** The id for one row. */
export function idFor(row: Row): string {
  return idsFor().get(row.id) ?? slugify(row.name)
}

/** Whether another row of the same kind shares this row's name, so finding its published row by name would be a guess. */
export function nameShared(row: Row): boolean {
  const kind = kindOf(row)
  if (!kind) return false
  const slug = slugify(row.name)
  return workingRows().some((r) => r.id !== row.id && kindOf(r) === kind && slugify(r.name) === slug)
}

/** A draft's current text: the approved revision while it is approved or exported, else the working text (an unapproved draft keeps its old approved copy). */
const CURRENT = `CASE WHEN status IN ('approved', 'exported') THEN COALESCE(approved_data, data) ELSE data END`

/**
 * What is wrong with a draft's id, for the red box on the draft panel and for batch Approve:
 * another draft of the same kind uses it, or the name is shared and the id is not the one the
 * rule gives (a draft written before the rule).
 */
export function idProblems(candidateId: string): string[] {
  const d = one<{ data: string }>(`SELECT ${CURRENT} AS data FROM drafts WHERE candidate_id = ?`, candidateId)
  const row = workingRows().find((r) => r.id === candidateId)
  if (!d || !row) return []
  const draft = JSON.parse(d.data) as { kind?: string; id?: string }
  const kind = kindOf(row)
  if (!kind || draft.kind !== kind || !draft.id) return []
  const out: string[] = []
  const others = all<{ candidate_id: string; name: string }>(
    `SELECT candidate_id, json_extract(${CURRENT}, '$.name') AS name FROM drafts WHERE candidate_id != ? AND json_extract(${CURRENT}, '$.kind') = ? AND json_extract(${CURRENT}, '$.id') = ?`,
    candidateId,
    kind,
    draft.id,
  )
  for (const o of others) out.push(`${o.name} uses the same id, ${draft.id}, so only one of them would be written.`)
  if (nameShared(row)) {
    const want = idFor(row)
    if (want !== draft.id) out.push(`Another ${kind} is also called ${row.name}, so this one's id should be ${want}, not ${draft.id}.`)
  }
  return out
}
