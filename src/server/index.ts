import { execFile } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { createServer as createViteServer } from 'vite'

import { askAgent, getAgent, setAgent } from './agent.ts'
import { holdDb, metaGet, releaseDb } from './db.ts'
import { applyDedupe } from './dedupe.ts'
import { applyFolds } from './fold.ts'
import { importExtract, storeIsReady } from './extract.ts'
import { imageFiles } from './images.ts'
import {
  candidateDetail,
  groups,
  listCandidates,
  loadRecords,
  removeCandidate,
  restoreCandidate,
  saveBucket,
  saveImage,
  summarize,
} from './library.ts'
import { applyLocally, exportMigration, migrationView, queueMigration, testMigration } from './migrate.ts'
import { imgDir, root, stagingRoot } from './paths.ts'
import {
  acceptsReset,
  cancelSnapshot,
  confirmSnapshot,
  exportSnapshot,
  resetStore,
  stageSnapshot,
} from './snapshot.ts'
import {
  addSource,
  approveDraft,
  fetchItemSource,
  findPages,
  openItemSource,
  rejectSource,
  removeShared,
  clearStaleFindAttention,
  researchView,
  restoreSource,
  saveDraft,
  shareSource,
  unapproveDraft,
  visibleSources,
  writeDraft,
} from './research.ts'
import { cancelRun, pauseRun, resumeIfNeeded, resumeRun, runView, setRefetch, startRun, haltRuns } from './runs.ts'
import { captureCard, captureText, fetchSource, listSources, openSource } from './sources.ts'

if (process.versions.node !== '26.13.1') {
  console.error(`Workshop needs Node 26.13.1 (.nvmrc). This process is ${process.versions.node}.`)
  process.exit(1)
}

const upload = multer({ dest: stagingRoot, limits: { fileSize: 200 * 1024 * 1024 } })

