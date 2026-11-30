/**
 * A draft is the proposed catalogue entry for one candidate. Facts come from the extract
 * and the captures, decided by the selected agent; prose is written by the agent once the
 * facts are decided. Code never writes a sentence.
 */

export type ElementRow = { element_id: string; multiplier_min: number | null; multiplier_max: number | null }

export type Roll = {
  level: number | null
  damage: number | null
  accuracy: number | null
  fire_rate: number | null
  magazine: number | null
  capacity: number | null
  recharge_rate: number | null
  recharge_delay: number | null
  element_id: string | null
  projectiles: number | null
  multiplier: number | null
}

export type StatRange = { card_stat_id: string; value_min: number; value_max: number }
export type SkillPoints = { skill_id: string; points: number }
export type Flavour = { kind: 'red' | 'white'; quote: string; summary: string | null; description: string | null; notes: string | null; self: boolean }
export type Prefix = { name: string; summary: string | null }
export type KeywordRow = { keyword: string; target_kind: 'effect' | 'element' | 'manufacturer' | 'rarity' | 'family' | 'rank' | 'class' | 'subtype' | 'character'; target_id: string; item_type_id?: string | null }
export type PartRow = { slot_id: string; part_id: string; name: string; summary: string | null; subtype_id: string | null; manufacturer_id: string | null; required: boolean; modifiers: string[] }
export type SlotRow = { slot_id: string; min_count: number; max_count: number }
export type SourceRef = { id: string | null; candidate_id: string | null; name: string }

export type ItemDraft = {
  kind: 'item'
  id: string
  slug: string
  name: string
  item_type_id: string
  subtype_id: string | null
  character_id: string | null
  dlc_id: string | null
  plain: boolean
  projectile_min: number | null
  projectile_max: number | null
  summary: string
  description: string | null
  notes: string | null
  manufacturers: string[]
  rarities: string[]
  elements: ElementRow[]
  /** An artifact names the action skill the page says it changes. There is no column; it is review context. */
  action_skill_id: string | null
  roll: Roll | null
  stat_ranges: StatRange[]
  skills: SkillPoints[]
  abilities: string[]
  flavours: Flavour[]
  prefixes: Prefix[]
  aliases: string[]
  tags: string[]
  keywords: KeywordRow[]
  part_slots: SlotRow[]
  parts: PartRow[]
  drops: { enemies: SourceRef[]; locations: SourceRef[]; missions: SourceRef[]; pools: string[] }
  references: string[]
  conflicts: string[]
  /** Prose fields that record a fact the published sentence does not, with the reason. */
  changed?: Record<string, string>
  /** Drop sources the operator removed. Removing one does not remove the others. */
  drops_removed?: { enemy_id?: string | null; location_id?: string | null; mission_id?: string | null; pool_id?: string | null }[]
}

export type EnemyDraft = {
  kind: 'enemy'
  id: string
  slug: string
  name: string
  dlc_id: string | null
  enemy_kind: 'named' | 'boss' | 'mob'
  family_id: string | null
  rank_id: string | null
  summary: string
  description: string | null
  locations: SourceRef[]
  missions: SourceRef[]
  conflicts: string[]
  changed?: Record<string, string>
}

export type LocationDraft = {
  kind: 'location'
  id: string
  slug: string
  name: string
  dlc_id: string | null
  summary: string
  description: string | null
  conflicts: string[]
  changed?: Record<string, string>
}

export type MissionDraft = {
  kind: 'mission'
  id: string
  slug: string
  name: string
  dlc_id: string | null
  story: boolean
  summary: string
  description: string | null
  enemies: SourceRef[]
  conflicts: string[]
  changed?: Record<string, string>
}

/** A base row from the published migration whose description is still null (chunk 12). */
export type BaseDraft = {
  kind: 'base'
  table: string
  id: string
  character_id: string | null
  name: string
  summary: string | null
  description: string | null
  card_line: string | null
  conflicts: string[]
  changed?: Record<string, string>
}

export type Draft = ItemDraft | EnemyDraft | LocationDraft | MissionDraft | BaseDraft

export type DraftRecord = {
  candidateId: string
  data: Draft
  status: 'draft' | 'approved' | 'exported'
  revision: number
  approvedData: Draft | null
  approvedAt: string | null
  agent: string | null
  model: string | null
  proseModel: string | null
  writtenAt: string | null
  editedAt: string | null
  exportedRevision: number | null
  exportedFile: string | null
  exportedAt: string | null
  /** The published row this draft would change, read from the catalogue when it was written. */
  published: Record<string, unknown> | null
}

export const PROSE_FIELDS = ['summary', 'description', 'notes', 'card_line'] as const

export function emptyRoll(): Roll {
  return { level: null, damage: null, accuracy: null, fire_rate: null, magazine: null, capacity: null, recharge_rate: null, recharge_delay: null, element_id: null, projectiles: null, multiplier: null }
}
