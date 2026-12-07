import { all, now, one, run } from './store/db.ts'
import { findRow, groupKey, workingRows, type Row } from './library.ts'
import { AgentMissing } from './agents/run.ts'
import { CatalogueDown } from './catalogue/db.ts'
import { capturesFor, getCapture, markChecked, markRecapture, siteOf, SITE_LABEL, type Capture } from './sources/captures.ts'
import { wikiRevision, wikiTitle } from './sources/wiki.ts'
import { render } from './sources/browser.ts'
import { extractFacts, factsHash, htmlToText } from './sources/text.ts'
import { activeUrls, libraryPages, libraryUrls, matchingLibrary, scopesOf } from './research/sources.ts'
import { draftInputsHash, getDraft } from './research/drafts.ts'
import { gatherEvidence } from './research/evidence.ts'
import { inputsHash } from './research/write.ts'
import { fetchWithReport } from './routes/sources.ts'
import { draftInLine, findWithReport, writeWithReport } from './routes/research.ts'
import { approveDraft } from './research/drafts.ts'
import { clearAttention, setAttention } from './routes/sources.ts'
import { internalNames, rarityClaims } from '../shared/prose-check.ts'
import { idProblems } from './research/ids.ts'
import { findLinkedPages } from './research/find.ts'
import { addToQueue } from './routes/migrate.ts'
import { invalidate, log, setRun } from './work.ts'
import { ITEM_TYPE_IDS } from '../shared/vocab.ts'
import { allCachedBase } from './research/base.ts'

function baseKeysNeeding(): string[] {
  return allCachedBase().filter((b) => b.needs.length).map((b) => b.key)
}
import type { RunInfo } from '../shared/types.ts'

/**
 * A run walks the working set one item at a time. It is meant to be left: a failed step
 * marks that item and the run takes the next one. It stops only on a hard error. Pause
 * finishes the step in flight; Resume and a restart continue from the next unfinished item.
 */

/**
 * The phases: find pages, write drafts, add approved drafts to the queue. Each skips what is
 * already done for that phase unless Redo is on. 'full' is the older one-step run (find when
 * there are no pages, fetch, write), still used by the item page and the long text.
 */
export type Job = 'find' | 'draft' | 'approve' | 'queue' | 'full' | 'check'
export const PHASES = new Set<Job>(['find', 'draft', 'approve', 'queue'])
export type Scope =
  | { kind: 'all' }
  | { kind: 'type'; itemType: string }
  | { kind: 'subtype'; itemType: string; subtype: string }
  | { kind: 'item'; id: string }
  | { kind: 'from'; group: string | null; from: string | null }
  | { kind: 'base'; keys?: string[] }

type RunRow = {
  id: number
  job: Job
  scope: string
  label: string
  refetch: number
  state: 'running' | 'paused' | 'cancelled' | 'done' | 'stopped'
  items: string
  position: number
  done: number
  skipped: number
  failed: number
  shared_done: string
  current: string | null
  step: string | null
  error: string | null
}

const DRAFTABLE = new Set([...ITEM_TYPE_IDS, 'enemy', 'location', 'mission', 'character', 'skill', 'manufacturer', 'base'])

/** The network steps. Tests replace them. */
export const runDeps = {
  fetch: (url: string, owner: { candidateId?: string | null; name: string }) => fetchWithReport(url, owner),
  signal: (capture: Capture) => checkSignal(capture),
  links: (id: string) => findLinkedPages(id),
}

let driving: number | null = null
const stopRequests = new Set<number>()

export function currentRun(): RunRow | null {
  return one<RunRow>(`SELECT * FROM runs WHERE state IN ('running', 'paused', 'stopped') ORDER BY id DESC LIMIT 1`) ?? null
}

function getRun(id: number): RunRow {
  return one<RunRow>('SELECT * FROM runs WHERE id = ?', id)!
}

