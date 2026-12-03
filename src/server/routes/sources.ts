import fs from 'node:fs'
import path from 'node:path'
import { HttpError, sendFile, type Router } from '../http.ts'
import { now, run } from '../store/db.ts'
import { CaptureCheck, SITE_LABEL, captureSummary as summary, fetchCapture, getCapture, getProofs, issueTicket, normaliseUrl, runLootlemonProof, runWikiProof, saveExtensionCapture, siteOf, captureCard, cardDir } from '../sources/captures.ts'
import { invalidate, log, setQueued, task } from '../work.ts'

export function setAttention(candidateId: string, step: string, message: string, detail: string | null): void {
  run(
    `INSERT INTO attention (candidate_id, step, message, detail, at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(candidate_id) DO UPDATE SET step = excluded.step, message = excluded.message, detail = excluded.detail, at = excluded.at`,
    candidateId,
    step,
    message,
    detail,
    now(),
  )
}

export function clearAttention(candidateId: string, step?: string): void {
  if (step) run('DELETE FROM attention WHERE candidate_id = ? AND step = ?', candidateId, step)
  else run('DELETE FROM attention WHERE candidate_id = ?', candidateId)
}

/*
 * One page is fetched at a time. Fetch clicks, Fetch all and runs all wait in the same line, so
 * the sites see one request at a time and only one browser tab renders. The bar shows how many
 * are waiting.
 */
let lineTail: Promise<unknown> = Promise.resolve()
let waiting = 0
const waitingUrls = new Set<string>()

export function inFetchLine<T>(fn: () => Promise<T>): Promise<T> {
  setQueued(++waiting)
  const turn = lineTail.then(() => {
    setQueued(--waiting)
    return fn()
  })
  lineTail = turn.catch(() => {})
  return turn
}

/** Fetch with the bar label, the log line and Needs attention on failure. Shared by the item screen and runs. */
export function fetchWithReport(url: string, owner: { candidateId?: string | null; name: string }): Promise<{ ok: boolean; factsChanged: boolean; message: string }> {
  return inFetchLine(() => fetchNow(url, owner))
}

async function fetchNow(url: string, owner: { candidateId?: string | null; name: string }): Promise<{ ok: boolean; factsChanged: boolean; message: string }> {
  const site = siteOf(url)
  try {
    const result = await fetchCapture(url)
    const message = `${owner.name} · ${SITE_LABEL[site]} captured (${result.capture.text.length.toLocaleString('en-GB')} characters)${result.factsChanged ? ', facts changed' : result.previous ? ', facts unchanged' : ''}.`
    log({ level: 'success', action: 'fetch', candidate_id: owner.candidateId ?? null, message })
    if (owner.candidateId) clearAttention(owner.candidateId, 'capture')
    invalidate('sources', 'candidate', 'proofs', 'list', 'groups')
    return { ok: true, factsChanged: result.factsChanged, message }
  } catch (error) {
    const check = error instanceof CaptureCheck
    const message = `${owner.name} · capture failed · ${SITE_LABEL[site]}. ${(error as Error).message}${check ? ' Open is the way through.' : ''}`
    const detail = `URL: ${url}\nStep: capture\n\n${check ? `What the browser got:\n${(error as CaptureCheck).response}` : ((error as Error).stack ?? String(error))}`
    log({ level: check ? 'warning' : 'error', action: 'fetch', candidate_id: owner.candidateId ?? null, message, detail })
    if (owner.candidateId) setAttention(owner.candidateId, 'capture', message, detail)
    invalidate('sources', 'candidate', 'list', 'groups')
    return { ok: false, factsChanged: false, message }
  }
}

