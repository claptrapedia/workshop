import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'node-html-parser'
import { paths } from '../config.ts'
import { all, now, one, run } from '../store/db.ts'
import { cardPng, render } from './browser.ts'
import { extractFacts, factsHash, htmlToText, titleOf } from './text.ts'
import { WIKI_HOST, infobox, wikiParse, wikiRevision, wikiTitle, wikiUrl } from './wiki.ts'

/**
 * One capture per URL. A capture is evidence: the exact text that was stored, how it got
 * there (Fetch or the extension) and the change signal used to skip an unchanged page.
 */

export type Site = 'wiki' | 'lootlemon' | 'other'

export type Signal =
  | { kind: 'wiki'; revid: number; timestamp: string; title: string }
  | { kind: 'http'; etag: string | null; lastModified: string | null; factsHash: string }

export type Capture = {
  url: string
  text: string
  title: string | null
  method: 'fetch' | 'extension'
  capturedAt: string
  facts: string[]
  factsHash: string
  signal: Signal | null
  needsRecapture: boolean
  recaptureReason: string | null
  checkedAt: string | null
}

type CaptureRow = {
  url: string
  text: string
  title: string | null
  method: string
  captured_at: string
  facts: string | null
  facts_hash: string | null
  signal: string | null
  needs_recapture: number
  recapture_reason: string | null
  checked_at: string | null
}

export class CaptureCheck extends Error {
  response: string
  constructor(message: string, response: string) {
    super(message)
    this.response = response
  }
}

export function siteOf(url: string): Site {
  try {
    const host = new URL(url).hostname
    if (host === WIKI_HOST) return 'wiki'
    if (host === 'lootlemon.com' || host === 'www.lootlemon.com') return 'lootlemon'
  } catch {
    /* not a URL */
  }
  return 'other'
}

export const SITE_LABEL: Record<Site, string> = { wiki: 'Wiki', lootlemon: 'LootLemon', other: 'Web' }

/** One spelling per page, so the same page is never stored twice. */
export function normaliseUrl(input: string): string {
  const u = new URL(input.trim())
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`${input} is not an http or https address.`)
  u.hash = ''
  if (u.hostname === 'lootlemon.com') u.hostname = 'www.lootlemon.com'
  if (u.hostname === WIKI_HOST) {
    u.protocol = 'https:'
    const title = wikiTitle(u.toString())
    if (title) return wikiUrl(title)
  }
  let out = u.toString()
  if (out.endsWith('/') && u.pathname !== '/') out = out.slice(0, -1)
  return out
}

function toCapture(row: CaptureRow): Capture {
  return {
    url: row.url,
    text: row.text,
    title: row.title,
    method: row.method as Capture['method'],
    capturedAt: row.captured_at,
    facts: JSON.parse(row.facts ?? '[]'),
    factsHash: row.facts_hash ?? '',
    signal: row.signal ? (JSON.parse(row.signal) as Signal) : null,
    needsRecapture: row.needs_recapture === 1,
    recaptureReason: row.recapture_reason,
    checkedAt: row.checked_at,
  }
}

export function getCapture(url: string): Capture | null {
  const row = one<CaptureRow>('SELECT * FROM captures WHERE url = ?', url)
  return row ? toCapture(row) : null
}

export function capturesFor(urls: string[]): Map<string, Capture> {
  const out = new Map<string, Capture>()
  if (!urls.length) return out
  const rows = all<CaptureRow>(`SELECT * FROM captures WHERE url IN (${urls.map(() => '?').join(',')})`, ...urls)
  for (const r of rows) out.set(r.url, toCapture(r))
  return out
}

export type SaveResult = { capture: Capture; previous: Capture | null; factsChanged: boolean }

