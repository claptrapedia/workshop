import { characterLabel, itemType, subtypeLabel } from './vocab.ts'

/**
 * A short web search for a row, for the operator to judge by eye whether the thing exists:
 * the name in quotes, the game, and what kind of thing it is. "Mortar" Borderlands 1 rocket launcher.
 */

type Searchable = { name: string; extractName?: string; group: string; itemType: string | null; subtype: string | null; characterId: string | null }

const GROUP_WORDS: Record<string, string> = { enemy: 'enemy', location: 'location', mission: 'mission', character: 'character', skill: 'skill', manufacturer: 'manufacturer', map: 'map' }

/** What the row is, in the words a page about it would use. */
export function kindWords(row: Searchable): string {
  const type = itemType(row.itemType ?? row.group)
  if (type) {
    const sub = row.subtype ? subtypeLabel(type.id, row.subtype).toLowerCase() : ''
    if (type.id === 'weapon') return sub || 'weapon'
    if (type.id === 'shield') return sub ? `${sub} shield` : 'shield'
    if (type.id === 'grenade-mod') return sub ? `${sub} grenade mod` : 'grenade mod'
    const who = row.characterId ? `${characterLabel(row.characterId)} ` : ''
    return `${who}${type.label.toLowerCase()}`
  }
  return GROUP_WORDS[row.group] ?? ''
}

export function searchText(row: Searchable): string {
  return [`"${row.name.trim()}"`, 'Borderlands 1', kindWords(row)].filter(Boolean).join(' ')
}

export type SearchLink = { label: string; hint: string; url: string }

const google = (q: string, extra = '') => `https://www.google.com/search?q=${encodeURIComponent(q)}${extra}`

/** The main search, then narrower ones: the wiki, LootLemon, pictures, and the name the game files use. */
export function searchLinks(row: Searchable): { text: string; url: string; more: SearchLink[] } {
  const text = searchText(row)
  const more: SearchLink[] = [
    { label: 'Wiki', hint: 'Only the Borderlands wiki', url: google(`${text} site:borderlands.fandom.com`) },
    { label: 'LootLemon', hint: 'Only LootLemon', url: google(`"${row.name.trim()}" BL1 site:lootlemon.com`) },
    { label: 'Images', hint: 'Google Images, to see what it looks like', url: google(text, '&udm=2') },
  ]
  const extract = row.extractName?.trim()
  if (extract && extract.toLowerCase() !== row.name.trim().toLowerCase()) more.push({ label: 'Extract name', hint: `The name in the game files: "${extract}"`, url: google(`"${extract}" Borderlands 1`) })
  return { text, url: google(text), more }
}
