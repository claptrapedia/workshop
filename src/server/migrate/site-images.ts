import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { env } from '../config.ts'
import { imageSourceOnDisk } from '../images.ts'
import type { RowOp } from '../sql/plan.ts'

/**
 * Card art is supplied as PNG in src/data/img and goes to the site as WebP: each item_images
 * or enemy_images row a migration writes names a .webp under the site's public/img, and Export writes that file.
 * Quality 90 with lossless alpha: about a tenth of the PNG, with no visible difference.
 */

export type SiteImage = { path: string; from: string | null; action: 'converted' | 'copied' | 'unchanged' | 'missing' }

/** The tables whose path column names a card the site serves. */
export const IMAGE_TABLES = new Set(['item_images', 'enemy_images'])

export const WEBP = { quality: 90, alphaQuality: 100, effort: 6 } as const

export async function toWebp(file: string): Promise<Buffer> {
  return sharp(file).webp(WEBP).toBuffer()
}

/** Writes the .webp for every item and enemy card the ops name into the site checkout. */
export async function publishImages(ops: RowOp[]): Promise<SiteImage[]> {
  const out: SiteImage[] = []
  const site = env().siteDir
  const root = site ? path.resolve(site, 'public/img') : null
  for (const op of ops) {
    if (!IMAGE_TABLES.has(op.table) || op.kind === 'delete') continue
    const rel = String(op.values.path)
    const src = imageSourceOnDisk(rel)
    const target = root ? path.resolve(root, rel) : null
    if (!src || !target || !target.startsWith(root + path.sep) || !rel.endsWith('.webp')) {
      out.push({ path: rel, from: src ? path.basename(src) : null, action: 'missing' })
      continue
    }
    const already = src.toLowerCase().endsWith('.webp')
    const bytes = already ? fs.readFileSync(src) : await toWebp(src)
    const from = path.basename(src)
    if (fs.existsSync(target) && fs.readFileSync(target).equals(bytes)) {
      out.push({ path: rel, from, action: 'unchanged' })
      continue
    }
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, bytes)
    out.push({ path: rel, from, action: already ? 'copied' : 'converted' })
  }
  return out
}

/** One line for the log: what reached the site. */
export function imagesSummary(images: SiteImage[]): string {
  const written = images.filter((i) => i.action === 'converted' || i.action === 'copied').length
  const missing = images.filter((i) => i.action === 'missing').length
  const parts = [written ? `${written} card image${written > 1 ? 's' : ''} written to the site as WebP.` : 'No card image needed writing.']
  if (missing) parts.push(`${missing} card image${missing > 1 ? 's' : ''} not found or no site checkout.`)
  return parts.join(' ')
}

export function imagesDetail(images: SiteImage[]): string {
  return images.map((i) => `${i.action}: ${i.path}${i.from ? ` (from ${i.from})` : ''}`).join('\n')
}
