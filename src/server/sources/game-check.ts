/**
 * Which game a page is about. Find pages keeps only Borderlands 1 pages (the base game, Game of
 * the Year, Enhanced, and its four DLCs). The wiki tells by its categories: a Borderlands 1 page
 * is in "Appears in Borderlands", "Borderlands characters", "Weapons in Borderlands" or a BL1
 * DLC category; a Borderlands 2 page is in "Borderlands 2 characters", "Appears in Captain
 * Scarlett and Her Pirate's Booty" and so on. LootLemon says it in the address (-bl2) or the
 * page title ("Bone Head • BL1 – Unique Enemy").
 */

const BL1_DLC = /Zombie Island of Dr\.? Ned|Mad Moxxi'?s Underdome Riot|Secret Armory of General Knoxx|Claptrap'?s New Robot Revolution/i

const OTHER_GAMES: [RegExp, string][] = [
  [/Borderlands\s*2|Captain Scarlett|Mr\.? Torgue|Hammerlock|Assault on Dragon Keep|Commander Lilith|Fight for Sanctuary|Headhunter/i, 'Borderlands 2'],
  [/Borderlands\s*3|Moxxi'?s Heist|Guns, Love,? and Tentacles|Bounty of Blood|Psycho Krieg|Director'?s Cut|Designer'?s Cut/i, 'Borderlands 3'],
  [/Borderlands\s*4/i, 'Borderlands 4'],
  [/Pre-?Sequel|Claptastic Voyage|Holodome/i, 'Borderlands: The Pre-Sequel'],
  [/Wonderlands|Tiny Tina/i, "Tiny Tina's games"],
  [/Tales from the Borderlands|New Tales/i, 'Tales from the Borderlands'],
  [/Borderlands Legends/i, 'Borderlands Legends'],
]

/** A category naming Borderlands 1: "Borderlands" not followed by a number, a colon or "Legends", or a BL1 DLC. */
function isBl1(category: string): boolean {
  if (BL1_DLC.test(category)) return true
  return /\bBorderlands\b(?!\s*(\d|:|Legends|-?\s*The Pre))/i.test(category) && !/Tales from the Borderlands/i.test(category)
}

/** True when any category names Borderlands 1 or one of its DLCs. */
export function namesBl1(categories: string[]): boolean {
  return categories.map((c) => c.replace(/^Category:/, '')).filter((c) => !HOUSEKEEPING.test(c)).some(isBl1)
}

export type GameVerdict = { ok: true } | { ok: false; why: string }

/** Wiki categories: kept when any names Borderlands 1, refused when the only games named are others. Unknown is kept. */
/** Wiki housekeeping, not what the page is about: "Borderlands 4 Articles Under Construction" sits on the all-games Jakobs page. */
const HOUSEKEEPING = /under construction|stubs?\b|cleanup|needs? (images?|citations?|work)|pages using|candidates for|to be (merged|deleted)|spoilers/i

export function wikiGame(categories: string[]): GameVerdict {
  const cats = categories.map((c) => c.replace(/^Category:/, '')).filter((c) => !HOUSEKEEPING.test(c))
  if (cats.some(isBl1)) return { ok: true }
  const others = [...new Set(cats.flatMap((c) => OTHER_GAMES.filter(([re]) => re.test(c)).map(([, game]) => game)))]
  if (!others.length) return { ok: true }
  return { ok: false, why: `a ${others.join(' / ')} page, not Borderlands 1 (wiki categories: ${cats.filter((c) => OTHER_GAMES.some(([re]) => re.test(c))).slice(0, 3).join(', ')})` }
}

const LL_SUFFIX: Record<string, string> = { bl2: 'Borderlands 2', bl3: 'Borderlands 3', bl4: 'Borderlands 4', tps: 'Borderlands: The Pre-Sequel', ttw: "Tiny Tina's Wonderlands", wl: "Tiny Tina's Wonderlands" }

/** LootLemon: the address suffix, then the page title's game tag. Unknown is kept. */
export function lootlemonGame(url: string, title: string | null): GameVerdict {
  const suffix = /-(bl\d|tps|ttw|wl)\/?$/i.exec(new URL(url).pathname)?.[1]?.toLowerCase()
  if (suffix && suffix !== 'bl1') return { ok: false, why: `a ${LL_SUFFIX[suffix] ?? suffix.toUpperCase()} page, not Borderlands 1 (the address ends in -${suffix})` }
  const tag = title ? /•\s*(BL\d|TPS|TTW|WL)\b/i.exec(title)?.[1]?.toLowerCase() : undefined
  if (tag && tag !== 'bl1') return { ok: false, why: `a ${LL_SUFFIX[tag] ?? tag.toUpperCase()} page, not Borderlands 1 (its title: ${title!.trim()})` }
  return { ok: true }
}
