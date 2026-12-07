import type { Status } from './vocab.ts'

export type Level = 'success' | 'error' | 'warning' | 'note'

export type ActivityLine = {
  time: string
  level: Level
  action: string
  candidate_id?: string
  message: string
  detail?: string
}

export type RunInfo = {
  id: number
  /** What is happening now, such as Fetching the Hellfire wiki page. */
  label: string
  /** The run itself, such as Full run · every smg. */
  title: string
  job: 'find' | 'draft' | 'approve' | 'queue' | 'full' | 'check'
  done: number
  skipped: number
  left: number
  failed: number
  paused: boolean
  current: { id: string; name: string } | null
  step: string | null
}

export type BarState = {
  mode: 'idle' | 'working' | 'paused'
  label: string
  progress: number | null
  run: RunInfo | null
  /** Waiting for their turn behind the one in progress: page fetches (a count) and drafts (the row names, in click order). */
  queued: { fetches: number; drafts: string[] }
}

export type AppState = {
  ready: boolean
  agent: AgentId
  extract: ExtractInfo | null
  bar: BarState
  recent: ActivityLine[]
}

export type AgentId = 'claude' | 'codex'

export type ExtractInfo = {
  name: string
  created: string
  extractor: string
  format: number
  status: string
  game: string
  candidates: number
  working: number
  removed: number
}

export type ListRow = {
  id: string
  name: string
  extractName: string
  slug: string
  group: string
  itemType: string | null
  subtype: string | null
  characterId: string | null
  family: string | null
  named: boolean
  origin: string
  status: Status
  /** Find pages has run to the end for this row. */
  found: boolean
  image: string | null
  duplicates: { id: string; name: string; group: string; groupLabel: string }[]
  removed: boolean
  removedReason: string | null
  renamed: boolean
}

export type GroupNode = {
  key: string
  label: string
  group: string
  itemType: string | null
  subtype: string | null
  characterId: string | null
  family: string | null
  total: number
  found: number
  /** Rows whose draft is approved, exported ones included. */
  approved: number
  done: number
  attention: number
  /** Rows with a card image. */
  images: number
  children: GroupNode[]
  /** The rows of a leaf group, by name, for the side rail. */
  items?: { id: string; name: string; status: string }[]
}

export type RawRecord = {
  role: string
  recordType: string
  recordId: string
  file: string
  body: unknown
}

export type CandidateDetail = ListRow & {
  pathOriginal: string
  className: string
  category: string
  hasObject: boolean
  records: { role: string; recordType: string; recordId: string; file: string }[]
  imageChosen: boolean
  typeCorrected: boolean
  attention: { step: string; message: string; detail: string | null; at: string } | null
  /** The rarities in the item's draft (the approved revision when there is one). Empty before a draft. */
  rarities: string[]
  /** Legendary or pearlescent when the game files say so for this row's own record. */
  extractRarity: 'legendary' | 'pearlescent' | null
  /** Another draft uses the same id, or a shared name and an id the rule does not give. */
  idProblems: string[]
}