export function saveCapture(input: { url: string; text: string; html?: string | null; title?: string | null; method: Capture['method']; signal: Signal | null }): SaveResult {
  const previous = getCapture(input.url)
  const facts = extractFacts(input.text)
  const hash = factsHash(facts)
  let signal = input.signal
  if (signal?.kind === 'http') signal = { ...signal, factsHash: hash }
  run(
    `INSERT INTO captures (url, text, html, title, method, captured_at, facts, facts_hash, signal, needs_recapture, recapture_reason, checked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
     ON CONFLICT(url) DO UPDATE SET text = excluded.text, html = excluded.html, title = excluded.title, method = excluded.method,
       captured_at = excluded.captured_at, facts = excluded.facts, facts_hash = excluded.facts_hash, signal = excluded.signal,
       needs_recapture = 0, recapture_reason = NULL, checked_at = excluded.checked_at`,
    input.url,
    input.text,
    input.html ?? null,
    input.title ?? null,
    input.method,
    now(),
    JSON.stringify(facts),
    hash,
    signal ? JSON.stringify(signal) : null,
    now(),
  )
  const capture = getCapture(input.url)!
  return { capture, previous, factsChanged: !!previous && previous.factsHash !== hash }
}

export function markRecapture(url: string, reason: string): void {
  run('UPDATE captures SET needs_recapture = 1, recapture_reason = ?, checked_at = ? WHERE url = ?', reason, now(), url)
}

export function markChecked(url: string): void {
  run('UPDATE captures SET checked_at = ? WHERE url = ?', now(), url)
}

/**
 * Fetch: the automatic capture. The wiki goes through the parse API; everything else is
 * rendered in Chromium. A page that shows a check throws CaptureCheck with what the
 * browser actually got.
 */
export async function fetchCapture(url: string): Promise<SaveResult & { site: Site }> {
  const site = siteOf(url)
  if (site === 'wiki') {
    const title = wikiTitle(url)
    if (title) {
      const page = await wikiParse(title)
      const saved = saveCapture({ url, text: page.text, html: page.html, title: page.title, method: 'fetch', signal: { kind: 'wiki', revid: page.revid, timestamp: page.timestamp, title: page.title } })
      return { ...saved, site }
    }
  }
  const page = await render(url)
  if (page.check) throw new CaptureCheck(page.check, `HTTP ${page.status} ${page.finalUrl}\n${page.title}\n\n${page.responseText}`)
  if (page.status >= 400) throw new CaptureCheck(`The page returned HTTP ${page.status}.`, `HTTP ${page.status} ${page.finalUrl}\n${page.title}\n\n${page.responseText}`)
  const text = htmlToText(page.html)
  if (text.length < 200) throw new CaptureCheck('The page rendered almost no article text.', `HTTP ${page.status} ${page.finalUrl}\n${page.title}\n\n${page.responseText}`)
  const saved = saveCapture({
    url,
    text,
    html: page.html,
    title: titleOf(page.html) || page.title,
    method: 'fetch',
    signal: { kind: 'http', etag: page.headers['etag'] ?? null, lastModified: page.headers['last-modified'] ?? null, factsHash: '' },
  })
  await captureCard(url, page.html)
  return { ...saved, site }
}

/* ------------------------------------------------------------------ */
/* The item card image                                                 */
/* ------------------------------------------------------------------ */

/** What a card image reads as. Every value is what the card prints; null when it prints nothing. */
export type CardReading = {
  level: number | null
  title: string | null
  manufacturer: string | null
  damage: number | null
  projectiles: number | null
  accuracy: number | null
  fire_rate: number | null
  magazine: number | null
  capacity: number | null
  recharge_rate: number | null
  element: string | null
  multiplier: number | null
  lines: string[]
}

export type Card = { url: string; src: string; file: string; hash: string; reading: CardReading | null; readingModel: string | null; readHash: string | null }

/** The card image a page shows: LootLemon's img#item-card. */
export function cardSrcOf(html: string, pageUrl: string): string | null {
  if (siteOf(pageUrl) !== 'lootlemon') return null
  const img = parse(html).querySelector('img#item-card')
  const raw = img?.getAttribute('src') || img?.getAttribute('srcset')?.split(',')[0]?.trim().split(/\s+/)[0] || ''
  if (!raw) return null
  try {
    return new URL(raw, pageUrl).toString()
  } catch {
    return null
  }
}

