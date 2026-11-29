import { all } from '../store/db.ts'
import { query } from '../catalogue/db.ts'
import { GAME_ID } from '../../shared/vocab.ts'
import type { Draft } from '../../shared/draft.ts'

/**
 * A drop source or a mission's enemy is written by name in a draft. The id is the published
 * row with that name, or the approved draft of that name, which may be in the same batch.
 */
export type RefKind = 'enemy' | 'location' | 'mission'
const TABLE: Record<RefKind, string> = { enemy: 'enemies', location: 'locations', mission: 'missions' }

export const resolveDeps = {
  published: async (kind: RefKind, name: string): Promise<string | null> => {
    const rows = await query<{ id: string }>(`SELECT id FROM catalogue.${TABLE[kind]} WHERE game_id = $1 AND lower(name) = lower($2) LIMIT 1`, [GAME_ID, name])
    return rows[0]?.id ?? null
  },
}

export async function resolveRef(kind: RefKind, name: string): Promise<{ id: string | null; candidateId: string | null }> {
  const drafts = all<{ candidate_id: string; data: string; approved_data: string | null; status: string }>(`SELECT candidate_id, data, approved_data, status FROM drafts WHERE status IN ('approved', 'exported')`)
  for (const d of drafts) {
    const data = JSON.parse(d.approved_data ?? d.data) as Draft
    if (data.kind === kind && data.name.toLowerCase() === name.toLowerCase()) return { id: data.id, candidateId: d.candidate_id }
  }
  const id = await resolveDeps.published(kind, name)
  return { id, candidateId: null }
}