export function sourceRoutes(router: Router): void {
  router.get('/api/cards/:file', (ctx) => {
    if (!/^[0-9a-f]{16}\.png$/.test(ctx.params.file ?? '')) throw new HttpError(404, 'No such card image.', undefined, false)
    const file = path.join(cardDir(), ctx.params.file!)
    if (!fs.existsSync(file)) throw new HttpError(404, 'No such card image.', undefined, false)
    sendFile(ctx.res, file, 'image/png')
  })

  router.get('/api/proofs', () => {
    const proofs = getProofs()
    return {
      proofs,
      captures: Object.fromEntries(Object.values(proofs).filter(Boolean).map((p) => [p!.url, summary(p!.url)])),
    }
  })

  router.post('/api/proofs/wiki', () =>
    task('Running the wiki proof: parsing Hellfire_(Borderlands)', async () => {
      try {
        const proof = await runWikiProof()
        log({ level: proof.ok ? 'success' : 'warning', action: 'proof', message: `Wiki proof. ${proof.summary}` })
        invalidate('proofs', 'sources')
        return proof
      } catch (error) {
        log({ level: 'error', action: 'proof', message: `Wiki proof failed. ${(error as Error).message.split('\n')[0]}`, detail: (error as Error).stack })
        throw new HttpError(502, (error as Error).message)
      }
    }),
  )

  router.post('/api/proofs/lootlemon', () =>
    task('Running the LootLemon proof: rendering hellfire-bl1 in Chromium', async () => {
      try {
        const proof = await runLootlemonProof()
        log({ level: proof.ok ? 'success' : 'warning', action: 'proof', message: `LootLemon proof. ${proof.summary}`, detail: proof.plainGet ? `A plain GET returned HTTP ${proof.plainGet.status}, ${proof.plainGet.bytes} bytes and ${proof.plainGet.articleText} characters of text. It does not count.` : null })
        invalidate('proofs', 'sources')
        return proof
      } catch (error) {
        const detail = error instanceof CaptureCheck ? error.response : (error as Error).stack
        log({ level: 'error', action: 'proof', message: `LootLemon proof failed. ${(error as Error).message}`, detail })
        throw new HttpError(502, (error as Error).message)
      }
    }),
  )

  router.get('/api/captures', (ctx) => {
    const url = ctx.query.get('url') ?? ''
    const capture = getCapture(url)
    if (!capture) throw new HttpError(404, `There is no capture for ${url}.`)
    return capture
  })

  router.post('/api/captures/fetch', async (ctx) => {
    const body = (await ctx.body()) as { url?: string; candidateId?: string | null; name?: string }
    const url = normaliseUrl(String(body.url ?? ''))
    const name = body.name || url
    // A page already waiting in the line is not added twice.
    if (waitingUrls.has(url)) return { queued: true, already: true }
    waitingUrls.add(url)
    // The click returns at once; the fetch reports to the bar and the log when its turn comes.
    void inFetchLine(() => {
      waitingUrls.delete(url)
      return task(`Fetching the ${name} ${SITE_LABEL[siteOf(url)]} page`, () => fetchNow(url, { candidateId: body.candidateId ?? null, name }))
    })
      .then((out) => {
        if (out.factsChanged) void followFactsChange(url)
      })
      .catch((error: Error) => log({ level: 'error', action: 'fetch', candidate_id: body.candidateId ?? null, message: `${name} · fetch failed. ${error.message}`, detail: error.stack }))
    return { queued: true }
  })

  router.post('/api/captures/ticket', async (ctx) => {
    const body = (await ctx.body()) as { url?: string; owner?: string }
    const url = normaliseUrl(String(body.url ?? ''))
    const site = siteOf(url)
    if (site === 'other') throw new HttpError(400, 'The extension only captures Borderlands Wiki and LootLemon pages. Use Fetch for this one.', undefined, false)
    const ticket = issueTicket(url, String(body.owner ?? ''))
    log({ level: 'note', action: 'open', message: `Opened ${url} for the extension. The capture ticket lasts 30 minutes.` })
    return ticket
  })

  router.post('/api/captures/extension', async (ctx) => {
    const body = (await ctx.body()) as { jobId?: string; token?: string; url?: string; html?: string }
    try {
      const saved = saveExtensionCapture({ jobId: String(body.jobId), token: String(body.token), url: String(body.url), html: String(body.html ?? '') })
      log({ level: 'success', action: 'extension', message: `Capture from the extension stored for ${saved.ticket.url} (${saved.capture.text.length.toLocaleString('en-GB')} characters)${saved.factsChanged ? '. Facts changed' : ''}.` })
      invalidate('sources', 'candidate', 'proofs')
      void captureCard(saved.ticket.url, String(body.html ?? ''))
        .then((card) => card && invalidate('sources', 'candidate'))
        .catch((error: Error) => log({ level: 'warning', action: 'extension', message: `The card image on ${saved.ticket.url} was not saved. ${error.message}` }))
      if (saved.factsChanged) void followFactsChange(saved.ticket.url)
      return { ok: true, url: saved.ticket.url, owner: saved.ticket.owner, factsChanged: saved.factsChanged }
    } catch (error) {
      log({ level: 'error', action: 'extension', message: `The extension capture was refused. ${(error as Error).message}` })
      throw new HttpError(400, (error as Error).message)
    }
  })
}

export { summary }

/** A new capture whose facts differ: the exported items that read it get a tested update file. */
async function followFactsChange(url: string): Promise<void> {
  const { afterFactsChanged } = await import('../runs.ts')
  await task('Writing the update for a page whose facts changed', async () => {
    try {
      await afterFactsChanged(url)
    } catch (error) {
      log({ level: 'error', action: 'update', message: `The update for ${url} failed. ${(error as Error).message}`, detail: (error as Error).stack })
    }
  })
}
