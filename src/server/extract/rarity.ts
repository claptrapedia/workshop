import { paths } from '../config.ts'
import { all, getDb, metaGet, metaSet, one, tx } from '../store/db.ts'
import { chunkFiles, readChunk, str } from './read.ts'
import { bandOf, keepForRanges, rarityIds, scanRarityRanges, type Obj, type Range, type RarityId } from './rarity-range.ts'

/**
 * The top rarities the game files state outright, by asset path:
 * - legendary: the object's own Rarity is a `...Rarity6_Legendary` attribute. Most legendary
 *   weapon titles (TitleM_Maliwan1_Firehawk) and a few unique shields carry it. Some titles are
 *   marked Common and the legendary rarity sits on the special part that names them instead:
 *   the Draco's accessory, the Onslaught's barrel, the Gearbox guns' materials. A title a
 *   legendary part names is legendary too, unless a weapon type uses it as its default name
 *   (Cannon, named by every Eridian cannon as well as the Mega Cannon's barrel).
 * - pearlescent: a legendary title that one of DLC3's own unique parts names in its TitleList,
 *   where that part is in a `Pearlescent_PartCollections` collection. The collections also list
 *   shared parts (accessories, sights) whose titles are the plain ones, so only the unique
 *   parts count, and the title must carry the legendary rarity itself.
 * - either, from the rarity range (rarity-range.ts): a name whose lowest possible rarity level is
 *   already in the legendary or pearlescent band. The Rose, Ironclad and Omega shields carry the
 *   legendary marker but their parts always add up past 100, so they are pearlescent.
 * The badge only marks these two. The full range of every name is stored as well, for drafts.
 */

export type TopRarity = 'legendary' | 'pearlescent'

type Loose = Record<string, unknown>

const LEGENDARY = /Rarity6_Legendary$/
const PEARL_COLLECTIONS = 'dlc3_gd_customweapons.pearlescent_partcollections.'
const UNIQUE_PARTS = 'dlc3_gd_weap_uniqueparts.'
/** Raised when the scan's rules change, so a store scanned by older rules is scanned again at startup. */
const SCAN_VERSION = '3'

function refsIn(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) for (const v of value) refsIn(v, out)
  else if (value && typeof value === 'object') {
    const ref = (value as Loose).$ref
    if (typeof ref === 'string') out.push(ref)
    for (const v of Object.values(value as Loose)) refsIn(v, out)
  }
  return out
}

function rarityRef(props: Loose): string {
  const rarity = props.Rarity as Loose | undefined
  const base = (rarity?.fields as Loose | undefined)?.BaseValueAttribute as Loose | undefined
  return str(base?.$ref)
}

export type Scan = { top: Map<string, TopRarity>; ranges: Map<string, Range & { byStats: boolean }> }

export function scanRarities(root: string): Scan {
  const out = new Map<string, TopRarity>()
  const titleLists = new Map<string, string[]>()
  const pearlParts = new Set<string>()
  const namedByLegendaryPart = new Set<string>()
  const typeDefaults = new Set<string>()
  const objs = new Map<string, Obj>()
  for (const file of chunkFiles(root)) {
    for (const row of readChunk(root, file)) {
      if (str(row.record_type) !== 'object') continue
      const key = str(row.path).toLowerCase()
      const props = (row.properties ?? {}) as Loose
      const cls = str(row.class)
      if (keepForRanges(cls, key)) objs.set(key, { path: str(row.path), cls, props })
      const legendary = LEGENDARY.test(rarityRef(props))
      if (legendary) out.set(key, 'legendary')
      if (props.TitleList) {
        const titles = refsIn(props.TitleList).map((r) => r.toLowerCase())
        titleLists.set(key, titles)
        if (cls.endsWith('TypeDefinition')) for (const t of titles) typeDefaults.add(t)
        else if (legendary) for (const t of titles) namedByLegendaryPart.add(t)
      }
      if (key.startsWith(PEARL_COLLECTIONS)) for (const r of refsIn(props)) if (r.toLowerCase().startsWith(UNIQUE_PARTS)) pearlParts.add(r.toLowerCase())
    }
  }
  for (const title of namedByLegendaryPart) if (!typeDefaults.has(title)) out.set(title, 'legendary')
  for (const part of pearlParts) for (const title of titleLists.get(part) ?? []) if (out.get(title) === 'legendary') out.set(title, 'pearlescent')
  const ranges = scanRarityRanges(objs)
  for (const [title, r] of ranges) {
    const low = bandOf(r.min)
    if (low === 'pearlescent' || (low === 'legendary' && !out.has(title))) out.set(title, low)
  }
  return { top: out, ranges }
}

export function scanTopRarities(root: string): Map<string, TopRarity> {
  return scanRarities(root).top
}

/** Stores the scan for the installed extract. */
export function storeTopRarities(root: string): number {
  const { top: found, ranges } = scanRarities(root)
  tx(() => {
    const db = getDb()
    db.exec('DELETE FROM extract_rarities')
    db.exec('DELETE FROM extract_rarity_ranges')
    const insert = db.prepare('INSERT INTO extract_rarities (path_key, rarity) VALUES (?, ?)')
    for (const [key, rarity] of found) insert.run(key, rarity)
    const range = db.prepare('INSERT INTO extract_rarity_ranges (path_key, min_level, max_level, by_stats) VALUES (?, ?, ?, ?)')
    for (const [key, r] of ranges) range.run(key, r.min, r.max, r.byStats ? 1 : 0)
  })
  metaSet('extract_rarities', SCAN_VERSION)
  return found.size
}

/** A store indexed before the scan existed, or scanned by older rules, gets it once from the extract already in it. */
export function ensureTopRarities(): void {
  if (metaGet('extract_rarities') === SCAN_VERSION) return
  try {
    storeTopRarities(paths().extract)
  } catch {
    /* no extract installed yet; the import fills it */
  }
}

export function topRarityOf(pathKey: string): TopRarity | null {
  return (one<{ rarity: TopRarity }>('SELECT rarity FROM extract_rarities WHERE path_key = ?', pathKey.toLowerCase())?.rarity) ?? null
}

export function topRarityCount(): number {
  return all<{ n: number }>('SELECT COUNT(*) AS n FROM extract_rarities')[0]?.n ?? 0
}

export type GameRarity = Range & { byStats: boolean; rarities: RarityId[] }

/** The rarities the game's parts allow for a name, by asset path, or null when the scan has no range for it. */
export function gameRarityOf(pathKey: string): GameRarity | null {
  const r = one<{ min_level: number; max_level: number; by_stats: number }>('SELECT min_level, max_level, by_stats FROM extract_rarity_ranges WHERE path_key = ?', pathKey.toLowerCase())
  if (!r) return null
  const range = { min: r.min_level, max: r.max_level }
  const rarities = rarityIds(range)
  return rarities.length ? { ...range, byStats: r.by_stats === 1, rarities } : null
}
