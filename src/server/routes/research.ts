import { HttpError, type Router } from '../http.ts'
import { findRow, groupTree, workingRows } from '../library.ts'
import { vocab, CatalogueDown } from '../catalogue/db.ts'
import { AgentFailed, AgentMissing, attemptsText } from '../agents/run.ts'
import { AGENTS } from '../agents/choice.ts'
import { SCOPE_KINDS, addSource, addToLibrary, libraryView, linkPage, moveToLibrary, rejectSource, restoreSource, scopeLabel, scopesOf, sourcesView, takeOut, unlink, type LibraryOutcome, type Scope, type ScopeKind } from '../research/sources.ts'
import { findPages } from '../research/find.ts'
import { NoEvidence, writeDraft } from '../research/write.ts'
import { DraftLocked, approveDraft, editDraft, getDraft, unapproveDraft } from '../research/drafts.ts'
import { clearAttention, fetchWithReport, setAttention } from './sources.ts'
import { invalidate, log, setDraftsQueued, task } from '../work.ts'
import { GAME_ID } from '../../shared/vocab.ts'
import type { Draft } from '../../shared/draft.ts'
import { internalNames } from '../../shared/prose-check.ts'

function row(id: string) {
  const r = findRow(id)
  if (!r) throw new HttpError(404, `There is no candidate ${id}.`)
  return r
}

function scopeFrom(body: { scope?: { kind?: string; value?: string } }): Scope {
  const kind = body.scope?.kind as ScopeKind | undefined
  const value = body.scope?.value
  if (!kind || !value || !SCOPE_KINDS.includes(kind)) throw new HttpError(400, 'Choose who uses it: Everything, a group of the Library, an element, a manufacturer or an item.', undefined, false)
  return { kind, value }
}

/** Runs a library step; a refusal (already used there, gone) is a 409 with its reason. */
function libraryStep<T>(fn: () => T): T {
  try {
    return fn()
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(409, (error as Error).message, undefined, false)
  }
}

const names = (list: { name: string }[]) => (list.length > 6 ? `${list.slice(0, 6).map((r) => r.name).join(', ')} and ${list.length - 6} more` : list.map((r) => r.name).join(', '))
const rowsWord = (n: number) => `${n} row${n === 1 ? '' : 's'}`

/** Logs a library step and refreshes everything that shows library pages. */
function libraryDone<T extends object>(out: T, message: string, candidateId: string | null = null, detail: string | null = null): T & { message: string } {
  log({ level: 'success', action: 'library', candidate_id: candidateId, message, detail })
  invalidate('sources', 'candidate', 'library', 'groups')
  return { ...out, message }
}

function convertedText(o: LibraryOutcome, except?: string): string {
  const others = o.converted.filter((r) => r.id !== except)
  return others.length ? ` ${rowsWord(others.length)} that had it as their own page link to it now (${names(others)}).` : ''
}

/** The pages Find pages left out, as lines the Needs attention panel lists: "  <url> · <why>" under a heading. */
function droppedText(dropped: { url: string; why: string; before?: boolean }[]): string | null {
  const before = dropped.filter((d) => d.before)
  const after = dropped.filter((d) => !d.before)
  const parts: string[] = []
  if (before.length) parts.push(`Left out before the agent saw them:\n${before.map((d) => `  ${d.url} · ${d.why}`).join('\n')}`)
  if (after.length) parts.push(`Returned by the agent, refused by the check:\n${after.map((d) => `  ${d.url} · ${d.why}`).join('\n')}`)
  return parts.join('\n\n') || null
}

