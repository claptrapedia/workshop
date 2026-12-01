import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'node-html-parser'
import { paths } from '../config.ts'
import { all, now, one, run } from '../store/db.ts'
import { findRow, groupKey, type Row } from '../library.ts'
import { runAgentJson } from '../agents/run.ts'
import { siteOf } from '../sources/captures.ts'
import http from 'node:http'
import https from 'node:https'
import { toPng } from '../sources/browser.ts'
import { describeRow } from './evidence.ts'
import { invalidate, log } from '../work.ts'
import { itemType, slugify } from '../../shared/vocab.ts'

/**
 * Source images: after a page is fetched for a row, the agent looks at the pictures on it and
 * keeps the ones that show the row itself. They are saved as PNG under
 * src/data/img/_workshop-sources/<type>/<subtype>/<slug>.png for the operator to vet and feed
 * to their own art tool. Deleting one removes the file and remembers its address, so a later
 * fetch does not bring it back.
 */

export const SOURCE_DIR = '_workshop-sources'
export const sourceRoot = (): string => path.join(paths().img, SOURCE_DIR)

export type ImageCandidate = { src: string; preview: string; alt: string; name: string; where: string }

const WIKI_IMAGES = /^https:\/\/static\.wikia\.nocookie\.net\/borderlands\/images\//
const SKIP_EXT = /\.(svg|gif)(\?|$)/i

/** The wiki's original file for a thumbnail address: everything after /revision/latest goes. */
function wikiOriginal(src: string): string {
  const m = /^(.*?\/revision\/latest)(?:\/[^?]*)?(\?.*)?$/.exec(src)
  return m ? `${m[1]}${m[2] ?? ''}` : src
}

function wikiPreview(original: string): string {
  return original.replace(/\/revision\/latest(\?|$)/, '/revision/latest/scale-to-width-down/300$1')
}

/**
 * The pictures on a page that could show the row: the wiki's own uploads and LootLemon's
 * content images. Logos, icons, element and source-type badges, backgrounds, the item card
 * (kept separately), video thumbnails and tiny images are left out before the agent sees them.
 */
