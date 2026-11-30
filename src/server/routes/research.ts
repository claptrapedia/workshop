import { HttpError, type Router } from '../http.ts'
import { findRow } from '../library.ts'
import { vocab, CatalogueDown } from '../catalogue/db.ts'
import { AgentFailed, AgentMissing, attemptsText } from '../agents/run.ts'
import { AGENTS } from '../agents/choice.ts'
import { addShared, addSource, rejectSource, removeShared, restoreSource, scopesOf, shareSource, sharedView, sourcesView, type Scope, type ScopeKind } from '../research/sources.ts'
import { findPages } from '../research/find.ts'
import { NoEvidence, writeDraft } from '../research/write.ts'
import { DraftLocked, approveDraft, editDraft, getDraft, unapproveDraft } from '../research/drafts.ts'
import { clearAttention, fetchWithReport, setAttention } from './sources.ts'
import { deleteSourceImage, pickWithReport, sourceImages } from '../research/source-images.ts'
import { invalidate, log, task } from '../work.ts'
import { GAME_ID, ITEM_TYPES } from '../../shared/vocab.ts'
import type { Draft } from '../../shared/draft.ts'

function row(id: string) {
  const r = findRow(id)
  if (!r) throw new HttpError(404, `There is no candidate ${id}.`)
  return r
}

function scopeFrom(body: { scope?: { kind?: string; value?: string } }): Scope {
  const kind = body.scope?.kind as ScopeKind | undefined
  const value = body.scope?.value
  if (!kind || !value || !['game', 'item_type', 'subtype', 'character', 'element', 'manufacturer'].includes(kind)) throw new HttpError(400, 'Choose a scope: the game, an item type, a subtype, a character, an element or a manufacturer.', undefined, false)
  return { kind, value }
}