/** Find pages for one candidate, with the log line and Needs attention when nothing was found. */
export async function findWithReport(id: string): Promise<{ ok: boolean; stored: number; message: string; hard?: Error }> {
  const r = row(id)
  try {
    const out = await findPages(id)
    const left = droppedText(out.dropped)
    const otherGames = out.dropped.filter((d) => /not Borderlands 1|Borderlands 1 page for it/.test(d.why)).length
    const message = `${r.name} · finding pages · ${out.stored.length} URL${out.stored.length === 1 ? '' : 's'} stored${out.rejected.length ? `, ${out.rejected.length} rejected earlier and left out` : ''}${out.shared.length ? `, ${out.shared.length} already in the page library` : ''}${out.dropped.length ? `, ${out.dropped.length} left out (${otherGames ? `${otherGames} for another game` : 'see the detail'})` : ''} (${AGENTS[out.agent as 'claude'].label}, ${out.model}).`
    if (!out.stored.length && !out.shared.length) {
      const why = `No page was found for ${r.name}.${otherGames ? ` ${otherGames} page${otherGames === 1 ? ' was' : 's were'} found for another game and left out, so it may only exist outside Borderlands 1.` : ''}${out.noneReason ? ` The agent said: ${out.noneReason}` : ''}`
      setAttention(id, 'find', why, left)
      log({ level: 'warning', action: 'find', candidate_id: id, message: why, detail: left })
    } else {
      clearAttention(id, 'find')
      log({ level: 'success', action: 'find', candidate_id: id, message, detail: left })
    }
    invalidate('sources', 'candidate', 'list', 'groups')
    return { ok: true, stored: out.stored.length, message }
  } catch (error) {
    if (error instanceof AgentMissing) return { ok: false, stored: 0, message: error.message, hard: error }
    const detail = error instanceof AgentFailed ? attemptsText(error.attempts) : (error as Error).stack ?? String(error)
    const message = `${r.name} · finding pages failed. ${(error as Error).message}`
    setAttention(id, 'find', message, detail)
    log({ level: 'error', action: 'find', candidate_id: id, message, detail })
    invalidate('candidate', 'list', 'groups')
    return { ok: false, stored: 0, message }
  }
}

/*
 * One draft is written at a time. Write draft clicks, runs and rewrites after a page changes wait
 * in the same line, in the order they came, so a second click never cuts into the first. The bar
 * names the drafts waiting.
 */
let draftTail: Promise<unknown> = Promise.resolve()
let draftWriting: string | null = null
const draftsWaiting: { id: string; name: string }[] = []
/** Whether a row's draft is waiting in the draft line or being written now. */
export function draftInLine(id: string): boolean {
  return draftWriting === id || draftsWaiting.some((d) => d.id === id)
}

/** Rows with a click waiting or being written, so a second click on the same row is not added twice. */
const draftClicked = new Set<string>()

export function inDraftLine<T>(who: { id: string; name: string }, fn: () => Promise<T>): Promise<T> {
  const entry = { ...who }
  draftsWaiting.push(entry)
  setDraftsQueued(draftsWaiting.map((d) => d.name))
  const turn = draftTail.then(async () => {
    draftsWaiting.splice(draftsWaiting.indexOf(entry), 1)
    setDraftsQueued(draftsWaiting.map((d) => d.name))
    draftWriting = who.id
    try {
      return await fn()
    } finally {
      draftWriting = null
    }
  })
  draftTail = turn.catch(() => {})
  return turn
}

/** Write a draft with the log line and Needs attention on failure, in its turn. Shared by the item screen and runs. */
export function writeWithReport(id: string, onStep?: (label: string) => void): Promise<{ ok: boolean; message: string; hard?: Error }> {
  const r = row(id)
  return inDraftLine({ id: r.id, name: r.name }, () => writeNow(id, onStep))
}

