import fs from 'node:fs'
import { EventEmitter } from 'node:events'
import { paths } from './config.ts'
import type { ActivityLine, BarState, Level } from '../shared/types.ts'

/**
 * The one work bar and the line under it. Every job that takes time reports here.
 * Navigation in the browser never touches it; only the server changes it.
 */

export const bus = new EventEmitter()
bus.setMaxListeners(100)

type Task = { id: number; label: string; progress: number | null }

let nextTask = 1
const tasks: Task[] = []
let runState: BarState['run'] = null
let queued: BarState['queued'] = { fetches: 0, drafts: [] }

export function barState(): BarState {
  const top = tasks[tasks.length - 1]
  if (top) {
    return { mode: 'working', label: top.label, progress: top.progress, run: runState, queued }
  }
  if (runState) {
    const total = runState.done + runState.skipped + runState.left
    const progress = total ? (runState.done + runState.skipped) / total : 0
    return {
      mode: runState.paused ? 'paused' : 'working',
      label: runState.label,
      progress,
      run: runState,
      queued,
    }
  }
  return { mode: 'idle', label: 'Idle', progress: 0, run: null, queued }
}

function emitBar(): void {
  bus.emit('event', { type: 'bar', bar: barState() })
}

export type TaskHandle = {
  label(text: string): void
  progress(value: number | null): void
}

/** Run a job on the bar. The label says what is happening, in plain language. */
export async function task<T>(label: string, fn: (handle: TaskHandle) => Promise<T> | T): Promise<T> {
  const entry: Task = { id: nextTask++, label, progress: null }
  tasks.push(entry)
  emitBar()
  const handle: TaskHandle = {
    label(text) {
      entry.label = text
      emitBar()
    },
    progress(value) {
      entry.progress = value
      emitBar()
    },
  }
  try {
    return await fn(handle)
  } finally {
    const index = tasks.indexOf(entry)
    if (index >= 0) tasks.splice(index, 1)
    emitBar()
  }
}

/** How many page fetches are waiting their turn, shown on the bar. */
export function setQueued(n: number): void {
  queued = { ...queued, fetches: n }
  emitBar()
}

/** The drafts waiting their turn, by row name, shown on the bar. */
export function setDraftsQueued(names: string[]): void {
  queued = { ...queued, drafts: [...names] }
  emitBar()
}

export function setRun(next: BarState['run']): void {
  runState = next
  emitBar()
}

export function busy(): boolean {
  return tasks.length > 0
}

/* ------------------------------------------------------------------ */
/* Activity                                                            */
/* ------------------------------------------------------------------ */

export type LogInput = {
  level: Level
  action: string
  message: string
  candidate_id?: string | null
  detail?: string | null
}

export function log(input: LogInput): ActivityLine {
  const line: ActivityLine = {
    time: new Date().toISOString(),
    level: input.level,
    action: input.action,
    ...(input.candidate_id ? { candidate_id: input.candidate_id } : {}),
    message: input.message,
    ...(input.detail ? { detail: input.detail } : {}),
  }
  const file = paths().activity
  try {
    fs.mkdirSync(paths().store, { recursive: true })
    fs.appendFileSync(file, `${JSON.stringify(line)}\n`)
  } catch (error) {
    console.error(`Could not write ${file}: ${(error as Error).message}`)
  }
  bus.emit('event', { type: 'activity', line })
  return line
}

export function readActivity(limit = 0): ActivityLine[] {
  const file = paths().activity
  if (!fs.existsSync(file)) return []
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
  const slice = limit ? lines.slice(-limit) : lines
  const out: ActivityLine[] = []
  for (const text of slice) {
    try {
      out.push(JSON.parse(text) as ActivityLine)
    } catch {
      /* a torn line is skipped */
    }
  }
  return out
}

/*
 * Tells open pages to reload some of their data. A run touches a row every few milliseconds, so the
 * keys are gathered and sent at most twice a second: a 200-row run asks each page to reload a
 * handful of times, not 200, and the server never has a pile of reloads to work through.
 */
const pendingKeys = new Set<string>()
let flushTimer: ReturnType<typeof setTimeout> | null = null
export const INVALIDATE_EVERY_MS = 500

export function invalidate(...keys: string[]): void {
  for (const k of keys) pendingKeys.add(k)
  if (flushTimer) return
  flushTimer = setTimeout(flushInvalidations, INVALIDATE_EVERY_MS)
  flushTimer.unref?.()
}

/** Sends the gathered keys now. */
export function flushInvalidations(): void {
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = null
  if (!pendingKeys.size) return
  const keys = [...pendingKeys]
  pendingKeys.clear()
  bus.emit('event', { type: 'invalidate', keys })
}
