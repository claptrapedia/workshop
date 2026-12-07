import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 2000, retry: false } },
})

export class ApiError extends Error {
  status: number
  detail?: string
  constructor(status: number, message: string, detail?: string) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

async function handle<T>(res: Response): Promise<T> {
  const type = res.headers.get('content-type') ?? ''
  const data = type.includes('json') ? await res.json() : await res.text()
  if (!res.ok) {
    const body = data as { error?: string; detail?: string }
    throw new ApiError(res.status, body?.error ?? String(data), body?.detail)
  }
  return data as T
}

/*
 * The requests this page is waiting on, so the work bar can show the browser's side too: a page
 * still loading is something happening, even when the server's own bar is idle.
 */
let inFlight = 0
const watchers = new Set<() => void>()
export const requests = {
  count: () => inFlight,
  subscribe(fn: () => void) {
    watchers.add(fn)
    return () => void watchers.delete(fn)
  },
}

async function tracked<T>(go: () => Promise<Response>): Promise<T> {
  inFlight++
  watchers.forEach((w) => w())
  try {
    return await handle<T>(await go())
  } finally {
    inFlight--
    watchers.forEach((w) => w())
  }
}

export async function get<T>(url: string): Promise<T> {
  return tracked<T>(() => fetch(url))
}

export async function post<T>(url: string, body?: unknown): Promise<T> {
  return tracked<T>(() =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
}

export async function upload<T>(url: string, file: File): Promise<T> {
  return tracked<T>(() => fetch(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file }))
}

/** Query keys the server can invalidate over the event stream. */
export const KEYS = {
  state: ['state'],
  groups: ['groups'],
  list: ['list'],
  candidate: ['candidate'],
  images: ['images'],
  queue: ['queue'],
  sources: ['sources'],
  draft: ['draft'],
  proofs: ['proofs'],
  log: ['log'],
  runs: ['runs'],
  database: ['database'],
  agents: ['agents'],
  library: ['library'],
  snapshots: ['snapshots'],
  preview: ['preview'],
} as const satisfies Record<string, readonly unknown[]>

export function keyFor(name: string): readonly unknown[] {
  return (KEYS as Record<string, readonly unknown[]>)[name] ?? [name]
}
