import { paths } from '../config.ts'
import { all, getDb, metaGet, metaSet, one, tx } from '../store/db.ts'
import { chunkFiles, readChunk, str } from './read.ts'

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
 * Lower rarities are left out: the item page only marks these two.
 */

export type TopRarity = 'legendary' | 'pearlescent'

type Loose = Record<string, unknown>

const LEGENDARY = /Rarity6_Legendary$/
const PEARL_COLLECTIONS = 'dlc3_gd_customweapons.pearlescent_partcollections.'
const UNIQUE_PARTS = 'dlc3_gd_weap_uniqueparts.'
/** Raised when the scan's rules change, so a store scanned by older rules is scanned again at startup. */
const SCAN_VERSION = '2'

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

export function scanTopRarities(root: string): Map<string, TopRarity> {
  const out = new Map<string, TopRarity>()
  const titleLists = new Map<string, string[]>()
  const pearlParts = new Set<string>()
  const namedByLegendaryPart = new Set<string>()
  const typeDefaults = new Set<string>()
  for (const file of chunkFiles(root)) {
    for (const row of readChunk(root, file)) {
      if (str(row.record_type) !== 'object') continue
      const key = str(row.path).toLowerCase()
      const props = (row.properties ?? {}) as Loose
      const legendary = LEGENDARY.test(rarityRef(props))
      if (legendary) out.set(key, 'legendary')
      if (props.TitleList) {
        const titles = refsIn(props.TitleList).map((r) => r.toLowerCase())
        titleLists.set(key, titles)
        if (str(row.class).endsWith('TypeDefinition')) for (const t of titles) typeDefaults.add(t)
        else if (legendary) for (const t of titles) namedByLegendaryPart.add(t)
      }
      if (key.startsWith(PEARL_COLLECTIONS)) for (const r of refsIn(props)) if (r.toLowerCase().startsWith(UNIQUE_PARTS)) pearlParts.add(r.toLowerCase())
    }
  }
  for (const title of namedByLegendaryPart) if (!typeDefaults.has(title)) out.set(title, 'legendary')
  for (const part of pearlParts) for (const title of titleLists.get(part) ?? []) if (out.get(title) === 'legendary') out.set(title, 'pearlescent')
  return out
}

/** Stores the scan for the installed extract. */
export function storeTopRarities(root: string): number {
  const found = scanTopRarities(root)
  tx(() => {
    const db = getDb()
    db.exec('DELETE FROM extract_rarities')
    const insert = db.prepare('INSERT INTO extract_rarities (path_key, rarity) VALUES (?, ?)')
    for (const [key, rarity] of found) insert.run(key, rarity)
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
