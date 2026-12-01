import { characterLabel, itemType, subtypeLabel } from './vocab.ts'

/**
 * A short web search for a row, for the operator to judge by eye whether the thing exists:
 * the name in quotes, the game, and what kind of thing it is. "Mortar" Borderlands 1 rocket launcher.
 */

type Searchable = { name: string; extractName?: string; group: string; itemType: string | null; subtype: string | null; characterId: string | null }

const GROUP_WORDS: Record<string, string> = { enemy: 'enemy', location: 'location', mission: 'mission', character: 'character', skill: 'skill', manufacturer: 'manufacturer' }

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

/**
 * Page searches for a row, for the Search web button on every item: Google for the narrow search,
 * then the wiki on Google, the wiki's own page search, LootLemon, and the name the game files use.
 */
export function webSearchLinks(row: Searchable): { text: string; url: string; more: SearchLink[] } {
  const text = searchText(row)
  const name = row.name.trim()
  const more: SearchLink[] = [
    { label: 'Wiki on Google', hint: 'Google, only the Borderlands wiki', url: google(`${text} site:borderlands.fandom.com`) },
    { label: 'Wiki search', hint: `The wiki's own search for "${name}"`, url: `https://borderlands.fandom.com/wiki/Special:Search?${new URLSearchParams({ query: name, scope: 'internal' })}` },
    { label: 'LootLemon', hint: 'Google, only LootLemon', url: google(`"${name}" BL1 site:lootlemon.com`) },
  ]
  const extract = row.extractName?.trim()
  if (extract && extract.toLowerCase() !== name.toLowerCase()) more.push({ label: 'Extract name', hint: `The name in the game files: "${extract}"`, url: google(`"${extract}" Borderlands 1`) })
  return { text, url: google(text), more }
}

/**
 * Picture searches for a row, to find artwork by eye: Google Images for the narrow search, the
 * wiki's own file search (its uploaded pictures), and Google Images limited to the wiki.
 */
export function imageSearchLinks(row: Searchable): { text: string; url: string; more: SearchLink[] } {
  const text = searchText(row)
  const name = row.name.trim()
  return {
    text,
    url: google(text, '&udm=2'),
    more: [
      { label: 'Wiki files', hint: `The wiki's uploaded pictures named like "${name}"`, url: `https://borderlands.fandom.com/wiki/Special:Search?${new URLSearchParams({ query: name, 'ns[0]': '6', scope: 'internal' })}` },
      { label: 'Wiki on Google', hint: 'Google Images, only from the Borderlands wiki', url: google(`"${name}" ${kindWords(row)} site:borderlands.fandom.com`.replace(/\s+/g, ' '), '&udm=2') },
      { label: 'LootLemon', hint: 'Google Images, only from LootLemon', url: google(`"${name}" BL1 site:lootlemon.com`, '&udm=2') },
    ],
  }
}
