import type { Browser } from 'playwright'

/**
 * Playwright drives Chromium for LootLemon and any page the wiki API does not cover.
 * No stealth plugin, no proxy, no captcha solver. A CDP endpoint may be configured later
 * with CLAPTRAPEDIA_CDP_URL; without it a local headless Chromium is launched.
 */

let browser: Browser | null = null
let idle: ReturnType<typeof setTimeout> | null = null

async function getBrowser(): Promise<Browser> {
  if (idle) clearTimeout(idle)
  idle = setTimeout(() => void closeBrowser(), 120_000)
  idle.unref()
  if (browser?.isConnected()) return browser
  const { chromium } = await import('playwright')
  const cdp = process.env.CLAPTRAPEDIA_CDP_URL
  browser = cdp ? await chromium.connectOverCDP(cdp) : await chromium.launch({ headless: true })
  return browser
}

export async function closeBrowser(): Promise<void> {
  const b = browser
  browser = null
  if (b) await b.close().catch(() => {})
}

export type Rendered = {
  url: string
  finalUrl: string
  status: number
  title: string
  html: string
  headers: Record<string, string>
  check: string | null
  responseText: string
}

const CHECK = /just a moment|verify you are human|checking your browser|attention required|cf-challenge|captcha|access denied/i

/** Cleans the rendered DOM the way the extension's whole-page capture does, then returns it. */
const CLEAN = `(() => {
  const root = location.hostname.endsWith('fandom.com') ? (document.querySelector('.mw-parser-output') || document.body) : document.body;
  const copy = root.cloneNode(true);
  // A tab the page hides by condition (such as Parts on a fixed-parts unique) is not shown, so its pane is not captured.
  for (const link of document.querySelectorAll('.w-tab-link.w-condition-invisible')) {
    const pane = link.getAttribute('aria-controls');
    if (pane) copy.querySelector('#' + CSS.escape(pane))?.remove();
  }
  copy.querySelectorAll('.w-condition-invisible,.w-dyn-bind-empty,script,style,iframe,noscript,object,embed,svg,canvas,form,input,textarea,select,button,[contenteditable],nav,header,footer,.advertisement,.ad-slot,.ad-container,.w-nav,.navbar,.footer,[class*="cookie"],[id*="cookie"]').forEach((n) => n.remove());
  const h1 = document.querySelector('h1');
  return '<!doctype html><html><head><title>' + document.title.replace(/</g, '&lt;') + '</title></head><body><main>' + (copy.querySelector('h1') || !h1 ? '' : '<h1>' + h1.textContent + '</h1>') + copy.innerHTML + '</main></body></html>';
})()`

export async function render(url: string): Promise<Rendered> {
  const b = await getBrowser()
  const context = await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'en-GB' })
  const page = await context.newPage()
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
    // Wait until the article itself has rendered: a heading and a body of text.
    await page
      .waitForFunction(() => !!document.querySelector('h1') && (document.body?.innerText?.length ?? 0) > 800, undefined, { timeout: 20_000 })
      .catch(() => {})
    await page.waitForTimeout(800)
    const title = await page.title()
    const bodyText = await page.evaluate(() => document.body?.innerText ?? '')
    const html = (await page.evaluate(CLEAN)) as string
    const headers = response ? await response.allHeaders() : {}
    const status = response?.status() ?? 0
    const check = CHECK.test(title) || (bodyText.length < 2000 && CHECK.test(bodyText)) ? `The page showed a check the browser cannot pass (${title || 'no title'}).` : null
    return { url, finalUrl: page.url(), status, title, html, headers, check, responseText: bodyText.slice(0, 20000) }
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * An item card image as PNG. LootLemon serves its cards as AVIF, which the agents cannot
 * open, so Chromium draws the image at its own size and the app keeps a screenshot of it.
 */
export async function cardPng(src: string): Promise<Buffer> {
  const b = await getBrowser()
  const context = await b.newContext({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  try {
    await page.setContent(`<!doctype html><html><body style="margin:0;background:#000"><img id="card" src="${src.replace(/"/g, '&quot;')}"></body></html>`)
    const ok = await page
      .waitForFunction(() => {
        const img = document.getElementById('card') as HTMLImageElement | null
        return !!img && img.complete && img.naturalWidth > 0
      }, undefined, { timeout: 30_000 })
      .then(() => true)
      .catch(() => false)
    if (!ok) throw new Error(`The card image at ${src} did not load.`)
    return await page.locator('#card').screenshot({ type: 'png' })
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * Any image as PNG at its own size, keeping transparency. The bytes are drawn from a data URL,
 * so Chromium makes no request of its own; it only decodes WebP and AVIF, which the agents and
 * most tools cannot open.
 */
export async function toPng(bytes: Buffer, mime: string): Promise<{ png: Buffer; width: number; height: number }> {
  const b = await getBrowser()
  const context = await b.newContext({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  try {
    await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent"><img id="i" src="data:${mime};base64,${bytes.toString('base64')}"></body></html>`)
    const size = await page
      .waitForFunction(() => {
        const img = document.getElementById('i') as HTMLImageElement | null
        return img && img.complete && img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null
      }, undefined, { timeout: 30_000 })
      .then((h) => h.jsonValue() as Promise<{ w: number; h: number }>)
      .catch(() => null)
    if (!size) throw new Error('The image did not decode.')
    await page.setViewportSize({ width: Math.min(size.w, 4000), height: Math.min(size.h, 4000) })
    const png = await page.locator('#i').screenshot({ type: 'png', omitBackground: true })
    return { png, width: size.w, height: size.h }
  } finally {
    await context.close().catch(() => {})
  }
}
