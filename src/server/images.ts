import fs from 'node:fs'
import path from 'node:path'
import { paths } from './config.ts'
import { GAME_ID, itemType, slugify } from '../shared/vocab.ts'

/**
 * Card art lives in src/data/img, outside the store. The folder is read once and again
 * on Refresh images, without a restart and without touching a run.
 */

let files: Set<string> | null = null
let loadedAt = ''

function walk(dir: string, base: string, out: Set<string>): void {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    // Source images are reference pictures for the operator's art tool, never a row's card art.
    if (!base && entry.name === '_workshop-sources') continue
    const full = path.join(dir, entry.name)
    const rel = path.posix.join(base, entry.name)
    if (entry.isDirectory()) walk(full, rel, out)
    else if (/\.(png|jpe?g|webp)$/i.test(entry.name)) out.add(rel)
  }
}

export function refreshImages(): { count: number; at: string } {
  const next = new Set<string>()
  walk(paths().img, '', next)
  files = next
  loadedAt = new Date().toISOString()
  return { count: next.size, at: loadedAt }
}

export function imageFiles(): Set<string> {
  if (!files) refreshImages()
  return files!
}

export function imageList(): string[] {
  return [...imageFiles()].sort()
}

export function imageExists(rel: string): boolean {
  return imageFiles().has(rel)
}

type ImageInput = { itemType: string | null; name: string; characterId: string | null; group?: string; family?: string | null }

/**
 * The path the bucket and the slug point at, such as borderlands/weapons/hellfire.png. An enemy
 * keeps its family folder: borderlands/enemies/bandits/bone-head.png. No family, no path.
 */
export function expectedImage(input: ImageInput): string | null {
  if (input.group === 'enemy') return input.family ? `${GAME_ID}/enemies/${slugify(input.family)}/${slugify(input.name)}.png` : null
  const type = itemType(input.itemType)
  if (!type) return null
  if (type.id === 'artifact') {
    if (!input.characterId) return null
    return `${GAME_ID}/${type.folder}/${input.characterId}-${slugify(input.name)}.png`
  }
  return `${GAME_ID}/${type.folder}/${slugify(input.name)}.png`
}

/** The image a row shows: the operator's choice, else the file that matches the bucket and the slug. */
export function matchImage(input: ImageInput & { chosen: string | null }): string | null {
  if (input.chosen) return imageExists(input.chosen) ? input.chosen : null
  const expected = expectedImage(input)
  if (!expected) return null
  if (imageExists(expected)) return expected
  for (const ext of ['jpg', 'jpeg', 'webp']) {
    const alt = expected.replace(/\.png$/, `.${ext}`)
    if (imageExists(alt)) return alt
  }
  return null
}

export function imagePathOnDisk(rel: string): string | null {
  const full = path.resolve(paths().img, rel)
  if (!full.startsWith(path.resolve(paths().img) + path.sep)) return null
  return fs.existsSync(full) ? full : null
}

/**
 * The site serves every card as WebP, converted at export. The catalogue stores that path:
 * borderlands/weapons/hellfire.png in src/data/img is borderlands/weapons/hellfire.webp there.
 */
export function siteImagePath(rel: string): string {
  return rel.replace(/\.(png|jpe?g|webp)$/i, '') + '.webp'
}

/** The workshop file behind a path: itself, or the same name as PNG, JPEG or WebP (a site path names the .webp). */
export function imageSourceOnDisk(rel: string): string | null {
  const exact = imagePathOnDisk(rel)
  if (exact) return exact
  const stem = rel.replace(/\.(png|jpe?g|webp)$/i, '')
  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    const found = imagePathOnDisk(`${stem}.${ext}`)
    if (found) return found
  }
  return null
}
