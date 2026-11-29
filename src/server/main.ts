import { spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import { HOST, PORT, ROOT, ensureDirs } from './config.ts'
import { Router, sendJson } from './http.ts'
import { getDb } from './store/db.ts'
import { bus } from './work.ts'
import { registerRoutes } from './routes/index.ts'
import { startup } from './startup.ts'

ensureDirs()
getDb()

const router = new Router()
registerRoutes(router)

type Vite = Awaited<ReturnType<typeof import('vite')['createServer']>>
let vite: Vite | null = null

const server = http.createServer(async (req, res) => {
  const url = req.url ?? '/'
  if (url === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
    res.write(': connected\n\n')
    const send = (event: unknown) => res.write(`data: ${JSON.stringify(event)}\n\n`)
    bus.on('event', send)
    const ping = setInterval(() => res.write(': ping\n\n'), 20000)
    req.on('close', () => {
      clearInterval(ping)
      bus.off('event', send)
    })
    return
  }
  if (url.startsWith('/api/') || url.startsWith('/img/') || url.startsWith('/ext/')) {
    const handled = await router.handle(req, res)
    if (!handled) sendJson(res, 404, { error: `No route for ${req.method} ${url}` })
    return
  }
  if (!vite) {
    res.writeHead(503).end('Starting')
    return
  }
  vite.middlewares(req, res)
})

const { createServer } = await import('vite')
// The browser's hot-reload socket shares the app's own port, so nothing else listens.
vite = await createServer({ configFile: path.join(ROOT, 'vite.config.ts'), server: { middlewareMode: true, ws: { server } } })

server.listen(PORT, HOST, () => {
  const address = `http://${HOST}:${PORT}`
  console.log(`Claptrapedia Workshop on ${address}`)
  void startup()
  if (!process.env.WORKSHOP_NO_OPEN) {
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
    spawn(opener, [address], { stdio: 'ignore', detached: true }).unref()
  }
})