async function writeNow(id: string, onStep?: (label: string) => void): Promise<{ ok: boolean; message: string; hard?: Error }> {
  const r = row(id)
  try {
    const out = await writeDraft(id, onStep)
    const prose = out.prose ? ` Prose by ${out.prose.model}.` : ''
    const message = `${r.name} · draft written by ${AGENTS[out.facts.agent].label} (${out.facts.model}).${prose}`
    clearAttention(id, 'draft')
    log({ level: 'success', action: 'draft', candidate_id: id, message })
    const leaked = internalNames(out.draft)
    if (leaked.length) log({ level: 'warning', action: 'draft', candidate_id: id, message: `${r.name} · the prose names internal game parts (${[...new Set(leaked.flatMap((h) => h.names))].join(', ')}). Reword them on the item page before approving.` })
    invalidate('draft', 'candidate', 'list', 'groups', 'sources')
    return { ok: true, message }
  } catch (error) {
    if (error instanceof AgentMissing || error instanceof CatalogueDown) return { ok: false, message: error.message, hard: error }
    if (error instanceof DraftLocked) {
      log({ level: 'note', action: 'draft', candidate_id: id, message: error.message })
      return { ok: false, message: error.message }
    }
    const detail = error instanceof AgentFailed ? attemptsText(error.attempts) : error instanceof NoEvidence ? null : ((error as Error).stack ?? String(error))
    const message = error instanceof AgentFailed ? `${r.name} · both agents failed while writing the draft.` : `${r.name} · the draft was not written. ${(error as Error).message}`
    setAttention(id, 'draft', message, detail)
    log({ level: error instanceof NoEvidence ? 'warning' : 'error', action: 'draft', candidate_id: id, message, detail })
    invalidate('candidate', 'list', 'groups')
    return { ok: false, message }
  }
}

