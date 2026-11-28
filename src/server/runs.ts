import { completeAgent, getAgent, type AgentId } from './agent.ts'
import { getDb, settingGet, settingSet } from './db.ts'
import { groups, scopeCandidates } from './library.ts'
import { exportMigration, testMigration } from './migrate.ts'
import {
  allowingEveryItem,
  fetchItemSource,
  findPages,
  markSourceStale,
  researchView,
  writeDraft,
  type AgentReply,
} from './research.ts'
import { probeSignal, sameSignal, type SourceReaders } from './sources.ts'
import type { ItemSource, RunJob, RunScopeKind, RunView, SourceSignal } from '../shared/types.ts'

const GEAR = new Set(['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact'])

type RunItem = { id: string; name: string; parentKey: string }

type StoredRun = {
  job: RunJob
  scopeKind: RunScopeKind
  scopeKey: string
  scopeLabel: string
  refetch: boolean
  status: 'running' | 'paused' | 'cancelled' | 'stopped' | 'done'
  queue: RunItem[]
  done: number
  skipped: number
  current: RunItem | null
  step: string
  error: string | null
  lines: string[]
  seen: string[]
}

type Outcome = 'ok' | 'skip' | 'attention' | 'hold'

let generation = 0
let looping = false
let pauseFlag = false
let cancelFlag = false

type RunIO = {
  reply?: AgentReply
  readers?: SourceReaders
  probe?: (site: ItemSource['site'], url: string) => Promise<SourceSignal>
  testMigration?: (id: string) => Promise<{ changed: boolean }>
  exportMigration?: (id: string) => { filename: string }
}

let io: RunIO = {}

export function setRunIO(next: RunIO): void {
  io = next
}

export function runView(): RunView {
  const state = load()
  const live = state?.status === 'running' || state?.status === 'paused'
  const refetch = live && state ? state.refetch : settingGet('refetch') === '1'
  if (!state) {
    return {
      status: 'idle',
      job: null,
      scopeLabel: '',
      refetch,
      done: 0,
      skipped: 0,
      remaining: 0,
      currentName: null,
      step: '',
      error: null,
      lines: [],
    }
  }
  return {
    status: state.status,
    job: state.job,
    scopeLabel: state.scopeLabel,
    refetch,
    done: state.done,
    skipped: state.skipped,
    remaining: state.queue.length,
    currentName: state.current?.name ?? null,
    step: state.step,
    error: state.error,
    lines: state.lines,
  }
}

export function setRefetch(on: boolean): RunView {
  settingSet('refetch', on ? '1' : '0')
  const state = load()
  if (state && (state.status === 'running' || state.status === 'paused')) {
    state.refetch = on
    save(state)
  }
  return runView()
}

export function startRun(job: RunJob, scopeKind: RunScopeKind, key: string): RunView {
  const current = load()
  if (current?.status === 'running') throw new Error('A run is already going. Pause or cancel it first.')
  const items = scopeCandidates(scopeKind, key)
  if (!items.length) throw new Error('That scope has no items in the working set.')
  pauseFlag = false
  cancelFlag = false
  const state: StoredRun = {
    job,
    scopeKind,
    scopeKey: key,
    scopeLabel: labelFor(scopeKind, key, items),
    refetch: settingGet('refetch') === '1',
    status: 'running',
    queue: items,
    done: 0,
    skipped: 0,
    current: null,
    step: 'Starting',
    error: null,
    lines: [],
    seen: [],
  }
  save(state)
  generation += 1
  void loop(generation)
  return runView()
}

export function pauseRun(): RunView {
  const state = load()
  if (!state || state.status !== 'running') throw new Error('There is no run to pause.')
  pauseFlag = true
  state.step = 'Pausing after the current step'
  save(state)
  return runView()
}

export function resumeRun(): RunView {
  const state = load()
  if (!state || state.status !== 'paused') throw new Error('There is no paused run.')
  pauseFlag = false
  cancelFlag = false
  state.status = 'running'
  state.error = null
  state.step = 'Resuming'
  save(state)
  generation += 1
  void loop(generation)
  return runView()
}

