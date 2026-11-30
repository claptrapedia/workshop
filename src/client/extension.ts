import { post } from './api.ts'

/**
 * The bridge to Claptrapedia Page Capture. The page carries the meta tag the bridge
 * recognises; messages go through window.postMessage on this origin only.
 */

type HelperResponse = { ok: boolean; error?: string; version?: string; tabId?: number }

const SOURCE = 'claptrapedia-workshop'
const HELPER = 'claptrapedia-chrome-helper'

function ask(type: 'HELLO' | 'OPEN_SOURCE', payload?: unknown, timeout = 1500): Promise<HelperResponse | null> {
  return new Promise((resolve) => {
    const requestId = Math.random().toString(36).slice(2)
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage)
      resolve(null)
    }, timeout)
    function onMessage(event: MessageEvent) {
      if (event.source !== window || event.data?.source !== HELPER || event.data?.requestId !== requestId) return
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve(event.data.response as HelperResponse)
    }
    window.addEventListener('message', onMessage)
    window.postMessage({ source: SOURCE, type, requestId, payload }, location.origin)
  })
}

export async function helperVersion(): Promise<string | null> {
  const res = await ask('HELLO')
  return res?.ok ? (res.version ?? 'installed') : null
}

/**
 * Open: launches the page for the extension with a capture ticket. Without the extension
 * the page still opens in a new tab, and Fetch remains the automatic route.
 */
export async function openSource(url: string, owner: string, name: string): Promise<'extension' | 'tab'> {
  let ticket: { jobId: string; token: string; expiresAt: number } | null = null
  try {
    ticket = await post<{ jobId: string; token: string; expiresAt: number }>('/api/captures/ticket', { url, owner })
  } catch {
    ticket = null
  }
  if (ticket) {
    const res = await ask('OPEN_SOURCE', { url, jobId: ticket.jobId, token: ticket.token, expiresAt: ticket.expiresAt, familyId: owner, name })
    if (res?.ok) return 'extension'
  }
  window.open(url, '_blank', 'noopener')
  return 'tab'
}

type Navigate = (owner: string) => void

/** Captures sent back by the extension, and its Back to workshop requests. */
export function listenForHelper(onFocus: Navigate, onSaved: () => void): () => void {
  async function onMessage(event: MessageEvent) {
    const data = event.data
    if (event.source !== window || data?.source !== HELPER) return
    if (data.type === 'IMPORT_CAPTURE') {
      let response: { ok: boolean; error?: string }
      try {
        const out = await post<{ ok: boolean; url: string; owner: string }>('/api/captures/extension', { jobId: data.jobId, token: data.token, url: data.url, html: data.html })
        response = { ok: true }
        onSaved()
        void out
      } catch (error) {
        response = { ok: false, error: (error as Error).message }
      }
      window.postMessage({ source: SOURCE, type: 'CAPTURE_RESULT', captureId: data.captureId, response }, location.origin)
    } else if (data.type === 'FOCUS_SOURCE') {
      onFocus(String(data.familyId ?? ''))
      window.postMessage({ source: SOURCE, type: 'CAPTURE_RESULT', captureId: data.captureId, response: { ok: true } }, location.origin)
    }
  }
  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}