/** The step in plain language, with the item in it: Finding pages for Hellfire. */
function sentence(step: string, name: string): string {
  if (!name) return step[0]!.toUpperCase() + step.slice(1)
  if (step === 'finding pages') return `Finding pages for ${name}`
  if (step === 'starting') return `Starting ${name}`
  const fetching = /^fetching the (.+) page( again)?$/.exec(step)
  if (fetching) return `Fetching the ${name} ${fetching[1]} page${fetching[2] ?? ''}`
  const checking = /^checking the (.+) page$/.exec(step)
  if (checking) return `Checking the ${name} ${checking[1]} page`
  if (step.includes(name)) return step[0]!.toUpperCase() + step.slice(1)
  return `${step[0]!.toUpperCase()}${step.slice(1)} · ${name}`
}

function info(r: RunRow): RunInfo {
  const items = JSON.parse(r.items) as string[]
  const cur = r.current ? findRow(r.current) : null
  const name = cur?.name ?? r.current ?? ''
  const now = r.step ? sentence(r.step, name) : r.label
  return {
    id: r.id,
    label: r.state === 'stopped' ? `Stopped at ${name || 'an item'} · ${r.label}` : now,
    title: r.label,
    job: r.job,
    done: r.done,
    skipped: r.skipped,
    left: Math.max(0, items.length - r.position),
    failed: r.failed,
    paused: r.state === 'paused' || r.state === 'stopped',
    current: r.current ? { id: r.current, name: cur?.name ?? r.current } : null,
    step: r.step,
  }
}

export function publishRun(): void {
  const r = currentRun()
  setRun(r ? info(r) : null)
}