/** Find pages for one candidate, with the log line and Needs attention when nothing was found. */
export async function findWithReport(id: string): Promise<{ ok: boolean; stored: number; message: string; hard?: Error }> {
  const r = row(id)
  try {
    const out = await findPages(id)
    const message = `${r.name} · finding pages · ${out.stored.length} URL${out.stored.length === 1 ? '' : 's'} stored${out.rejected.length ? `, ${out.rejected.length} rejected earlier and left out` : ''}${out.shared.length ? `, ${out.shared.length} already shared` : ''} (${AGENTS[out.agent as 'claude'].label}, ${out.model}).`
    if (!out.stored.length && !out.shared.length) {
      const why = `No page was found for ${r.name}.${out.noneReason ? ` The agent said: ${out.noneReason}` : ''}`
      setAttention(id, 'find', why, out.dropped.map((d) => `${d.url}: ${d.why}`).join('\n') || null)
      log({ level: 'warning', action: 'find', candidate_id: id, message: why })
    } else {
      clearAttention(id, 'find')
      log({ level: 'success', action: 'find', candidate_id: id, message })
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

/** Write a draft with the log line and Needs attention on failure. Shared by the item screen and runs. */
export async function writeWithReport(id: string, onStep?: (label: string) => void): Promise<{ ok: boolean; message: string; hard?: Error }> {
  const r = row(id)
  try {
    const out = await writeDraft(id, onStep)
    const prose = out.prose ? ` Prose by ${out.prose.model}.` : ''
    const message = `${r.name} · draft written by ${AGENTS[out.facts.agent].label} (${out.facts.model}).${prose}`
    clearAttention(id, 'draft')
    log({ level: 'success', action: 'draft', candidate_id: id, message })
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
    return { ...sourcesView(r.id, scopes), scopes, images: sourceImages(r.id) }
  })

  // Look again: choose source images from every fetched page of this row, without fetching.
  router.post('/api/candidates/:id/images/pick', (ctx) => {
    const r = row(ctx.params.id!)
    const urls = sourcesView(r.id, []).own.filter((s) => s.capture).map((s) => s.url)
    return task(`Choosing the ${r.name} source images`, async () => {
      for (const url of urls) await pickWithReport(r.id, url, r.name)
      invalidate('sources', 'candidate')
      return { pages: urls.length }
    })
  })

  router.post('/api/source-images/:id/delete', (ctx) => {
    const out = deleteSourceImage(Number(ctx.params.id))
    log({ level: 'note', action: 'images', candidate_id: out.candidateId, message: `Source image ${out.file ?? '(not downloaded)'} deleted. A later fetch will not bring it back.` })
    invalidate('sources', 'candidate')
    return { ok: true }
  })

  router.post('/api/candidates/:id/sources', async (ctx) => {
    const r = row(ctx.params.id!)
    const { url } = (await ctx.body()) as { url?: string }
    const result = addSource(r.id, String(url ?? ''), 'operator', scopesOf(r, getDraft(r.id)?.data ?? null))
    log({ level: result === 'added' ? 'success' : 'note', action: 'source', candidate_id: r.id, message: result === 'added' ? `${r.name} · ${url} stored.` : result === 'shared' ? `${url} is already shared for a scope ${r.name} matches. It stays shared.` : `${r.name} already has ${url}.` })
    invalidate('sources', 'candidate')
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

  router.post('/api/candidates/:id/sources/share', async (ctx) => {
    const r = row(ctx.params.id!)
    const body = (await ctx.body()) as { url?: string; scope?: { kind?: string; value?: string } }
    const scope = scopeFrom(body)
    shareSource(r.id, String(body.url), scope)
    log({ level: 'success', action: 'share', candidate_id: r.id, message: `${body.url} shared with ${scope.kind.replace('_', ' ')} · ${scope.value}. It is off ${r.name}'s own pages; the capture stays.` })
    invalidate('sources', 'candidate', 'shared')
    return { ok: true }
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
    const urls = sourcesView(r.id, []).own.map((s) => s.url)
    return task(`Fetching ${urls.length} page${urls.length === 1 ? '' : 's'} for ${r.name}`, async (bar) => {
      let i = 0
      const results = []
      for (const url of urls) {
        bar.label(`Fetching the ${r.name} ${url.includes('fandom') ? 'wiki' : url.includes('lootlemon') ? 'LootLemon' : ''} page`)
        bar.progress(i++ / urls.length)
        results.push(await fetchWithReport(url, { candidateId: r.id, name: r.name }))
      }
      return results
    })
  })

  router.get('/api/candidates/:id/draft', (ctx) => {
    const r = row(ctx.params.id!)
    return getDraft(r.id)
  })

  router.post('/api/candidates/:id/draft/write', (ctx) => {
    const r = row(ctx.params.id!)
    return task(`Writing the ${r.name} draft`, async (bar) => {
      const out = await writeWithReport(r.id, (label) => bar.label(label))
      if (out.hard) throw new HttpError(409, out.message)
      return out
    })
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

  router.get('/api/shared', () => sharedView())

  router.post('/api/shared', async (ctx) => {
    const body = (await ctx.body()) as { url?: string; scope?: { kind?: string; value?: string } }
    const scope = scopeFrom(body)
    addShared(String(body.url ?? ''), scope)
    log({ level: 'success', action: 'share', message: `${body.url} shared with ${scope.kind.replace('_', ' ')} · ${scope.value}.` })
    invalidate('shared', 'sources')
    return { ok: true }
  })

  router.post('/api/shared/:id/remove', (ctx) => {
    const removed = removeShared(Number(ctx.params.id))
    log({ level: 'success', action: 'share', message: `${removed?.url ?? 'The shared page'} removed. It no longer applies to any item.` })
    invalidate('shared', 'sources')
    return { ok: true }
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
    let characters: { id: string; name: string }[] = []
    try {
      const v = await vocab()
      elements = v.elements
      manufacturers = v.manufacturers
      characters = v.characters
    } catch {
      /* the catalogue is down; offer the scopes that need no lookup */
    }
    return {
      game: [{ id: GAME_ID, name: 'Borderlands 1' }],
      item_type: ITEM_TYPES.map((t) => ({ id: t.id, name: t.label })),
      subtype: ITEM_TYPES.flatMap((t) => t.subtypes.map((s) => ({ id: `${t.id}/${s.id}`, name: `${t.label} · ${s.label}` }))),
      character: characters,
      element: elements,
      manufacturer: manufacturers,
    }
  })
}