export function researchRoutes(router: Router): void {
  router.get('/api/candidates/:id/sources', (ctx) => {
    const r = row(ctx.params.id!)
    const scopes = scopesOf(r, getDraft(r.id)?.data ?? null)
    return { ...sourcesView(r.id, scopes), scopes }
  })

  router.post('/api/candidates/:id/sources', async (ctx) => {
    const r = row(ctx.params.id!)
    const { url } = (await ctx.body()) as { url?: string }
    const result = addSource(r.id, String(url ?? ''), 'operator', scopesOf(r, getDraft(r.id)?.data ?? null))
    if (result !== 'moved') log({ level: result === 'added' || result === 'library' ? 'success' : 'note', action: 'source', candidate_id: r.id, message: result === 'added' ? `${r.name} · ${url} stored.` : result === 'library' ? `${url} is in the page library. ${r.name} uses it from there.` : `${r.name} already has ${url}.` })
    invalidate('sources', 'candidate', 'library')
    return { result }
  })

  router.post('/api/candidates/:id/sources/reject', async (ctx) => {
    const r = row(ctx.params.id!)
    const { url } = (await ctx.body()) as { url?: string }
    rejectSource(r.id, String(url))
    log({ level: 'success', action: 'source', candidate_id: r.id, message: `${r.name} · ${url} rejected. A later run will not add it again.` })
    invalidate('sources', 'candidate')
    return { ok: true }
  })

  router.post('/api/candidates/:id/sources/restore', async (ctx) => {
    const r = row(ctx.params.id!)
    const { url } = (await ctx.body()) as { url?: string }
    restoreSource(r.id, String(url))
    log({ level: 'success', action: 'source', candidate_id: r.id, message: `${r.name} · ${url} restored.` })
    invalidate('sources', 'candidate')
    return { ok: true }
  })

  // Move to library: the page leaves the row's own pages, goes in the library, and the row links to it.
  router.post('/api/candidates/:id/sources/library', async (ctx) => {
    const r = row(ctx.params.id!)
    const { url } = (await ctx.body()) as { url?: string }
    const o = libraryStep(() => moveToLibrary(r.id, String(url ?? '')))
    return libraryDone(o, `${o.url} moved to the page library. ${r.name} uses it from there.${convertedText(o, r.id)}`, r.id, o.converted.length > 1 ? o.converted.map((c) => `${c.name} · ${c.id}`).join('\n') : null)
  })

  // Add from library: this row uses a library page.
  router.post('/api/candidates/:id/library', async (ctx) => {
    const r = row(ctx.params.id!)
    const { pageId } = (await ctx.body()) as { pageId?: number }
    const o = libraryStep(() => linkPage(Number(pageId), { kind: 'item', value: r.id }))
    return libraryDone(o, `${r.name} uses ${o.url} from the page library.`, r.id)
  })

  router.post('/api/candidates/:id/find', (ctx) => {
    const r = row(ctx.params.id!)
    return task(`Finding pages for ${r.name}`, async (bar) => {
      bar.label(`Finding pages for ${r.name}: waiting on the agent`)
      const out = await findWithReport(r.id)
      if (out.hard) throw new HttpError(409, out.message)
      return out
    })
  })

  router.post('/api/candidates/:id/fetch-all', (ctx) => {
    const r = row(ctx.params.id!)
    // Its own pages, then the library pages it gets.
    const view = sourcesView(r.id, scopesOf(r, getDraft(r.id)?.data ?? null))
    const urls = [...view.own.map((s) => s.url), ...view.library.map((s) => s.url)]
    return task(`Fetching ${urls.length} page${urls.length === 1 ? '' : 's'} for ${r.name}`, async (bar) => {
      let i = 0
      const results = []
      for (const url of urls) {
        bar.label(`Fetching the ${r.name} ${url.includes('fandom') ? 'wiki' : url.includes('lootlemon') ? 'LootLemon' : ''} page`)
        bar.progress(i++ / urls.length)
        const fromLibrary = !view.own.some((s) => s.url === url)
        results.push(await fetchWithReport(url, fromLibrary ? { candidateId: null, name: `Library · ${r.name}` } : { candidateId: r.id, name: r.name }))
      }
      return results
    })
  })

  router.get('/api/candidates/:id/draft', (ctx) => {
    const r = row(ctx.params.id!)
    return getDraft(r.id)
  })

  // The click returns at once. The draft waits its turn in the draft line, then reports to the bar and the log.
  router.post('/api/candidates/:id/draft/write', (ctx) => {
    const r = row(ctx.params.id!)
    if (draftClicked.has(r.id)) return { queued: true, already: true }
    draftClicked.add(r.id)
    const ahead = draftsWaiting.length + (draftWriting ? 1 : 0)
    if (ahead) log({ level: 'note', action: 'draft', candidate_id: r.id, message: `${r.name} · queued to be written, ${ahead === 1 ? 'after the draft being written now' : `with ${ahead} ahead of it`}.` })
    void inDraftLine({ id: r.id, name: r.name }, () => task(`Writing the ${r.name} draft`, (bar) => writeNow(r.id, (label) => bar.label(label))))
      .then((out) => {
        if (out.hard) log({ level: 'error', action: 'draft', candidate_id: r.id, message: out.message })
      })
      .catch((error: Error) => log({ level: 'error', action: 'draft', candidate_id: r.id, message: `${r.name} · the draft was not written. ${error.message}`, detail: error.stack }))
      .finally(() => draftClicked.delete(r.id))
    return { queued: true, ahead }
  })

  router.post('/api/candidates/:id/draft', async (ctx) => {
    const r = row(ctx.params.id!)
    const { data } = (await ctx.body()) as { data?: Draft }
    if (!data || typeof data !== 'object') throw new HttpError(400, 'No draft was sent.')
    const saved = editDraft(r.id, data)
    log({ level: 'success', action: 'edit', candidate_id: r.id, message: `${r.name} draft saved${saved.status === 'approved' ? '. The approved revision is unchanged until you approve again' : ''}.` })
    invalidate('draft', 'candidate', 'list')
    return saved
  })

  router.post('/api/candidates/:id/draft/approve', (ctx) => {
    const r = row(ctx.params.id!)
    const saved = approveDraft(r.id)
    clearAttention(r.id, 'approve')
    log({ level: 'success', action: 'approve', candidate_id: r.id, message: `${r.name} approved, revision ${saved.revision}. It is ready for the queue.` })
    invalidate('draft', 'candidate', 'list', 'groups', 'queue')
    return saved
  })

  router.post('/api/candidates/:id/draft/unapprove', (ctx) => {
    const r = row(ctx.params.id!)
    const saved = unapproveDraft(r.id)
    log({ level: 'note', action: 'unapprove', candidate_id: r.id, message: `${r.name} unapproved. The draft is back to the text from the approval click, and Write draft is allowed again.` })
    invalidate('draft', 'candidate', 'list', 'groups', 'queue')
    return saved
  })

  router.get('/api/library', () => libraryView(workingRows()))

  router.post('/api/library', async (ctx) => {
    const { url } = (await ctx.body()) as { url?: string }
    const o = libraryStep(() => addToLibrary(String(url ?? '')))
    return libraryDone(o, `${o.url} added to the page library.${convertedText(o)}`)
  })

  // Use a library page for a place (Everything, a group, an element, a brand) or an item.
  router.post('/api/library/:id/link', async (ctx) => {
    const scope = scopeFrom((await ctx.body()) as { scope?: { kind?: string; value?: string } })
    const o = libraryStep(() => linkPage(Number(ctx.params.id), scope))
    return libraryDone(o, `${o.label} uses ${o.url} from the page library${scope.kind === 'item' ? '' : ': every row under it gets it'}.`, scope.kind === 'item' ? scope.value : null)
  })

  router.post('/api/library/links/:id/unlink', (ctx) => {
    const o = libraryStep(() => unlink(Number(ctx.params.id)))
    return libraryDone(o, `${o.label} no longer uses ${o.url}. It stays in the page library.`)
  })

  // Take out of the library: linked items get it back as their own page; places stop using it.
  router.post('/api/library/:id/take-out', async (ctx) => {
    const body = ((await ctx.body().catch(() => ({}))) ?? {}) as { candidateId?: string }
    const o = libraryStep(() => takeOut(Number(ctx.params.id), body.candidateId || undefined))
    const back = o.restored.length ? ` ${rowsWord(o.restored.length)} got it back as their own page (${names(o.restored)}).` : ''
    const gone = o.dropped.length ? ` ${o.dropped.join(', ')} no longer use${o.dropped.length === 1 ? 's' : ''} it.` : ''
    return libraryDone(o, `${o.url} taken out of the page library.${back}${gone}`)
  })

  router.get('/api/base', async () => {
    const { loadBaseRows, BASE_TABLES } = await import('../research/base.ts')
    const rows = await loadBaseRows()
    return {
      tables: BASE_TABLES.map((t) => ({ table: t.table, label: t.label })),
      rows: rows.map((b) => ({ ...b, status: findRow(b.key)?.status ?? 'not_started' })),
    }
  })

  router.get('/api/scopes', async () => {
    let elements: { id: string; name: string }[] = []
    let manufacturers: { id: string; name: string }[] = []
    try {
      const v = await vocab()
      elements = v.elements
      manufacturers = v.manufacturers
    } catch {
      /* the catalogue is down; offer the scopes that need no lookup */
    }
    // The Library tree, as it is: every group and subgroup that has rows.
    const tree = groupTree().filter((n) => n.key !== 'other')
    const group = tree.flatMap((n) => [{ id: n.key, name: scopeLabel({ kind: 'group', value: n.key }), depth: 0, total: n.total }, ...n.children.map((c) => ({ id: c.key, name: scopeLabel({ kind: 'group', value: c.key }), depth: 1, total: c.total }))])
    return {
      game: [{ id: GAME_ID, name: 'Everything', depth: 0, total: tree.reduce((a, n) => a + n.total, 0) }],
      group,
      element: elements,
      manufacturer: manufacturers,
    }
  })
}
