import { all } from '../store/db.ts'
import { query } from '../catalogue/db.ts'
import { GAME_ID } from '../../shared/vocab.ts'
import type { Draft } from '../../shared/draft.ts'

/**
 * A drop source or a mission's enemy is written by name in a draft. The id is the published
 * row with that name, or the approved draft of that name, which may be in the same batch.
 * Two can share a name (the base game's Gatling Turret and Robot Revolution's): the one from the
 * same DLC as the draft that names it wins, then the base game's.
 */
export type RefKind = 'enemy' | 'location' | 'mission'
const TABLE: Record<RefKind, string> = { enemy: 'enemies', location: 'locations', mission: 'missions' }

export const resolveDeps = {
  published: async (kind: RefKind, name: string, dlc: string | null = null): Promise<string | null> => {
    const rows = await query<{ id: string }>(
      `SELECT id FROM catalogue.${TABLE[kind]} WHERE game_id = $1 AND lower(name) = lower($2) ORDER BY (dlc_id IS NOT DISTINCT FROM $3) DESC, (dlc_id IS NULL) DESC, id LIMIT 1`,
      [GAME_ID, name, dlc],
    )
    return rows[0]?.id ?? null
  },
}

export async function resolveRef(kind: RefKind, name: string, dlc: string | null = null): Promise<{ id: string | null; candidateId: string | null }> {
  const drafts = all<{ candidate_id: string; data: string; approved_data: string | null; status: string }>(`SELECT candidate_id, data, approved_data, status FROM drafts WHERE status IN ('approved', 'exported') ORDER BY candidate_id`)
  const matches: { id: string; candidateId: string; dlc: string | null }[] = []
  for (const d of drafts) {
    const data = JSON.parse(d.approved_data ?? d.data) as Draft
    if (data.kind === kind && data.name.toLowerCase() === name.toLowerCase()) matches.push({ id: data.id, candidateId: d.candidate_id, dlc: 'dlc_id' in data ? (data.dlc_id ?? null) : null })
  }
  const best = matches.find((m) => m.dlc === dlc) ?? matches.find((m) => m.dlc === null) ?? matches[0]
  if (best) return { id: best.id, candidateId: best.candidateId }
  const id = await resolveDeps.published(kind, name, dlc)
  return { id, candidateId: null }
}
