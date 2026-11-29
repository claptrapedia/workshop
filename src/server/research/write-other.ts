import type { WriteResult } from './write.ts'

/** Enemies, locations, missions and base rows. Written in the chunk that owns them. */
export async function writeOtherDraft(id: string, _onStep?: (label: string) => void): Promise<WriteResult> {
  throw new Error(`Drafts for ${id} are not supported yet.`)
}