export function cardDir(): string {
  return path.join(paths().store, 'cards')
}

/** Saves the card image of a captured page as PNG. A page with no card, or the same card, is left alone. */
export async function captureCard(url: string, html: string): Promise<Card | null> {
  const src = cardSrcOf(html, url)
  if (!src) return null
  const current = getCard(url)
  if (current && current.src === src && fs.existsSync(path.join(cardDir(), current.file))) return current
  const png = await cardPng(src)
  const hash = crypto.createHash('sha256').update(png).digest('hex')
  const file = `${crypto.createHash('sha256').update(url).digest('hex').slice(0, 16)}.png`
  fs.mkdirSync(cardDir(), { recursive: true })
  fs.writeFileSync(path.join(cardDir(), file), png)
  run('UPDATE captures SET card_src = ?, card_file = ?, card_hash = ?, card_reading = CASE WHEN card_hash = ? THEN card_reading ELSE NULL END WHERE url = ?', src, file, hash, hash, url)
  return getCard(url)
}

export function getCard(url: string): Card | null {
  const row = one<{ card_src: string | null; card_file: string | null; card_hash: string | null; card_reading: string | null }>('SELECT card_src, card_file, card_hash, card_reading FROM captures WHERE url = ?', url)
  if (!row?.card_src || !row.card_file || !row.card_hash) return null
  const stored = row.card_reading ? (JSON.parse(row.card_reading) as { reading: CardReading; model: string; hash: string }) : null
  return { url, src: row.card_src, file: row.card_file, hash: row.card_hash, reading: stored?.reading ?? null, readingModel: stored?.model ?? null, readHash: stored?.hash ?? null }
}

export function saveCardReading(url: string, reading: CardReading, model: string, hash: string): void {
  run('UPDATE captures SET card_reading = ? WHERE url = ?', JSON.stringify({ reading, model, hash }), url)
}

/* ------------------------------------------------------------------ */
/* The extension: Open issues a ticket, the capture comes back on it.  */
/* ------------------------------------------------------------------ */

type Ticket = { jobId: string; token: string; url: string; expiresAt: number; owner: string }
const tickets = new Map<string, Ticket>()

export function issueTicket(url: string, owner: string): Ticket {
  const ticket: Ticket = {
    jobId: crypto.randomBytes(16).toString('hex'),
    token: crypto.randomBytes(32).toString('hex'),
    url,
    owner,
    expiresAt: Date.now() + 30 * 60 * 1000,
  }
  tickets.set(ticket.jobId, ticket)
  return ticket
}

function sameUrl(a: string, b: string): boolean {
  try {
    return normaliseUrl(a).toLowerCase() === normaliseUrl(b).toLowerCase()
  } catch {
    return false
  }
}

export function saveExtensionCapture(input: { jobId: string; token: string; url: string; html: string }): SaveResult & { ticket: Ticket } {
  const ticket = tickets.get(input.jobId)
  if (!ticket || ticket.token !== input.token) throw new Error('This capture ticket is not one the workshop issued. Open the source from the workshop again.')
  if (ticket.expiresAt < Date.now()) throw new Error('This capture ticket expired. Open the source from the workshop again.')
  if (!sameUrl(ticket.url, input.url)) throw new Error(`The capture is for ${input.url}, not ${ticket.url}.`)
  const text = htmlToText(input.html)
  if (!text.trim()) throw new Error('The capture had no readable text.')
  const previous = getCapture(ticket.url)
  const saved = saveCapture({ url: ticket.url, text, html: input.html, title: titleOf(input.html), method: 'extension', signal: previous?.signal ?? null })
  return { ...saved, ticket }
}

/* ------------------------------------------------------------------ */
/* Proofs                                                              */
/* ------------------------------------------------------------------ */

export const WIKI_PROOF_URL = wikiUrl('Hellfire (Borderlands)')
export const LOOTLEMON_PROOF_URL = 'https://www.lootlemon.com/weapon/hellfire-bl1'

