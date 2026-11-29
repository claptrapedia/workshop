import type { Plan } from './plan.ts'
import type { Draft } from '../../shared/draft.ts'

/** Enemies, locations, missions and base rows. Filled in by the chunks that own them. */
export async function planOther(draft: Draft, _maxChunk: number): Promise<Plan> {
  throw new Error(`SQL for a ${draft.kind} draft is not built yet.`)
}