export function imageCandidates(html: string, pageUrl: string): ImageCandidate[] {
  const site = siteOf(pageUrl)
  if (site === 'other') return []
  const out = new Map<string, ImageCandidate>()
  for (const img of parse(html).querySelectorAll('img')) {
    const raw = [img.getAttribute('data-src'), img.getAttribute('src')].find((s) => s && !s.startsWith('data:')) ?? ''
    if (!raw || SKIP_EXT.test(raw)) continue
    if (img.getAttribute('data-video-name')) continue
    const w = Number(img.getAttribute('width') ?? 0)
    const h = Number(img.getAttribute('height') ?? 0)
    if (w && h && w < 64 && h < 64) continue
    let src: string
    try {
      src = new URL(raw, pageUrl).toString()
    } catch {
      continue
    }
    const where = img.closest('.portable-infobox, aside') ? 'infobox' : img.closest('figure, .thumb, .gallery, .wikia-gallery') ? 'gallery or figure' : (img.getAttribute('class') ?? '').trim() || 'page'
    let cand: ImageCandidate | null = null
    if (site === 'wiki') {
      if (!WIKI_IMAGES.test(src)) continue
      const original = wikiOriginal(src)
      const name = decodeURIComponent(/\/images\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/.exec(original)?.[1] ?? '')
      cand = { src: original, preview: wikiPreview(original), alt: img.getAttribute('data-image-name') ?? img.getAttribute('alt') ?? '', name, where }
    } else {
      const u = new URL(src)
      if (u.hostname !== 'img.lootlemon.com' || !u.pathname.startsWith('/dynamic/')) continue
      if (/\/(elements|source-types|cards|manufacturers|rarities)\//.test(u.pathname) || img.getAttribute('id') === 'item-card') continue
      cand = { src, preview: src, alt: img.getAttribute('alt') ?? '', name: u.pathname.split('/').slice(-3).join('/'), where }
    }
    if (cand && !out.has(cand.src)) out.set(cand.src, cand)
  }
  return [...out.values()].slice(0, 24)
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

const GROUP_FOLDER: Record<string, string> = { enemy: 'enemies', location: 'locations', mission: 'missions', character: 'characters', skill: 'skills', manufacturer: 'manufacturers', base: 'base' }

/** The folder a row's images go in, such as weapons/smg or enemies/bandit. */
export function folderFor(row: Pick<Row, 'group' | 'subtype' | 'characterId' | 'family'>): string {
  const top = itemType(row.group)?.folder ?? GROUP_FOLDER[row.group] ?? slugify(row.group)
  const sub = groupKey(row).split('/')[1]
  return sub && sub !== '-' ? `${top}/${slugify(sub)}` : top
}

/** The first free name: slug.png, then slug-2.png and so on. */
function freeName(dir: string, slug: string): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${slug}.png` : `${slug}-${n}.png`
    if (!fs.existsSync(path.join(dir, name))) return name
  }
}

/**
 * Downloads one image as the page that shows it would: with that page as the referer. The wiki's
 * image host (static.wikia.nocookie.net) answers a request with no referer with a Cloudflare
 * block page. It also blocks Node's fetch even with a referer (fetch adds sec-fetch and
 * accept-language headers Cloudflare flags), so this is a plain https request.
 */
function get(url: string, headers: Record<string, string>, hops = 5): Promise<{ status: number; type: string; server: string; bytes: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = (url.startsWith('http:') ? http : https).get(url, { headers, timeout: 30_000 }, (res) => {
      const status = res.statusCode ?? 0
      if (status >= 300 && status < 400 && res.headers.location && hops > 0) {
        res.resume()
        resolve(get(new URL(res.headers.location, url).toString(), headers, hops - 1))
        return
      }
      const chunks: Buffer[] = []
      res.on('data', (d: Buffer) => chunks.push(d))
      res.on('end', () => resolve({ status, type: String(res.headers['content-type'] ?? ''), server: String(res.headers.server ?? ''), bytes: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('timed out after 30 seconds')))
    req.on('error', reject)
  })
}

let download: (url: string, referer: string) => Promise<{ bytes: Buffer; mime: string }> = async (url, referer) => {
  const res = await get(url, { 'user-agent': 'Mozilla/5.0 (Macintosh) ClaptrapediaWorkshop', accept: 'image/avif,image/webp,image/png,image/*', referer })
  const mime = res.type.split(';')[0]!.trim()
  if (res.status < 200 || res.status >= 300 || !mime.startsWith('image/')) {
    throw new Blocked(res.status === 403 && /cloudflare/i.test(res.server) ? 'the site refuses automated image downloads (a Cloudflare check)' : `HTTP ${res.status} ${mime || 'no type'}`)
  }
  return { bytes: res.bytes, mime }
}
/** Tests replace the download so they do not touch the network. */
export function setImageDownload(fn: typeof download): void {
  download = fn
}

class Blocked extends Error {}

async function pngOf(url: string, pageUrl: string): Promise<{ png: Buffer; width: number; height: number }> {
  const { bytes, mime } = await download(url, pageUrl)
  if (mime === 'image/png') {
    // A PNG is kept byte for byte; its size is in the IHDR chunk.
    return { png: bytes, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
  return toPng(bytes, mime)
}

/* ------------------------------------------------------------------ */
/* Records                                                             */
/* ------------------------------------------------------------------ */

type ImageRow = { id: number; candidate_id: string; page_url: string; src: string; alt: string | null; verdict: 'kept' | 'passed' | 'deleted'; why: string | null; model: string | null; file: string | null; hash: string | null; width: number | null; height: number | null; error: string | null; added_at: string }

export type SourceImage = { id: number; pageUrl: string; src: string; alt: string | null; why: string | null; model: string | null; url: string | null; file: string | null; width: number | null; height: number | null; error: string | null }

/** The images kept for a row: saved ones with their file, and ones picked but not downloaded. */
export function sourceImages(candidateId: string): SourceImage[] {
  return all<ImageRow>(`SELECT * FROM source_images WHERE candidate_id = ? AND verdict = 'kept' ORDER BY id`, candidateId).map((r) => {
    const onDisk = r.file && fs.existsSync(path.join(sourceRoot(), r.file))
    return {
      id: r.id,
      pageUrl: r.page_url,
      src: r.src,
      alt: r.alt,
      why: r.why,
      model: r.model,
      url: onDisk ? `/img/${SOURCE_DIR}/${r.file}?v=${(r.hash ?? '').slice(0, 8)}` : null,
      file: onDisk ? `${SOURCE_DIR}/${r.file}` : null,
      width: r.width,
      height: r.height,
      error: onDisk ? null : (r.error ?? (r.file ? 'The file is no longer on disk.' : null)),
    }
  })
}

/** The trash can: the file goes from disk, the record stays as deleted so the image is not fetched again. */
export function deleteSourceImage(id: number): { candidateId: string; file: string | null } {
  const r = one<ImageRow>('SELECT * FROM source_images WHERE id = ?', id)
  if (!r) throw new Error(`There is no source image ${id}.`)
  if (r.file) fs.rmSync(path.join(sourceRoot(), r.file), { force: true })
  run(`UPDATE source_images SET verdict = 'deleted', file = NULL, hash = NULL, error = NULL WHERE id = ?`, id)
  return { candidateId: r.candidate_id, file: r.file }
}

/** Reset app: every saved source image goes; the folder and its README stay. */
export function clearSourceImageFiles(): void {
  const root = sourceRoot()
  if (!fs.existsSync(root)) return
  for (const entry of fs.readdirSync(root)) if (entry !== 'README.md') fs.rmSync(path.join(root, entry), { recursive: true, force: true })
}

/* ------------------------------------------------------------------ */
/* Picking                                                             */
/* ------------------------------------------------------------------ */

type Reply = { keep: { n: number; why: string }[] }

function validate(value: unknown): Reply {
  const v = value as Reply
  if (!v || !Array.isArray(v.keep)) throw new Error('Expected {"keep": [...]}')
  for (const k of v.keep) if (typeof k?.n !== 'number') throw new Error('Each kept image needs its number n')
  return v
}

export function pickPrompt(row: Row, pageUrl: string, cands: (ImageCandidate & { file: string | null })[]): string {
  return `You are choosing source pictures for one entry of Claptrapedia, a Borderlands 1 catalogue. The operator will use them as reference to draw their own artwork of this entry, so they need pictures that show THIS entry itself.

${describeRow(row)}

The pictures below come from ${pageUrl}. Each has a number, its file name, its alt text and where it sits on the page. ${cands.some((c) => c.file) ? 'Open each image file listed to look at it.' : ''}

Keep a picture only when it shows this entry itself:
- an item: the item's own picture or render, from any angle;
- an enemy or character: that creature or person, in a render, artwork or clear screenshot;
- a place: a view of that place (a map of it counts);
- a mission: a picture of its giver, target or place only when nothing better is there.
Leave out pictures of other items, other enemies or other places (pages list related things), item cards with stats, icons, logos, badges, backgrounds, chests, banners and anything you are not fairly sure shows this entry. When an image could not be loaded, judge from its file name, alt text and place on the page; a picture in the infobox named after this entry is usually it.
Keeping nothing is a fine answer.

PICTURES
${cands.map((c, i) => `${i + 1}. ${c.file ? `file ${c.file}` : '(could not be loaded)'} · name ${c.name || '-'} · alt "${c.alt}" · ${c.where}`).join('\n')}

Reply with JSON only: {"keep": [{"n": 1, "why": "one short line"}]}`
}

/** Downloads one kept picture that has no file yet. True when it is saved now; a failure is written as its error. */
async function downloadKept(row: Row, r: ImageRow): Promise<boolean> {
  try {
    const got = await pngOf(r.src, r.page_url)
    const folder = folderFor(row)
    const dir = path.join(sourceRoot(), folder)
    fs.mkdirSync(dir, { recursive: true })
    const name = freeName(dir, slugify(row.name) || 'image')
    fs.writeFileSync(path.join(dir, name), got.png)
    run(`UPDATE source_images SET file = ?, hash = ?, width = ?, height = ?, error = NULL WHERE id = ?`, `${folder}/${name}`, crypto.createHash('sha256').update(got.png).digest('hex'), got.width, got.height, r.id)
    return true
  } catch (e) {
    run(`UPDATE source_images SET error = ? WHERE id = ?`, `Not downloaded: ${(e as Error).message}.`, r.id)
    return false
  }
}

/** Downloads the kept pictures of a row on one page that have no file yet. Returns how many now have one. */
async function retryPending(row: Row, candidateId: string, pageUrl: string): Promise<number> {
  const pending = all<ImageRow>(`SELECT * FROM source_images WHERE candidate_id = ? AND page_url = ? AND verdict = 'kept' AND file IS NULL`, candidateId, pageUrl)
  let saved = 0
  for (const r of pending) if (await downloadKept(row, r)) saved++
  return saved
}

export type DeletedImage = { id: number; pageUrl: string; src: string; alt: string | null; why: string | null }

/** Pictures the operator deleted from a row. They are not asked about again unless restored. */
export function deletedSourceImages(candidateId: string): DeletedImage[] {
  return all<ImageRow>(`SELECT * FROM source_images WHERE candidate_id = ? AND verdict = 'deleted' ORDER BY id`, candidateId).map((r) => ({ id: r.id, pageUrl: r.page_url, src: r.src, alt: r.alt, why: r.why }))
}

/** Restore: a deleted picture is kept again and downloaded straight away. */
export async function restoreSourceImage(id: number): Promise<{ candidateId: string; saved: boolean; error: string | null }> {
  const r = one<ImageRow>('SELECT * FROM source_images WHERE id = ?', id)
  if (!r) throw new Error(`There is no source image ${id}.`)
  const row = findRow(r.candidate_id)
  if (!row) throw new Error(`There is no candidate ${r.candidate_id}.`)
  run(`UPDATE source_images SET verdict = 'kept', file = NULL, hash = NULL, error = NULL WHERE id = ?`, id)
  const saved = await downloadKept(row, { ...r, verdict: 'kept', file: null })
  return { candidateId: r.candidate_id, saved, error: saved ? null : (one<{ error: string | null }>('SELECT error FROM source_images WHERE id = ?', id)?.error ?? null) }
}

export type PickResult = { kept: number; pending: number; passed: number; checked: number }

/** Looks at the pictures on one captured page for one row, and saves the ones that show it. */
export async function pickImages(candidateId: string, pageUrl: string): Promise<PickResult> {
  const row = findRow(candidateId)
  const html = one<{ html: string | null }>('SELECT html FROM captures WHERE url = ?', pageUrl)?.html
  const out: PickResult = { kept: 0, pending: 0, passed: 0, checked: 0 }
  if (!row || !html) return out
  // Pictures kept earlier that did not download (a block, a timeout) are tried again first.
  out.kept += await retryPending(row, candidateId, pageUrl)
  const judged = new Set(all<{ src: string }>('SELECT src FROM source_images WHERE candidate_id = ?', candidateId).map((r) => r.src))
  const cands = imageCandidates(html, pageUrl).filter((c) => !judged.has(c.src))
  if (!cands.length) return out
  out.checked = cands.length

  // Previews the agent can open: PNG files in a scratch folder.
  const scratch = path.join(paths().tmp, 'image-previews', crypto.randomBytes(6).toString('hex'))
  fs.mkdirSync(scratch, { recursive: true })
  try {
    const withFiles = await Promise.all(
      cands.map(async (c, i) => {
        try {
          const { png } = await pngOf(c.preview, pageUrl)
          const file = path.join(scratch, `${i + 1}.png`)
          fs.writeFileSync(file, png)
          return { ...c, file }
        } catch {
          return { ...c, file: null }
        }
      }),
    )
    const result = await runAgentJson({ prompt: pickPrompt(row, pageUrl, withFiles), step: `choosing the ${row.name} source images`, candidateId, images: withFiles.flatMap((c) => (c.file ? [c.file] : [])) }, validate)
    const keep = new Map(result.value.keep.filter((k) => k.n >= 1 && k.n <= cands.length).map((k) => [k.n - 1, k.why]))
    const folder = folderFor(row)
    const dir = path.join(sourceRoot(), folder)
    for (const [i, c] of cands.entries()) {
      if (!keep.has(i)) {
        run(`INSERT OR IGNORE INTO source_images (candidate_id, page_url, src, alt, verdict, why, model, added_at) VALUES (?, ?, ?, ?, 'passed', NULL, ?, ?)`, candidateId, pageUrl, c.src, c.alt, result.model, now())
        out.passed++
        continue
      }
      let file: string | null = null
      let hash: string | null = null
      let size: { width: number; height: number } | null = null
      let error: string | null = null
      try {
        const got = await pngOf(c.src, pageUrl)
        fs.mkdirSync(dir, { recursive: true })
        const name = freeName(dir, slugify(row.name) || 'image')
        fs.writeFileSync(path.join(dir, name), got.png)
        file = `${folder}/${name}`
        hash = crypto.createHash('sha256').update(got.png).digest('hex')
        size = { width: got.width, height: got.height }
        out.kept++
      } catch (e) {
        error = `Not downloaded: ${(e as Error).message}.`
        out.pending++
      }
      run(
        `INSERT OR IGNORE INTO source_images (candidate_id, page_url, src, alt, verdict, why, model, file, hash, width, height, error, added_at) VALUES (?, ?, ?, ?, 'kept', ?, ?, ?, ?, ?, ?, ?, ?)`,
        candidateId, pageUrl, c.src, c.alt, keep.get(i) ?? null, result.model, file, hash, size?.width ?? null, size?.height ?? null, error, now(),
      )
    }
    return out
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

/** pickImages with its log line. A failure is a warning: the fetch itself stands. */
export async function pickWithReport(candidateId: string, pageUrl: string, name: string): Promise<PickResult | null> {
  try {
    const r = await pickImages(candidateId, pageUrl)
    if (r.checked || r.kept) {
      const bits = [`${r.kept} saved`, r.pending ? `${r.pending} picked but not downloaded` : '', `${r.passed} left out`].filter(Boolean).join(', ')
      log({ level: r.pending ? 'warning' : 'success', action: 'images', candidate_id: candidateId, message: `${name} · source images from ${siteOf(pageUrl) === 'wiki' ? 'the wiki' : 'LootLemon'}: ${bits}.` })
      invalidate('sources', 'candidate')
    }
    return r
  } catch (error) {
    log({ level: 'warning', action: 'images', candidate_id: candidateId, message: `${name} · the source images on ${pageUrl} were not chosen. ${(error as Error).message}`, detail: (error as Error).stack })
    return null
  }
}