export type Proof = { kind: 'wiki' | 'lootlemon'; url: string; method: string; at: string; ok: boolean; summary: string; facts: string[]; revid?: number; timestamp?: string; plainGet?: { status: number; bytes: number; articleText: number } }

export function getProofs(): Record<string, Proof | null> {
  const rows = all<{ kind: string; data: string }>('SELECT kind, data FROM proofs')
  const out: Record<string, Proof | null> = { wiki: null, lootlemon: null }
  for (const r of rows) out[r.kind] = JSON.parse(r.data)
  return out
}

function saveProof(proof: Proof): Proof {
  run('INSERT INTO proofs (kind, data, at) VALUES (?, ?, ?) ON CONFLICT(kind) DO UPDATE SET data = excluded.data, at = excluded.at', proof.kind, JSON.stringify(proof), proof.at)
  return proof
}

export async function runWikiProof(): Promise<Proof> {
  const page = await wikiParse('Hellfire_(Borderlands)')
  const box = infobox(page.wikitext)
  const fact = box.manufacturer ? `manufacturer = ${box.manufacturer}` : Object.entries(box)[0]?.join(' = ') ?? ''
  saveCapture({ url: WIKI_PROOF_URL, text: page.text, html: page.html, title: page.title, method: 'fetch', signal: { kind: 'wiki', revid: page.revid, timestamp: page.timestamp, title: page.title } })
  const facts = ['manufacturer', 'type', 'rarity', 'element', 'elementchance', 'damage_low', 'damage_high'].filter((k) => box[k]).map((k) => `${k} = ${box[k]}`)
  return saveProof({
    kind: 'wiki',
    url: WIKI_PROOF_URL,
    method: 'MediaWiki parse API (action=parse, prop=wikitext|text|revid)',
    at: now(),
    ok: page.revid > 0 && !!fact,
    revid: page.revid,
    timestamp: page.timestamp,
    summary: `Revision ${page.revid} (${page.timestamp}). From the wikitext: ${fact}.`,
    facts,
  })
}

export async function runLootlemonProof(): Promise<Proof> {
  // A plain GET is recorded to show it is a shell; it does not count.
  let plainGet: Proof['plainGet']
  try {
    const res = await fetch(LOOTLEMON_PROOF_URL, { headers: { 'user-agent': 'Mozilla/5.0' } })
    const body = await res.text()
    plainGet = { status: res.status, bytes: body.length, articleText: htmlToText(body).length }
  } catch {
    plainGet = undefined
  }
  const result = await fetchCapture(LOOTLEMON_PROOF_URL)
  const text = result.capture.text
  const parts = [...new Set([...text.matchAll(/^- ((?:Body|Barrel|Mag|Stock|Twisted|Thumper)[\w ]*?)(?=[+-]\d|$)/gm)].map((m) => m[1]!.trim()))]
  const numbers = text.split('\n').filter((l) => /\d+%|\b\d+(\.\d+)?\b/.test(l) && l.length < 80).slice(0, 12)
  const ok = parts.length > 0 || numbers.length > 0
  return saveProof({
    kind: 'lootlemon',
    url: LOOTLEMON_PROOF_URL,
    method: 'Playwright, headless Chromium, rendered DOM',
    at: now(),
    ok,
    summary: parts.length ? `The render contained ${parts.length} part names: ${parts.slice(0, 14).join(', ')}.` : `The render contained these card lines: ${numbers.join(' · ')}`,
    facts: parts.length ? parts : numbers,
    plainGet,
  })
}

export function captureSummary(url: string) {
  const c = getCapture(url)
  if (!c) return null
  const card = getCard(url)
  return {
    method: c.method, capturedAt: c.capturedAt, chars: c.text.length, signal: c.signal, needsRecapture: c.needsRecapture, recaptureReason: c.recaptureReason, checkedAt: c.checkedAt, title: c.title,
    card: card ? { image: `/api/cards/${card.file}?v=${card.hash.slice(0, 8)}`, src: card.src, reading: card.readHash === card.hash ? card.reading : null, model: card.readHash === card.hash ? card.readingModel : null } : null,
  }
}

export { wikiRevision }