function ensureStaging(_req: Request, _res: Response, next: NextFunction): void {
  fs.mkdirSync(stagingRoot, { recursive: true })
  next()
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function status() {
  const ready = storeIsReady()
  if (!ready) return { ready: false }
  return {
    ready: true,
    summary: summarize(),
    capture: {
      extractor: metaGet('extractor') ?? '',
      created: metaGet('created') ?? '',
      status: metaGet('capture_status') ?? '',
    },
  }
}

async function main(): Promise<void> {
  fs.mkdirSync(path.join(root, '.staging'), { recursive: true })
  const app = express()
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/status', (_req, res) => {
    res.json(status())
  })

  app.get('/api/agent', (_req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    res.json({ agent: getAgent() })
  })

  app.put('/api/agent', (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    try {
      res.json({ agent: setAgent(req.body?.agent) })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.get('/api/sources', (_req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    res.json(listSources())
  })

  app.get('/api/sources/:id/card', (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    const id = req.params.id
    if (!/^(?:src-[a-f0-9]{16}|proof-[a-z0-9-]+)$/.test(id)) {
      res.status(400).json({ error: 'Unknown source.' })
      return
    }
    const file = captureCard(id)
    if (!file) {
      res.status(404).json({ error: 'No card image stored.' })
      return
    }
    res.setHeader('Cache-Control', 'no-cache')
    res.type('png').sendFile(file)
  })

  app.get('/api/sources/:id/capture', (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    try {
      res.json({ text: captureText(req.params.id) })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/sources/:id/fetch', async (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    try {
      res.json(await fetchSource(req.params.id))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/sources/:id/open', async (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    try {
      await openSource(req.params.id)
      res.json({ ok: true })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.get('/api/research', (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    try {
      res.json(researchView(String(req.query.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/find', async (req, res) => {
    try {
      res.json(await findPages(String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/source', (req, res) => {
    try {
      res.json(addSource(String(req.body?.id ?? ''), String(req.body?.url ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/reject', (req, res) => {
    try {
      res.json(rejectSource(String(req.body?.sourceId ?? ''), String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/restore', (req, res) => {
    try {
      res.json(restoreSource(String(req.body?.sourceId ?? ''), String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/remove', (req, res) => {
    try {
      res.json(removeShared(String(req.body?.sourceId ?? ''), String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/share', (req, res) => {
    try {
      res.json(shareSource(String(req.body?.sourceId ?? ''), req.body?.kind, req.body?.value))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/fetch', async (req, res) => {
    try {
      res.json(await fetchItemSource(String(req.body?.sourceId ?? ''), {}, String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/open', async (req, res) => {
    try {
      await openItemSource(String(req.body?.sourceId ?? ''))
      res.json({ ok: true })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/draft', async (req, res) => {
    try {
      res.json(await writeDraft(String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.put('/api/research/draft', (req, res) => {
    try {
      res.json(saveDraft(String(req.body?.id ?? ''), req.body ?? {}))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/approve', (req, res) => {
    try {
      res.json(approveDraft(String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/research/unapprove', (req, res) => {
    try {
      res.json(unapproveDraft(String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.get('/api/migration', (req, res) => {
    try {
      res.json(migrationView(String(req.query.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/migration/queue', (req, res) => {
    try {
      res.json(queueMigration(String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/migration/test', async (req, res) => {
    try {
      res.json(await testMigration(String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/migration/export', (req, res) => {
    try {
      res.json(exportMigration(String(req.body?.id ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/migration/apply', (_req, res) => {
    try {
      res.json({ output: applyLocally() })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/agent/ping', async (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    try {
      const agent = setAgent(req.body?.agent ?? getAgent())
      const result = await askAgent(agent)
      res.json({ agent, model: result.model, reply: result.reply })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/extract', ensureStaging, upload.single('file'), (req, res) => {
    const file = req.file
    if (!file) {
      res.status(400).json({ error: 'Choose a zip file.' })
      return
    }
    try {
      const summary = importExtract(file.path)
      res.json({ ok: true, summary })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    } finally {
      fs.rmSync(file.path, { force: true })
    }
  })

  app.get('/api/groups', (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    res.json(groups(req.query.removed === '1'))
  })

  app.get('/api/candidates', (req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    res.json(
      listCandidates({
        group: String(req.query.group ?? ''),
        q: String(req.query.q ?? ''),
        missing: req.query.missing === '1',
        removed: req.query.removed === '1',
        attention: req.query.attention === '1',
      }),
    )
  })

  app.get('/api/candidates/detail', (req, res) => {
    const id = String(req.query.id ?? '')
    clearStaleFindAttention(id)
    const detail = candidateDetail(id)
    if (!detail) {
      res.status(404).json({ error: 'That candidate is not in the store.' })
      return
    }
    res.json({
      ...detail,
      sources: visibleSources(id).map((source) => ({
        site: source.site,
        url: source.url,
        rejected: source.rejected,
      })),
    })
  })

  app.get('/api/candidates/records', (req, res) => {
    const records = loadRecords(String(req.query.id ?? ''))
    if (!records) {
      res.status(404).json({ error: 'That candidate is not in the store.' })
      return
    }
    res.json(records)
  })

  app.post('/api/candidates/remove', (req, res) => {
    try {
      removeCandidate(String(req.body?.id ?? ''))
      res.json({ ok: true, summary: summarize() })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/candidates/restore', (req, res) => {
    try {
      restoreCandidate(String(req.body?.id ?? ''))
      res.json({ ok: true, summary: summarize() })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.patch('/api/candidates', (req, res) => {
    const id = String(req.body?.id ?? '')
    try {
      if (req.body?.bucket) {
        const bucket = req.body.bucket as {
          reset?: boolean
          itemType?: string | null
          subtype?: string | null
          characterId?: string | null
        }
        saveBucket(id, {
          reset: Boolean(bucket.reset),
          itemType: bucket.itemType ?? null,
          subtype: bucket.subtype ?? null,
          characterId: bucket.characterId ?? null,
        })
      }
      if (req.body?.image) {
        const image = req.body.image as { mode?: 'auto' | 'none' | 'file'; path?: string }
        const mode = image.mode
        if (mode !== 'auto' && mode !== 'none' && mode !== 'file') {
          throw new Error('Choose an image.')
        }
        saveImage(id, { mode, path: image.path })
      }
      const detail = candidateDetail(id)
      res.json(detail)
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.get('/api/images', (req, res) => {
    const needle = String(req.query.q ?? '').trim().toLowerCase()
    const files = [...imageFiles()]
      .filter((file) => !needle || file.toLowerCase().includes(needle))
      .sort()
    res.json(files)
  })

  app.get('/api/snapshot', (_req, res) => {
    try {
      const file = exportSnapshot()
      res.download(file, 'claptrapedia-workshop-snapshot.zip', () => {
        fs.rmSync(file, { force: true })
      })
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/snapshot/check', ensureStaging, upload.single('file'), (req, res) => {
    const file = req.file
    if (!file) {
      res.status(400).json({ error: 'Choose a snapshot zip.' })
      return
    }
    try {
      res.json(stageSnapshot(file.path))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    } finally {
      fs.rmSync(file.path, { force: true })
    }
  })

  app.post('/api/snapshot/confirm', (req, res) => {
    try {
      confirmSnapshot(String(req.body?.token ?? ''))
      res.json(status())
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/snapshot/cancel', (req, res) => {
    cancelSnapshot(String(req.body?.token ?? ''))
    res.json({ ok: true })
  })

  app.get('/api/run', (_req, res) => {
    if (!storeIsReady()) {
      res.status(400).json({ error: 'Upload an extract first.' })
      return
    }
    res.json(runView())
  })

  app.post('/api/run', (req, res) => {
    try {
      const job = req.body?.job
      const scope = req.body?.scope
      if (job !== 'find-pages' && job !== 'full' && job !== 'updates') throw new Error('Choose a run.')
      if (scope !== 'everything' && scope !== 'type' && scope !== 'subtype' && scope !== 'item') {
        throw new Error('Choose a scope.')
      }
      res.json(startRun(job, scope, String(req.body?.key ?? '')))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/run/pause', (_req, res) => {
    try {
      res.json(pauseRun())
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/run/resume', (_req, res) => {
    try {
      res.json(resumeRun())
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/run/cancel', (_req, res) => {
    try {
      res.json(cancelRun())
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/run/refetch', (req, res) => {
    try {
      res.json(setRefetch(req.body?.on === true))
    } catch (error) {
      res.status(400).json({ error: message(error) })
    }
  })

  app.post('/api/reset', (req, res) => {
    if (!acceptsReset(req.body?.confirm)) {
      res.status(400).json({ error: 'Type CONFIRM to reset.' })
      return
    }
    haltRuns()
    holdDb()
    try {
      resetStore()
    } finally {
      releaseDb()
    }
    res.json({ ready: false })
  })

  app.use('/cards', express.static(imgDir, { index: false, dotfiles: 'deny', redirect: false }))

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(400).json({ error: message(error) })
  })

  const server = http.createServer(app)
  const vite = await createViteServer({
    root,
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  })
  app.use(vite.middlewares)

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error('Port 7914 is already in use.')
      process.exit(1)
    }
    throw error
  })

  server.requestTimeout = 0
  if (storeIsReady()) {
    applyDedupe()
    applyFolds()
    resumeIfNeeded()
  }
  server.listen(7914, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:7914'
    console.log(url)
    if (process.env.WORKSHOP_NO_OPEN !== '1') execFile('open', [url], () => {})
  })
}

main().catch((error: unknown) => {
  console.error(message(error))
  process.exit(1)
})