export function cancelRun(): RunView {
  cancelFlag = true
  const state = load()
  if (!state) return runView()
  state.queue = []
  state.current = null
  if (state.status !== 'running') {
    state.status = 'cancelled'
    state.step = 'Cancelled'
    save(state)
  } else {
    state.step = 'Cancelling after the current step'
    save(state)
  }
  return runView()
}

export function haltRuns(): void {
  generation += 1
  pauseFlag = false
  cancelFlag = true
}

export function resumeIfNeeded(): void {
  const state = load()
  if (state?.status !== 'running') return
  pauseFlag = false
  cancelFlag = false
  generation += 1
  void loop(generation)
}

async function loop(token: number): Promise<void> {
  if (looping) return
  looping = true
  try {
    while (token === generation) {
      const state = load()
      if (!state || state.status !== 'running') return
      if (cancelFlag) {
        state.queue = []
        state.current = null
        state.status = 'cancelled'
        state.step = 'Cancelled'
        save(state)
        return
      }
      if (pauseFlag) {
        state.status = 'paused'
        state.step = 'Paused'
        save(state)
        return
      }
      const item = state.queue[0]
      if (!item) {
        state.status = 'done'
        state.current = null
        state.step = 'Finished'
        save(state)
        return
      }
      state.current = item
      save(state)
      let outcome: Outcome
      try {
        outcome = await stepItem(state, item, token)
      } catch (error) {
        if (token !== generation) return
        const text = message(error)
        const latest = load() ?? state
        latest.status = 'stopped'
        latest.error = text
        latest.step = `Stopped on ${item.name}`
        note(latest, `${latest.step}\n${text}`)
        save(latest)
        return
      }
      if (token !== generation) return
      if (outcome === 'hold') continue
      const latest = load()
      if (!latest || latest.status !== 'running') return
      if (latest.queue[0]?.id === item.id) latest.queue.shift()
      latest.done += 1
      if (outcome === 'skip') latest.skipped += 1
      if (outcome === 'ok') clearAttention(item.id)
      latest.current = null
      save(latest)
    }
  } finally {
    looping = false
  }
}

