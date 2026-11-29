import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { log } from './work.ts'

/** A small router. The API is local and single-operator; this is all it needs. */

export type Ctx = {
  req: IncomingMessage
  res: ServerResponse
  params: Record<string, string>
  query: URLSearchParams
  body: () => Promise<unknown>
  raw: (limitBytes?: number) => Promise<Buffer>
}

type Handler = (ctx: Ctx) => Promise<unknown> | unknown

type Route = { method: string; pattern: RegExp; keys: string[]; handler: Handler }

export class HttpError extends Error {
  status: number
  detail?: string
  /** True when the handler already wrote this failure to the activity log. */
  logged: boolean
  constructor(status: number, message: string, detail?: string, logged = true) {
    super(message)
    this.status = status
    this.detail = detail
    this.logged = logged
  }
}

export class Router {
  routes: Route[] = []

  on(method: string, path: string, handler: Handler): void {
    const keys: string[] = []
    const pattern = new RegExp(
      `^${path.replace(/\//g, '\\/').replace(/:(\w+)\*?/g, (match, key: string) => {
        keys.push(key)
        return match.endsWith('*') ? '(.+)' : '([^/]+)'
      })}$`,
    )
    this.routes.push({ method, pattern, keys, handler })
  }

  get(path: string, handler: Handler): void {
    this.on('GET', path, handler)
  }

  post(path: string, handler: Handler): void {
    this.on('POST', path, handler)
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    for (const route of this.routes) {
      if (route.method !== req.method) continue
      const match = route.pattern.exec(url.pathname)
      if (!match) continue
      const params: Record<string, string> = {}
      route.keys.forEach((key, i) => {
        params[key] = decodeURIComponent(match[i + 1] ?? '')
      })
      const raw = (limit = 1024 * 1024 * 1024) => readBody(req, limit)
      const ctx: Ctx = {
        req,
        res,
        params,
        query: url.searchParams,
        raw,
        body: async () => {
          const buf = await raw(20 * 1024 * 1024)
          if (!buf.length) return {}
          try {
            return JSON.parse(buf.toString('utf8'))
          } catch {
            throw new HttpError(400, 'The request body is not JSON.')
          }
        },
      }
      try {
        const out = await route.handler(ctx)
        if (res.writableEnded || res.headersSent) return true
        sendJson(res, 200, out ?? { ok: true })
      } catch (error) {
        if (res.headersSent) {
          res.end()
          return true
        }
        const status = error instanceof HttpError ? error.status : 500
        const message = (error as Error).message || 'Unknown error'
        if (status >= 500) console.error(error)
        if (!(error instanceof HttpError && error.logged)) {
          log({ level: 'error', action: url.pathname.replace(/^\/api\//, '').split('/')[0] ?? 'request', message, detail: error instanceof HttpError ? error.detail : (error as Error).stack })
        }
        sendJson(res, status, { error: message, detail: error instanceof HttpError ? error.detail : (error as Error).stack })
      }
      return true
    }
    return false
  }
}

export function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(body)
}

export function sendFile(res: ServerResponse, file: string, type: string): void {
  const stat = fs.statSync(file)
  res.writeHead(200, { 'content-type': type, 'content-length': stat.size, 'cache-control': 'no-cache' })
  fs.createReadStream(file).pipe(res)
}

function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new HttpError(413, 'The upload is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

export const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  zip: 'application/zip',
}
