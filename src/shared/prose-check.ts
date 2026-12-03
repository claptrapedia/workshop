import type { Draft } from './draft.ts'

/**
 * Internal game-file names that slipped into a draft's prose. A player never sees these:
 * part ids (body5, mag3, acc2_Atlas_Troll), materials (Material_Maliwan_2), object paths
 * (gd_weap_repeater_pistol.title...), and part numbers written out ("the fifth barrel",
 * "Barrel 4"). The prose should say what the part does or looks like instead.
 * A version number such as v1.3.0 is a player-facing patch and is not flagged.
 */

const PATTERNS: RegExp[] = [
  // Anything joined with an underscore: Material_SandS_3, acc1_Razor, CustomWeap_MachinePistol_VladofRevenge.
  /\b[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+\b/g,
  // A dotted object path: gd_weap_repeater_pistol.title.titlem_maliwan1_firehawk.
  /\b[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_.]*/gi,
  // A part slot with its number: body5, mag3, acc2, barrel 4, sight1.
  /\b(?:body|barrel|grip|stock|sight|mag|magazine|acc|accessory|action|material|mat)\s?\d+\b/gi,
  // A part number written out: the fifth barrel, the first body.
  /\b(?:first|second|third|fourth|fifth|sixth)\s+(?:body|barrel|grip|stock|sight|mag|magazine|accessory|action|material)\b/gi,
]

export function internalNamesIn(text: string | null | undefined): string[] {
  if (!text) return []
  const found = new Set<string>()
  for (const re of PATTERNS) for (const m of text.matchAll(re)) found.add(m[0])
  // A name inside a longer one (the parts of a dotted path) is the same leak.
  return [...found].filter((n) => ![...found].some((o) => o !== n && o.includes(n)))
}

export type InternalNameHit = { field: string; names: string[] }

/** Every prose field of a draft that names an internal game-file name, with the names. */
export function internalNames(draft: Draft): InternalNameHit[] {
  const fields: [string, string | null | undefined][] = [
    ['summary', draft.summary],
    ['description', draft.description],
    ['notes', 'notes' in draft ? draft.notes : null],
  ]
  if (draft.kind === 'base') fields.push(['card_line', draft.card_line])
  if (draft.kind === 'item') {
    for (const f of draft.flavours) for (const k of ['summary', 'description', 'notes'] as const) fields.push([`flavour "${f.quote.slice(0, 32)}" ${k}`, f[k]])
    for (const p of draft.prefixes) fields.push([`prefix ${p.name} summary`, p.summary])
    for (const p of draft.parts) fields.push([`part ${p.part_id} summary`, p.summary])
  }
  return fields.map(([field, text]) => ({ field, names: internalNamesIn(text) })).filter((h) => h.names.length)
}

const TIER = '(common|uncommon|rare|epic|legendary|pearlescent)'
const CLAIMS: RegExp[] = [
  // "appears only at common rarity", "only ever spawns as a common item"
  new RegExp(`\\b(?:only|always|solely|exclusively)\\b[^.;]{0,40}?(?<!non-)\\b${TIER}\\b`, 'gi'),
  // "a common-rarity title", "shown at rare rarity"
  new RegExp(`\\b${TIER}[- ]rarity\\b`, 'gi'),
]

export type RarityClaim = { field: string; phrase: string }

/**
 * Prose that pins an item to one rarity tier its rarities do not match: "appears only at common
 * rarity" on a Common to Epic item. Written before the game-file rarity check, or copied from a page.
 */
export function rarityClaims(draft: Draft): RarityClaim[] {
  if (draft.kind !== 'item') return []
  const rarities = draft.rarities
  const fields: [string, string | null | undefined][] = [['summary', draft.summary], ['description', draft.description], ['notes', draft.notes]]
  for (const f of draft.flavours) for (const k of ['summary', 'description', 'notes'] as const) fields.push([`flavour "${f.quote.slice(0, 32)}" ${k}`, f[k]])
  const out: RarityClaim[] = []
  for (const [field, text] of fields) {
    if (!text) continue
    for (const re of CLAIMS) {
      for (const m of text.matchAll(re)) {
        const tier = m[1]!.toLowerCase()
        if (rarities.length === 1 && rarities[0] === tier) continue
        out.push({ field, phrase: m[0] })
      }
    }
  }
  return out
}