async function stepItem(state: StoredRun, item: RunItem, token: number): Promise<Outcome> {
  return allowingEveryItem(async () => {
    let worked = false
    let failed = false
    let factsChanged = false
    const reply = fallbackReply()
    let view
    try {
      view = researchView(item.id)
    } catch (error) {
      if (isHard(error)) throw error
      note(state, `${item.name}: ${message(error)}`)
      save(state)
      return 'skip'
    }
    if (state.job === 'find-pages' || (state.job === 'full' && !view.sources.some((row) => !row.rejected))) {
      state.step = `Finding pages for ${item.name}`
      save(state)
      try {
        await findForRun(item.id)
        note(state, `${item.name}: pages stored`)
        worked = true
      } catch (error) {
        if (isHard(error)) throw error
        if (researchView(item.id).sources.some((row) => !row.rejected)) {
          note(state, `${item.name}: kept the pages already stored`)
          worked = true
        } else {
          attend(item.id, 'find-pages', null, message(error))
          note(state, `${item.name} needs attention`)
          failed = true
        }
      }
    }
    if (state.job === 'find-pages') {
      save(state)
      return failed ? 'attention' : worked ? 'ok' : 'skip'
    }
    if (hold(token)) {
      save(state)
      return 'hold'
    }

    const fresh = researchView(item.id)
    const sources = [...fresh.sources, ...fresh.shared].filter((row) => !row.rejected)
    for (const source of sources) {
      if (hold(token)) {
        save(state)
        return 'hold'
      }
      if (state.seen.includes(source.url)) {
        note(state, `${item.name}: ${source.url} already handled in this run`)
        continue
      }
      const unchanged = await signalMatches(state, source)
      if (unchanged) {
        state.seen.push(source.url)
        note(state, `${item.name}: ${source.url} unchanged`)
        save(state)
        continue
      }
      state.step = `Fetching ${source.url}`
      save(state)
      if (!state.refetch && source.signal) {
        markSourceStale(source.id)
        note(state, `${item.name}: ${source.url} needs a new capture`)
      }
      try {
        const next = await fetchItemSourceSafe(source.id, item.id)
        const after = [...next.sources, ...next.shared].find((row) => row.id === source.id)
        state.seen.push(source.url)
        if (!after || after.error) {
          const text = after?.error || 'The capture failed.'
          attend(item.id, 'capture', source.url, text)
          note(state, `${item.name}: capture failed\n${text}`)
          failed = true
        } else if (factsDiffer(source, after)) {
          factsChanged = true
          worked = true
          note(state, `${item.name}: facts changed on ${source.url}`)
        } else {
          worked = true
          note(state, `${item.name}: facts unchanged on ${source.url}`)
        }
        save(state)
      } catch (error) {
        if (isHard(error)) throw error
        const text = message(error)
        attend(item.id, 'capture', source.url, text)
        note(state, `${item.name}: capture failed\n${text}`)
        failed = true
        save(state)
      }
    }
    if (hold(token)) {
      save(state)
      return 'hold'
    }
    if (!GEAR.has(item.parentKey)) {
      note(state, `${item.name}: no draft on this record yet`)
      save(state)
      return failed ? 'attention' : worked ? 'ok' : 'skip'
    }
    const current = researchView(item.id)
    if (state.job === 'full' && current.canWrite && !current.draft?.approved) {
      state.step = `Writing the draft for ${item.name}`
      save(state)
      try {
        const drafted = await writeDraft(item.id, reply)
        note(state, `${item.name}: draft saved by ${drafted.draft?.model ?? 'the agent'}`)
        worked = true
      } catch (error) {
        if (isHard(error)) throw error
        attend(item.id, 'draft', null, message(error))
        note(state, `${item.name} needs attention`)
        failed = true
      }
    } else if (factsChanged && current.draft?.approved) {
      const migrated = await publishChange(state, item, reply)
      if (migrated === 'attention') failed = true
      if (migrated === 'ok') worked = true
    } else if (current.draft?.approved) {
      note(state, `${item.name}: draft stays approved`)
    }
    save(state)
    if (failed) return 'attention'
    return worked ? 'ok' : 'skip'
  })
}

async function publishChange(state: StoredRun, item: RunItem, reply: AgentReply): Promise<'ok' | 'attention'> {
  const before = researchView(item.id).draft
  const beforeText = draftText(before)
  state.step = `Writing the draft for ${item.name}`
  save(state)
  try {
    const drafted = await writeDraft(item.id, reply, { keepApproved: true })
    note(state, `${item.name}: prose written by ${drafted.draft?.model ?? 'the agent'}`)
  } catch (error) {
    if (isHard(error)) throw error
    attend(item.id, 'draft', null, message(error))
    return 'attention'
  }
  const after = researchView(item.id).draft
  const afterText = draftText(after)
  if (beforeText === afterText) {
    note(state, `${item.name}: prose unchanged, no migration`)
    return 'ok'
  }
  state.step = `Testing the migration for ${item.name}`
  save(state)
  try {
    const tested = io.testMigration ? await io.testMigration(item.id) : await testMigration(item.id)
    if (!tested.changed) {
      note(state, `${item.name}: unchanged prose, no file`)
      return 'ok'
    }
    state.step = `Exporting ${item.name}`
    save(state)
    const exported = io.exportMigration ? io.exportMigration(item.id) : exportMigration(item.id)
    note(state, `${item.name}: wrote ${exported.filename}`)
    return 'ok'
  } catch (error) {
    if (isHard(error)) throw error
    const text = message(error)
    if (/changes nothing|already in/i.test(text)) {
      note(state, `${item.name}: ${text}`)
      return 'ok'
    }
    attend(item.id, 'migration', null, text)
    note(state, `${item.name}: migration failed\n${text}`)
    return 'attention'
  }
}

async function signalMatches(state: StoredRun, source: ItemSource): Promise<boolean> {
  if (state.refetch || !source.signal || !source.via) return false
  state.step = `Checking ${source.url}`
  save(state)
  try {
    const probed = io.probe ? await io.probe(source.site, source.url) : await probeSignal(source.site, source.url)
    return sameSignal(source.signal, probed)
  } catch (error) {
    if (isHard(error)) throw error
    note(state, `${source.url}: change signal missing, capturing again`)
    return false
  }
}

