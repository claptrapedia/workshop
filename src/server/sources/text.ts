import crypto from 'node:crypto'
import { parse, type HTMLElement, type Node } from 'node-html-parser'

/**
 * Turns a captured article into the text the workshop stores: headings, paragraphs,
 * list items and table rows on their own lines, the way a whole-page capture reads.
 * Hidden tab panels are kept, because a capture keeps every loaded section.
 */

// .w-condition-invisible and .w-dyn-bind-empty are fields LootLemon's Webflow pages hide because they do not apply to this
// item. An inactive tab (.w-tab-pane without w--tab-active) is real content and stays.
const DROP = '.w-condition-invisible,.w-dyn-bind-empty,script,style,noscript,iframe,object,embed,svg,canvas,form,input,textarea,select,button,nav,header,footer,.advertisement,.ad-slot,.ad-container,.mw-editsection,.navbox,.toc,#toc,.reference,sup.reference,.printfooter,.catlinks,.wds-global-navigation,.page-footer,.fandom-community-header__top-container'
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'aside', 'figure', 'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'tbody', 'thead', 'tfoot', 'tr', 'blockquote', 'pre', 'br', 'hr', 'caption'])

const RED = /(^|;)\s*color\s*:\s*(red|#f00|#ff0000)\s*(;|$)/i

function isRed(el: HTMLElement): boolean {
  return Boolean(el.classList?.contains('text-flavor') || RED.test(el.getAttribute('style') ?? ''))
}

function walk(node: Node, out: string[]): void {
  if (node.nodeType === 3) {
    out.push((node as unknown as { text: string }).text.replace(/\s+/g, ' '))
    return
  }
  if (node.nodeType !== 1) return
  const el = node as HTMLElement
  const tag = el.rawTagName?.toLowerCase() ?? ''
  if (tag === 'tr') {
    const cells = el.childNodes.filter((c) => c.nodeType === 1 && ['td', 'th'].includes((c as HTMLElement).rawTagName?.toLowerCase() ?? ''))
    const parts = cells.map((c) => {
      const inner: string[] = []
      walk(c, inner)
      return inner.join('').replace(/\s+/g, ' ').trim()
    })
    out.push('\n', parts.join(' | '), '\n')
    return
  }
  if (tag === 'img') {
    const alt = el.getAttribute('alt')
    // An icon carries its value in alt, such as the element on a LootLemon card.
    if (alt && alt.length < 80) out.push(` ${alt} `)
    return
  }
  // The wiki prints a card's red text in red (the text-flavor template or an inline red colour). The colour is
  // the only sign of it, so it is kept as a tag the agent can read: [red text: A watchful eye].
  if (isRed(el)) {
    const inner: string[] = []
    for (const child of el.childNodes) walk(child, inner)
    const quote = inner.join('').replace(/\s+/g, ' ').trim()
    if (quote) out.push(` [red text: ${quote}] `)
    return
  }
  const block = BLOCK.has(tag)
  if (block) out.push('\n')
  if (tag === 'li') out.push('- ')
  if (/^h[1-6]$/.test(tag)) out.push('\u0001')
  for (const child of el.childNodes) walk(child, out)
  if (tag === 'dt' || el.classList?.contains('pi-data-label') || el.classList?.contains('stat_attribute')) out.push(': ')
  // A LootLemon part: <li><strong>Body_2</strong>+10% Damage<br>…</li> reads as "Body_2: +10% Damage".
  if ((tag === 'strong' || tag === 'b') && (el.parentNode as HTMLElement | null)?.rawTagName?.toLowerCase() === 'li' && el.parentNode?.childNodes.find((c) => c.nodeType === 1 || (c.nodeType === 3 && c.text.trim())) === el && el.nextSibling) out.push(': ')
  if (block) out.push('\n')
}

export function htmlToText(html: string, rootSelector?: string): string {
  const doc = parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: false, pre: true } })
  for (const el of doc.querySelectorAll(DROP)) el.remove()
  const root = (rootSelector ? doc.querySelector(rootSelector) : null) ?? doc.querySelector('main') ?? doc.querySelector('body') ?? doc
  const out: string[] = []
  walk(root, out)
  return out
    .join('')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/:\s*\n+\s*/g, ': ')
    .replace(/:\s*:/g, ':')
    .replace(/\n+/g, '\n')
    .replace(/(^|\n)- *\n/g, '$1- ')
    .replace(/\n?\u0001\n?/g, '\n\n')
    .replace(/\u0001/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export function titleOf(html: string): string {
  const doc = parse(html)
  return (doc.querySelector('h1')?.text ?? doc.querySelector('title')?.text ?? '').trim()
}

/**
 * The normalised facts on a page: numbers, part names, drop names and other catalogue
 * values. Short lines that carry a number, a label and a value, a list item or a table row.
 * Prose sentences are left out, so a reworded paragraph is not a change.
 */
export function extractFacts(text: string): string[] {
  const facts = new Set<string>()
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (!line || line.length > 140) continue
    if (/^advertisement$/i.test(line)) continue
    const sentence = /[.!?]$/.test(line) && line.split(' ').length > 8
    if (sentence && !/\d/.test(line)) continue
    const labelled = /^[^:]{1,40}:\s*\S/.test(line)
    const listed = line.startsWith('- ') && line.length < 90
    const row = line.includes(' | ')
    const numeric = /\d/.test(line) && line.length < 100
    const short = line.split(' ').length <= 5 && !/[.!?]$/.test(line)
    if (labelled || listed || row || numeric || short) facts.add(line.toLowerCase())
  }
  return [...facts].sort()
}

export function factsHash(facts: string[]): string {
  return crypto.createHash('sha256').update(facts.join('\n')).digest('hex')
}

export function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex')
}