function update(id: number, patch: Partial<Record<keyof RunRow, string | number | null>>): RunRow {
  const keys = Object.keys(patch)
  run(`UPDATE runs SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...keys.map((k) => patch[k as keyof RunRow] as string | number | null), now(), id)
  const r = getRun(id)
  publishRun()
  return r
}

/** The candidates a scope walks, in list order. */
export function itemsFor(scope: Scope, job: Job): { ids: string[]; label: string } {
  const rows = workingRows().sort((a, b) => groupKey(a).localeCompare(groupKey(b)) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const name = JOB_NAME[job]
  const draftable = (r: Row) => DRAFTABLE.has(r.group)
  switch (scope.kind) {
    case 'all':
      return { ids: rows.filter(draftable).map((r) => r.id), label: `${name} · everything` }
    case 'type':
      return { ids: rows.filter((r) => r.group === scope.itemType).map((r) => r.id), label: `${name} · every ${scope.itemType.replace('-', ' ')}` }
    case 'subtype':
      return { ids: rows.filter((r) => r.group === scope.itemType && r.subtype === scope.subtype).map((r) => r.id), label: `${name} · every ${scope.subtype.replace('-', ' ')}` }
    case 'item': {
      const r = findRow(scope.id)
      if (!r) throw new Error(`There is no candidate ${scope.id}.`)
      return { ids: [r.id], label: `${name} · ${r.name}` }
    }
    case 'base': {
      const keys = scope.keys ?? baseKeysNeeding()
      return { ids: keys, label: `${name} · the long text on published rows` }
    }
    case 'from': {
      const start = scope.from ? findRow(scope.from) : null
      const group = scope.group ?? (start ? groupKey(start) : null)
      if (!group) throw new Error('Start from here needs a row or a group.')
      const inGroup = rows.filter((r) => groupKey(r) === group || groupKey(r).startsWith(`${group}/`) || r.group === group)
      const index = start ? inGroup.findIndex((r) => r.id === start.id) : 0
      const from = inGroup.slice(Math.max(0, index))
      return { ids: from.filter(draftable).map((r) => r.id), label: `${name} · from ${start?.name ?? group}` }
    }
  }
}

const JOB_NAME: Record<Job, string> = { find: 'Find pages', draft: 'Write drafts', approve: 'Approve drafts', queue: 'Add to queue', full: 'Full run', check: 'Check for updates' }
/** Every page a row has to write from: its own, then the library pages it gets. */
function pageUrls(row: Row): string[] {
  return [...new Set([...activeUrls(row.id), ...libraryUrls(row)])]
}

/** Why a phase skipped rows, for the line at the end of a run. */
const SKIP_REASON: Partial<Record<Job, string>> = { find: 'already found', draft: 'already drafted, approved or no pages of its own or from the library', approve: 'no draft, or already approved or exported', queue: 'already queued or not approved' }

function queued(id: string): boolean {
  const d = getDraft(id)
  return !!d && !!one('SELECT 1 FROM queue WHERE candidate_id = ? AND revision = ?', id, d.revision)
}

/** Whether a phase has nothing to do for a row. With Redo, only what the phase can never do is skipped. */
export function phaseSkips(id: string, job: Job, redo: boolean): boolean {
  if (job === 'find') return !redo && !!one('SELECT 1 FROM finds WHERE candidate_id = ?', id)
  if (job === 'draft') {
    const d = getDraft(id)
    if (d?.status === 'approved') return true
    const row = findRow(id)
    if (!row || pageUrls(row).length === 0) return true
    return !redo && !!d
  }
  if (job === 'approve') return getDraft(id)?.status !== 'draft'
  if (job === 'queue') return getDraft(id)?.status !== 'approved' || queued(id)
  return false
}

function isDone(id: string, job: Job): boolean {
  if (job === 'find') return activeUrls(id).length > 0
  const d = getDraft(id)
  return !!d && (d.status !== 'draft' || draftInputsHash(id) === safeInputsHash(id))
}

function safeInputsHash(id: string): string | null {
  try {
    return inputsHash(gatherEvidence(id))
  } catch {
    return null
  }
}

export class RunBusy extends Error {}

export function startRun(job: Job, scope: Scope, refetch = false): RunRow {
  // For the phases, refetch is Redo: do the rows again that are already done.
  const existing = currentRun()
  if (existing && existing.state === 'running') throw new RunBusy(`A run is going: ${existing.label}. Pause or cancel it first.`)
  if (existing) update(existing.id, { state: 'cancelled' })
  let ids: string[]
  let label: string
  if (job === 'check') {
    ids = checkTargets()
    label = `Check for updates${refetch ? ' · refetch on' : ''}`
  } else {
    const found = itemsFor(scope, job)
    ids = found.ids
    label = `${found.label}${refetch ? (PHASES.has(job) ? ' · redo' : ' · refetch on') : ''}`
  }
  let skippedAtStart = 0
  if (PHASES.has(job)) {
    // A phase skips the rows it has nothing to do for, before it starts.
    const todo = ids.filter((id) => !phaseSkips(id, job, refetch))
    skippedAtStart = ids.length - todo.length
    ids = todo
  } else if (scope.kind === 'from' && job !== 'check') ids = ids.filter((id) => !isDone(id, job))
  run(
    `INSERT INTO runs (job, scope, label, refetch, state, items, position, done, skipped, failed, shared_done, created_at, updated_at) VALUES (?, ?, ?, ?, 'running', ?, 0, 0, ?, 0, '[]', ?, ?)`,
    job,
    JSON.stringify(scope),
    label,
    refetch ? 1 : 0,
    JSON.stringify(ids),
    skippedAtStart,
    now(),
    now(),
  )
  const created = one<RunRow>('SELECT * FROM runs ORDER BY id DESC LIMIT 1')!
  log({ level: 'note', action: 'run', message: `${label} started: ${ids.length} ${job === 'check' ? 'pages' : 'items'}${skippedAtStart ? `, ${skippedAtStart} skipped (${SKIP_REASON[job]})` : ''}.` })
  publishRun()
  void drive(created.id)
  return created
}

export function pauseRun(): RunRow | null {
  const r = currentRun()
  if (!r || r.state !== 'running') return r
  stopRequests.add(r.id)
  const next = update(r.id, { state: 'paused' })
  log({ level: 'note', action: 'run', message: `${r.label} paused. The step in flight finishes, then it stops. The queue and the finished items stay.` })
  return next
}

export function resumeRun(): RunRow | null {
  const r = currentRun()
  if (!r || (r.state !== 'paused' && r.state !== 'stopped')) return r
  stopRequests.delete(r.id)
  if (driving === r.id) {
    // The paused step is still finishing; the loop picks the run up again when it ends.
    const next = update(r.id, { state: 'running', error: null })
    log({ level: 'note', action: 'run', message: `${r.label} resumed.` })
    return next
  }
  const next = update(r.id, { state: 'running', error: null })
  log({ level: 'note', action: 'run', message: `${r.label} resumed.` })
  void drive(r.id)
  return next
}

export function cancelRun(): RunRow | null {
  const r = currentRun()
  if (!r) return null
  stopRequests.add(r.id)
  const items = JSON.parse(r.items) as string[]
  const next = update(r.id, { state: 'cancelled', items: JSON.stringify(items.slice(0, r.position)), current: null, step: null })
  log({ level: 'note', action: 'run', message: `${r.label} cancelled. Finished items, captures and drafts stay.` })
  setRun(null)
  return next
}

/** On startup: a run that was going continues from the next unfinished item. A paused run stays paused. */
export function resumeAfterRestart(): void {
  const r = currentRun()
  if (!r) return
  publishRun()
  if (r.state === 'running') {
    log({ level: 'note', action: 'run', message: `${r.label} continues after a restart from item ${r.position + 1}.` })
    void drive(r.id)
  }
}

/** Resolves when no run step is in flight. */
export async function idle(timeoutMs = 60_000): Promise<void> {
  const started = Date.now()
  while (driving !== null && Date.now() - started < timeoutMs) await new Promise((res) => setTimeout(res, 50))
}

export async function stopAllRuns(): Promise<void> {
  const r = currentRun()
  if (r) cancelRun()
  const started = Date.now()
  while (driving !== null && Date.now() - started < 120_000) await new Promise((res) => setTimeout(res, 200))
}

function step(id: number, label: string): void {
  update(id, { step: label })
}

class HardStop extends Error {}

/* ------------------------------------------------------------------ */
/* One item                                                            */
/* ------------------------------------------------------------------ */

/** Captures one URL unless its change signal is unchanged and Refetch is off. */
async function captureIfNeeded(url: string, owner: { candidateId: string | null; name: string }, refetch: boolean, runId: number): Promise<'captured' | 'unchanged' | 'failed'> {
  const existing = getCapture(url)
  if (existing && !refetch && !existing.needsRecapture) {
    log({ level: 'note', action: 'run', candidate_id: owner.candidateId, message: `${owner.name} · ${SITE_LABEL[siteOf(url)]} already captured, skipped.` })
    return 'unchanged'
  }
  step(runId, `fetching the ${SITE_LABEL[siteOf(url)]} page`)
  const out = await runDeps.fetch(url, owner)
  return out.ok ? 'captured' : 'failed'
}

async function fullItem(r: RunRow, id: string): Promise<'done' | 'skipped' | 'failed'> {
  const row = findRow(id)
  if (!row || row.removed) return 'skipped'
  if (!DRAFTABLE.has(row.group)) {
    log({ level: 'note', action: 'run', candidate_id: id, message: `${row.name} · ${row.group}s have no catalogue table. Skipped.` })
    return 'skipped'
  }
  const refetch = r.refetch === 1
  const draft = getDraft(id)
  if (draft?.status === 'approved') {
    log({ level: 'note', action: 'run', candidate_id: id, message: `${row.name} · the revision is approved. The run leaves it.` })
    return 'skipped'
  }
  // Find pages when the row has no page of its own, unless it was found before and the library gives it pages.
  if (activeUrls(id).length === 0 && !(libraryUrls(row).length && one('SELECT 1 FROM finds WHERE candidate_id = ?', id))) {
    step(r.id, 'finding pages')
    const found = await findWithReport(id)
    if (found.hard) throw new HardStop(found.message)
    if (!found.ok || pageUrls(row).length === 0) return 'failed'
  }
  // Shared URLs are captured once in the run, then the later items reuse them.
  const sharedDone = new Set(JSON.parse(getRun(r.id).shared_done) as string[])
  for (const s of matchingLibrary(scopesOf(row, draft?.data ?? null))) {
    if (sharedDone.has(s.url)) continue
    await captureIfNeeded(s.url, { candidateId: null, name: `Library · ${s.label}` }, refetch, r.id)
    sharedDone.add(s.url)
    update(r.id, { shared_done: JSON.stringify([...sharedDone]) })
  }
  let anyCaptured = false
  let failures = 0
  for (const url of activeUrls(id)) {
    if (stopRequests.has(r.id)) break
    const result = await captureIfNeeded(url, { candidateId: id, name: row.name }, refetch, r.id)
    if (result === 'captured') anyCaptured = true
    if (result === 'failed') failures++
  }
  // One hop: a link on a captured page that names the entity, or a subpage of its article.
  if (anyCaptured) {
    try {
      step(r.id, `checking the links on the ${row.name} pages`)
      for (const url of await runDeps.links(id)) {
        if (stopRequests.has(r.id)) break
        const result = await captureIfNeeded(url, { candidateId: id, name: row.name }, refetch, r.id)
        if (result === 'failed') failures++
      }
    } catch (error) {
      if (error instanceof AgentMissing) throw new HardStop(error.message)
      log({ level: 'warning', action: 'find', candidate_id: id, message: `${row.name} · the links on its pages were not checked. ${(error as Error).message}`, detail: (error as Error).stack })
    }
  }
  const caps = capturesFor(pageUrls(row))
  if (!caps.size) return 'failed'
  const unchanged = draft && !anyCaptured && draftInputsHash(id) === safeInputsHash(id)
  if (unchanged) {
    log({ level: 'note', action: 'run', candidate_id: id, message: `${row.name} · the evidence is unchanged, so the draft stays. Skipped.` })
    return failures ? 'failed' : 'skipped'
  }
  step(r.id, `waiting on the agent: writing the ${row.name} draft`)
  const written = await writeWithReport(id, (label) => step(r.id, label.replace(/^Waiting on the agent: /, 'waiting on the agent: ')))
  if (written.hard) throw new HardStop(written.message)
  if (written.ok && draft?.status === 'exported') {
    const { autoMigrate } = await import('./migrate/auto.ts')
    step(r.id, `testing the ${row.name} update migration`)
    await autoMigrate([id])
  }
  return written.ok && !failures ? 'done' : 'failed'
}

async function findItem(r: RunRow, id: string): Promise<'done' | 'skipped' | 'failed'> {
  const row = findRow(id)
  if (!row || row.removed) return 'skipped'
  step(r.id, 'finding pages')
  const out = await findWithReport(id)
  if (out.hard) throw new HardStop(out.message)
  return out.ok ? 'done' : 'failed'
}

/**
 * Write drafts: fetch the pages the operator kept that are not fetched yet (all of them again
 * with Redo), then write. It finds no pages and adds none: that is the Find pages phase, and
 * the pages are vetted before drafting.
 */
async function draftItem(r: RunRow, id: string): Promise<'done' | 'skipped' | 'failed'> {
  const row = findRow(id)
  if (!row || row.removed) return 'skipped'
  if (!DRAFTABLE.has(row.group)) return 'skipped'
  const draft = getDraft(id)
  if (draft?.status === 'approved') return 'skipped'
  if (pageUrls(row).length === 0) return 'skipped'
  const refetch = r.refetch === 1
  const sharedDone = new Set(JSON.parse(getRun(r.id).shared_done) as string[])
  for (const s of matchingLibrary(scopesOf(row, draft?.data ?? null))) {
    if (sharedDone.has(s.url)) continue
    await captureIfNeeded(s.url, { candidateId: null, name: `Library · ${s.label}` }, refetch, r.id)
    sharedDone.add(s.url)
    update(r.id, { shared_done: JSON.stringify([...sharedDone]) })
  }
  let failures = 0
  for (const url of activeUrls(id)) {
    if (stopRequests.has(r.id)) break
    if ((await captureIfNeeded(url, { candidateId: id, name: row.name }, refetch, r.id)) === 'failed') failures++
  }
  if (!capturesFor(pageUrls(row)).size) return 'failed'
  step(r.id, `waiting on the agent: writing the ${row.name} draft`)
  const written = await writeWithReport(id, (label) => step(r.id, label.replace(/^Waiting on the agent: /, 'waiting on the agent: ')))
  if (written.hard) throw new HardStop(written.message)
  if (written.ok && draft?.status === 'exported') {
    const { autoMigrate } = await import('./migrate/auto.ts')
    step(r.id, `testing the ${row.name} update migration`)
    await autoMigrate([id])
  }
  return written.ok && !failures ? 'done' : 'failed'
}

/**
 * Approve drafts: a draft not yet approved, as the item page's Approve would. A draft whose prose
 * shows a red box (internal game names, a rarity the rarities contradict) is left for the operator
 * and marked Needs attention; so is one waiting to be written or being written now.
 */
function approveItem(id: string): 'done' | 'skipped' | 'failed' {
  const d = getDraft(id)
  const name = findRow(id)?.name ?? id
  if (d?.status !== 'draft') return 'skipped'
  if (draftInLine(id)) {
    log({ level: 'note', action: 'approve', candidate_id: id, message: `${name} · not approved: its draft is being written. Approve it once it is done.` })
    return 'skipped'
  }
  const leaked = internalNames(d.data)
  const claims = rarityClaims(d.data)
  const clashes = idProblems(id)
  if (leaked.length || claims.length || clashes.length) {
    const why = [leaked.length ? `the prose names internal game parts (${[...new Set(leaked.flatMap((h) => h.names))].join(', ')})` : '', claims.length ? `the prose gives a rarity its rarities do not match (${claims.map((c) => `"${c.phrase}"`).join(', ')})` : '', clashes.length ? `the id clashes: ${clashes.join(' ')}` : ''].filter(Boolean).join(', and ')
    const message = `${name} · left for you to approve: ${why}. Check the red box on the item page.`
    setAttention(id, 'approve', message, null)
    log({ level: 'warning', action: 'approve', candidate_id: id, message })
    invalidate('candidate')
    return 'failed'
  }
  const saved = approveDraft(id)
  clearAttention(id, 'approve')
  log({ level: 'success', action: 'approve', candidate_id: id, message: `${name} approved, revision ${saved.revision}. It is ready for the queue.` })
  invalidate('draft', 'candidate', 'queue')
  return 'done'
}

/** Add to queue: an approved draft not yet queued at this revision. */
function queueItem(id: string): 'done' | 'skipped' {
  if (getDraft(id)?.status !== 'approved' || queued(id)) return 'skipped'
  const out = addToQueue(id)
  log({ level: 'success', action: 'queue', candidate_id: id, message: `${out.name} revision ${out.revision} added to the migration queue.` })
  invalidate('queue', 'candidate')
  return 'done'
}

/* ------------------------------------------------------------------ */
/* Check for updates                                                   */
/* ------------------------------------------------------------------ */

/** Every saved URL once: each item's own pages, then each library page. */
export function checkTargets(): string[] {
  const own = all<{ url: string }>(`SELECT DISTINCT url FROM sources WHERE state = 'active' ORDER BY url`).map((r) => r.url)
  const shared = libraryPages().map((r) => r.url)
  return [...new Set([...own, ...shared])].filter((u) => getCapture(u))
}

export type CheckOutcome = 'unchanged' | 'recapture' | 'facts-changed' | 'facts-same' | 'failed'

/** Compares the change signal before downloading. An unchanged signal is not a crawl. */
export async function checkSignal(capture: Capture): Promise<{ changed: boolean; reason: string; fresh?: { text: string; html: string; headers: Record<string, string> } }> {
  const sig = capture.signal
  const site = siteOf(capture.url)
  if (site === 'wiki' && sig?.kind === 'wiki') {
    const title = wikiTitle(capture.url)
    const rev = title ? await wikiRevision(title) : null
    if (!rev || rev.missing) return { changed: true, reason: 'The wiki page is gone or moved.' }
    if (rev.revid === sig.revid) return { changed: false, reason: `revision ${rev.revid} unchanged` }
    return { changed: true, reason: `The wiki revision moved from ${sig.revid} to ${rev.revid} (${rev.timestamp}).` }
  }
  if (sig?.kind === 'http' && (sig.etag || sig.lastModified)) {
    const res = await fetch(capture.url, { method: 'HEAD', headers: { 'user-agent': 'Mozilla/5.0 ClaptrapediaWorkshop' } }).catch(() => null)
    if (res) {
      const etag = res.headers.get('etag')
      const lm = res.headers.get('last-modified')
      if (sig.etag && etag && etag === sig.etag) return { changed: false, reason: 'ETag unchanged' }
      if (!sig.etag && sig.lastModified && lm && lm === sig.lastModified) return { changed: false, reason: 'Last-Modified unchanged' }
    }
  }
  if (sig?.kind === 'http') {
    // No validator settles it: read the rendered facts and compare their hash, not the HTML.
    const page = await render(capture.url)
    if (page.check) return { changed: true, reason: page.check }
    const text = htmlToText(page.html)
    const hash = factsHash(extractFacts(text))
    if (hash === sig.factsHash) return { changed: false, reason: 'fact hash unchanged' }
    return { changed: true, reason: 'The facts on the page changed.', fresh: { text, html: page.html, headers: page.headers } }
  }
  return { changed: true, reason: 'There is no change signal stored for this page.' }
}

function ownersOf(url: string): { candidateId: string; name: string }[] {
  return all<{ candidate_id: string }>(`SELECT candidate_id FROM sources WHERE url = ? AND state = 'active'`, url).map((r) => ({ candidateId: r.candidate_id, name: findRow(r.candidate_id)?.name ?? r.candidate_id }))
}

async function checkUrl(r: RunRow, url: string): Promise<'done' | 'skipped' | 'failed'> {
  const capture = getCapture(url)
  if (!capture) return 'skipped'
  const owners = ownersOf(url)
  const who = owners[0]?.name ?? 'Shared page'
  update(r.id, { current: owners[0]?.candidateId ?? null })
  step(r.id, `checking the ${SITE_LABEL[siteOf(url)]} page`)
  try {
    const refetch = r.refetch === 1
    const signal = refetch ? { changed: true, reason: 'Refetch is on.' } : await runDeps.signal(capture)
    if (!signal.changed) {
      markChecked(url)
      log({ level: 'note', action: 'check', candidate_id: owners[0]?.candidateId ?? null, message: `${who} · ${SITE_LABEL[siteOf(url)]} unchanged (${signal.reason}), skipped.` })
      return 'skipped'
    }
    if (!refetch) {
      markRecapture(url, signal.reason)
      log({ level: 'warning', action: 'check', candidate_id: owners[0]?.candidateId ?? null, message: `${who} · ${SITE_LABEL[siteOf(url)]} needs a new capture. ${signal.reason} Fetch or the extension supplies it.` })
      invalidate('sources', 'candidate')
      return 'done'
    }
    // Refetch: capture again. The fact check still decides whether prose or a migration changes.
    step(r.id, `fetching the ${SITE_LABEL[siteOf(url)]} page again`)
    const out = await runDeps.fetch(url, { candidateId: owners[0]?.candidateId ?? null, name: who })
    if (!out.ok) return 'failed'
    if (out.factsChanged) await afterFactsChanged(url)
    return 'done'
  } catch (error) {
    log({ level: 'error', action: 'check', candidate_id: owners[0]?.candidateId ?? null, message: `${who} · the check failed for ${url}. ${(error as Error).message}`, detail: (error as Error).stack })
    return 'failed'
  }
}

/**
 * A new capture whose facts differ: the agent rewrites the affected fields of each exported
 * item that reads this page, and the tested _DATA_ file is written with no further approval.
 */
export async function afterFactsChanged(url: string): Promise<void> {
  const owners = ownersOf(url).filter((o) => getDraft(o.candidateId)?.status === 'exported')
  if (!owners.length) {
    log({ level: 'note', action: 'check', message: `The facts on ${url} changed. No exported item reads it, so no migration is written; the next draft reads the new capture.` })
    return
  }
  for (const o of owners) {
    const written = await writeWithReport(o.candidateId)
    if (!written.ok) continue
  }
  const { autoMigrate } = await import('./migrate/auto.ts')
  await autoMigrate(owners.map((o) => o.candidateId))
}

/* ------------------------------------------------------------------ */
/* The loop                                                            */
/* ------------------------------------------------------------------ */

async function drive(id: number): Promise<void> {
  if (driving !== null) return
  driving = id
  try {
    for (;;) {
      const r = getRun(id)
      if (r.state !== 'running' || stopRequests.has(id)) break
      const items = JSON.parse(r.items) as string[]
      if (r.position >= items.length) {
        update(id, { state: 'done', current: null, step: null })
        log({ level: 'success', action: 'run', message: `${r.label} finished: ${r.done} done, ${r.skipped} skipped${SKIP_REASON[r.job] ? ` (${SKIP_REASON[r.job]})` : ''}, ${r.failed} need attention.` })
        setRun(null)
        break
      }
      const target = items[r.position]!
      if (r.job !== 'check') update(id, { current: target, step: 'starting' })
      let outcome: 'done' | 'skipped' | 'failed'
      try {
        outcome =
          r.job === 'find' ? await findItem(r, target)
          : r.job === 'draft' ? await draftItem(r, target)
          : r.job === 'approve' ? approveItem(target)
          : r.job === 'queue' ? queueItem(target)
          : r.job === 'check' ? await checkUrl(r, target)
          : await fullItem(r, target)
      } catch (error) {
        const hard = error instanceof HardStop || error instanceof AgentMissing || error instanceof CatalogueDown || /ENOSPC|EACCES|EROFS|disk/i.test((error as Error).message)
        if (hard) {
          const message = `${r.label} stopped at ${findRow(target)?.name ?? target}. ${(error as Error).message}`
          update(id, { state: 'stopped', error: (error as Error).stack ?? String(error), step: 'stopped' })
          log({ level: 'error', action: 'run', candidate_id: r.job === 'check' ? null : target, message, detail: (error as Error).stack })
          break
        }
        log({ level: 'error', action: 'run', candidate_id: r.job === 'check' ? null : target, message: `${findRow(target)?.name ?? target} · ${(error as Error).message}`, detail: (error as Error).stack })
        outcome = 'failed'
      }
      const after = getRun(id)
      update(id, {
        position: after.position + 1,
        done: after.done + (outcome === 'done' ? 1 : 0),
        skipped: after.skipped + (outcome === 'skipped' ? 1 : 0),
        failed: after.failed + (outcome === 'failed' ? 1 : 0),
        step: null,
      })
      invalidate('list', 'groups')
      if (after.state !== 'running') break
    }
  } finally {
    driving = null
    publishRun()
  }
  // Resumed while the last step was still in flight: carry on.
  const after = getRun(id)
  if (after.state === 'running' && !stopRequests.has(id)) void drive(id)
  stopRequests.delete(id)
}

export function runsHistory(limit = 20) {
  return all<RunRow>('SELECT * FROM runs ORDER BY id DESC LIMIT ?', limit).map((r) => ({ ...info(r), state: r.state, error: r.error, total: (JSON.parse(r.items) as string[]).length }))
}