function fetchItemSourceSafe(sourceId: string, viewerId: string) {
  return fetchItemSource(sourceId, io.readers ?? {}, viewerId)
}

async function findForRun(id: string): Promise<void> {
  const primary = getAgent()
  const other: AgentId = primary === 'claude' ? 'codex' : 'claude'
  const ask = io.reply
    ? async () => findPages(id, io.reply)
    : async (agent: AgentId) => findPages(id, (purpose, prompt) => completeAgent(agent, prompt, purpose))
  try {
    await ask(primary)
  } catch (error) {
    if (isHard(error)) throw error
    try {
      await ask(other)
    } catch (second) {
      if (isHard(second)) throw second
      throw new Error(`${primary}:\n${message(error)}\n\n${other}:\n${message(second)}`)
    }
  }
}

function fallbackReply(): AgentReply {
  if (io.reply) return io.reply
  return async (purpose, prompt) => {
    const primary = getAgent()
    const other: AgentId = primary === 'claude' ? 'codex' : 'claude'
    try {
      return await completeAgent(primary, prompt, purpose)
    } catch (error) {
      if (isHard(error)) throw error
      try {
        return await completeAgent(other, prompt, purpose)
      } catch (second) {
        if (isHard(second)) throw second
        throw new Error(`Primary ${primary} failed.\n${message(error)}\n\n${other} failed.\n${message(second)}`)
      }
    }
  }
}

function hold(token: number): boolean {
  return token !== generation || pauseFlag || cancelFlag
}

function attend(id: string, step: string, url: string | null, text: string): void {
  getDb()
    .prepare(
      `INSERT INTO attention (candidate_id, body) VALUES (?, ?)
       ON CONFLICT(candidate_id) DO UPDATE SET body = excluded.body`,
    )
    .run(id, JSON.stringify({ step, url, text, at: new Date().toISOString() }))
}

function clearAttention(id: string): void {
  getDb().prepare('DELETE FROM attention WHERE candidate_id = ?').run(id)
}

function factsDiffer(before: ItemSource, after: ItemSource): boolean {
  if (!before.via && !before.fact) return false
  if ((before.fact ?? '') !== (after.fact ?? '')) return true
  const previous = before.signal?.factHash
  const next = after.signal?.factHash
  return Boolean(previous && next && previous !== next)
}

function isHard(error: unknown): boolean {
  const text = message(error)
  const code = (error as { code?: string }).code
  if (code === 'ENOSPC' || code === 'EIO' || code === 'EROFS' || code === 'SQLITE_CANTOPEN' || code === 'SQLITE_IOERR') {
    return true
  }
  return /was not found on PATH|ECONNREFUSED|could not connect|the database system is|SQLITE_|disk I\/O error|no space left/i.test(text)
}

function draftText(draft: { summary?: string; description?: string; notes?: string; card?: unknown } | null | undefined): string {
  return `${draft?.summary ?? ''}\n${draft?.description ?? ''}\n${draft?.notes ?? ''}\n${JSON.stringify(draft?.card ?? {})}`
}

function note(state: StoredRun, line: string): void {
  state.lines = [...state.lines, line].slice(-40)
}

function labelFor(kind: RunScopeKind, key: string, items: RunItem[]): string {
  if (kind === 'everything') return 'Everything'
  if (kind === 'item') return items[0]?.name || 'Item'
  for (const parent of groups(false)) {
    if (parent.key === key) return parent.label
    const child = parent.children.find((entry) => entry.key === key)
    if (child) return child.label
  }
  return key
}

function load(): StoredRun | null {
  const row = getDb().prepare(`SELECT value FROM meta WHERE key = 'run'`).get() as { value: string } | undefined
  if (!row) return null
  try {
    return JSON.parse(row.value) as StoredRun
  } catch {
    return null
  }
}

function save(state: StoredRun): void {
  getDb()
    .prepare(
      `INSERT INTO meta (key, value) VALUES ('run', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(JSON.stringify(state))
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
