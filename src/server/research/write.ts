import { runAgentJson, type AgentResult } from '../agents/run.ts'
import { publishedRow, query, vocab, type Vocab } from '../catalogue/db.ts'
import { schemaForPrompt } from '../catalogue/schema.ts'
import { capturesText, describeRow, gatherEvidence, hasEvidence, type Evidence } from './evidence.ts'
import { getDraft, saveProposal } from './drafts.ts'
import { sha256 } from '../sources/text.ts'
import { getCard, type Card } from '../sources/captures.ts'
import { ensureCard, readCard, rollFromCard } from './card.ts'
import { gameRarityFix } from './game-rarity.ts'
import { GAME_ID, ITEM_TYPE_IDS, ORIGINS, slugify } from '../../shared/vocab.ts'
import { idFor, nameShared } from './ids.ts'
import { emptyRoll, type Draft, type ItemDraft } from '../../shared/draft.ts'
import type { Row } from '../library.ts'

/**
 * Writing a draft is two calls to the selected agent. The first decides the facts from the
 * extract and the captures, at medium effort. The second writes the prose from those facts,
 * the column rules and the current published sentence, at a lower effort on the same agent.
 * The app stores the sentences the agent returns, trimmed. It does not write or assemble one.
 */

export const STYLE = `Write clear, concise, grammatical British English. Every sentence is your own: do not copy or closely paraphrase a sentence from the wiki, LootLemon or a game file. No marketing tone, no second person, no emoji.
Write in the catalogue's own voice. The reader never sees where a fact came from, so never mention a source: no wiki, talk page, LootLemon, website, page, article, card listing, forum, "the evidence" or "the game files", and no "players on ..." or "according to ...". State a settled fact plainly. When a fact is disputed, anecdotal or not confirmed, hedge it in general terms instead, such as "reportedly", "it is said that", "some testing suggests", "players have found" or "this is disputed".
Write for a player, never with an internal game-file name. No part ids (body5, mag3, acc2, barrel 4, sight1, or "the fifth barrel"), no asset or object names (Material_Maliwan_2, acc5_Maliwan_Firehawk, CustomWeap_..., gd_weap_...), and no attribute names: nothing with an underscore or a dotted path. Say what the part does or looks like instead: "its own explosive accessory", "a six-shot magazine", "a standard sight", "the TMP body", "the standard barrel it is based on", "Maliwan's standard finish", "S&S Munitions' top-grade material". A part, prefix or accessory a player sees by name (the Invader sight, the Masher accessory, the Stabilized prefix) keeps that name. A part with nothing worth saying is left out.`

export class NoEvidence extends Error {}

function list(items: { id: string; name: string }[]): string {
  return items.map((i) => `${i.id} (${i.name})`).join(', ')
}

/** Published ids the facts must choose from. */
function vocabFor(row: Row, v: Vocab, typeId: string | null): string {
  const lines = [
    `item types: weapon, shield, grenade-mod, class-mod, artifact`,
    ...['weapon', 'shield', 'grenade-mod'].map((t) => `subtype_id values for a ${t}: ${v.itemSubtypes.filter((s) => s.item_type_id === t).map((s) => `${s.id} (${s.name})`).join(', ')}`),
    `manufacturers: ${list(v.manufacturers)}`,
    `rarities: ${list(v.rarities)}`,
    `elements: ${list(v.elements)}`,
    `dlcs: ${list(v.dlcs)} (null is the base game)`,
    `characters: ${v.characters.map((c) => `${c.id} (${c.name})`).join(', ')}`,
    `world pools: ${list(v.pools)}`,
    `card stats: ${list(v.cardStats)}`,
    `effects: ${list(v.effects)}`,
  ]
  if (typeId) lines.push(`part slots for ${typeId}: ${v.partSlots.filter((s) => s.item_type_id === typeId).map((s) => `${s.id} (${s.name})`).join(', ') || 'none'}`)
  const ch = row.characterId
  if (ch) {
    lines.push(`action skills of ${ch}: ${v.actionSkills.filter((a) => a.character_id === ch).map((a) => `${a.id} (${a.name})`).join(', ')}`)
    if (typeId === 'class-mod') lines.push(`tree skills of ${ch} (id: name, max points): ${v.skills.filter((s) => s.character_id === ch).map((s) => `${s.id}: ${s.name} (${s.points})`).join(', ')}`)
  }
  return lines.join('\n')
}

/* ------------------------------------------------------------------ */
/* Item facts                                                          */
/* ------------------------------------------------------------------ */

type ItemFacts = Omit<ItemDraft, 'kind' | 'id' | 'slug' | 'name' | 'item_type_id' | 'summary' | 'description' | 'notes' | 'references' | 'aliases'> & {
  item_type_id: string
  behaviour: string[]
  quirks: string[]
  flavour_evidence: { quote: string; effect: string | null; aside: string | null }[]
}

const ITEM_TABLES = ['items', 'item_manufacturers', 'item_rarities', 'item_elements', 'item_rolls', 'item_stat_ranges', 'item_skills', 'item_abilities', 'item_flavours', 'prefixes', 'item_tags', 'keywords', 'part_slots', 'parts', 'part_modifiers', 'item_part_slots', 'item_parts', 'drops']

function itemFactsPrompt(row: Row, evidence: Evidence, v: Vocab, published: Record<string, unknown> | null, cards: Card[] = []): string {
  const read = cards.filter((c) => c.reading)
  return `You are preparing one catalogue entry for Claptrapedia, the Borderlands 1 catalogue. Decide the facts only. Do not write any descriptive prose in this step.

ENTITY
${describeRow(row)}

THE CATALOGUE SCHEMA (read the column comments; they are the rules)
${schemaForPrompt(ITEM_TABLES)}

PUBLISHED IDS YOU MAY USE (use these exact ids; do not invent a shared id)
${vocabFor(row, v, row.itemType)}

${published ? `THE CURRENT PUBLISHED ITEM ROW\n${JSON.stringify(published)}\n` : 'There is no published row for this item yet.\n'}
GAME EXTRACT RECORDS (identity, names, parts and balances from the game files; these win over a website unless they are clearly incomplete)
${evidence.extract}

CAPTURED PAGES
${capturesText(evidence)}
${read.length ? `\nTHE ITEM CARD IMAGE (read off the card picture the page shows; this is the item's roll)\n${read.map((c) => `${c.url}: ${JSON.stringify(c.reading)}`).join('\n')}\n` : ''}
RULES
- Use only facts the extract or the captured pages support. Leave a value null or a list empty when the evidence does not support it. Record each conflicting figure, uncertain match or unknown required value in "conflicts".
- item_type_id is ${row.itemType ?? 'the bucket'} unless the evidence clearly shows a different bucket. subtype_id is required for a weapon, a shield and a grenade mod, and null for a class mod or an artifact. character_id is required for a class mod or an artifact and null otherwise. The candidate says subtype ${row.subtype ?? 'unknown'} and character ${row.characterId ?? 'none'}.
- dlc_id is the pack that introduced the item, null for the base game.
- plain is true when a spawn can have no element, including a gun that never has one.
- manufacturers: each brand printed on the item card. A class mod lists every brand on the card. An artifact with no brand has none.
- rarities: each tier the item can spawn as. A unique is one row.
- elements: each element it can roll, with the x1 to x4 tech rating spread when the evidence has it (a fixed x4 is 4 and 4). Never a "none" element. Null multipliers on a shield.
- projectile_min and projectile_max: the xN beside damage on a weapon card, both null when the card shows no xN and on any item that is not a weapon.
- roll: the item card image reading above when there is one: copy its numbers exactly. Otherwise the one card a page shows, at its level. When a page lists several example cards (the wiki talk page often does), choose one complete card, preferring the highest level, and copy its numbers exactly; record the card's model or level in "conflicts" so the operator can see which one. A weapon fills level, damage, accuracy, fire_rate, magazine (null on an Eridian weapon, which recharges and has no magazine); a shield fills level, capacity, recharge_rate (and damage only when the shield itself deals damage); a grenade mod fills level and damage. recharge_delay is null on a Borderlands 1 shield. element_id is the element on that card. projectiles is the xN printed beside damage, null when the card prints none. multiplier is the xN printed on the card's element icon (x4 is 4), null when the card has no element. Fill both whenever the card prints them, even when the item's spread is fixed; this overrides the column comment. Null roll for a class mod or an artifact, or when no page shows a card.
- stat_ranges: the part spread for accuracy, fire-rate and magazine on a weapon, recharge-delay on a shield. Never damage, capacity or recharge-rate.
- skills: a class mod's bonus points to tree skills of its character (skill ids from the list). A card line that is not a skill point goes in abilities, in card order.
- flavours: the quote printed on the card, kind red or white. The quote exactly as printed. self is true when the effect applies to the wielder. red is the special line of a unique or legendary item, at any rarity (a common or uncommon unique has red text too); at most one; a page marks it [red text: …]. white is a line the card prints in white, such as the line a special part or title adds to a generic gun (a Carnage barrel's "Holy crap! It shoots rockets!"); use white only when the evidence or the card shows it in white, never because the item is not legendary.
- prefixes: every prefix the item can roll (not for grenade mods, class mods or artifacts). An element word is not a prefix.
- tags: a search word for this item only when it is not already a keyword. keywords: a search word that should find one existing shared row (effect, element, manufacturer, rarity, family, rank, class, subtype or character). Do not repeat a published keyword. Usually both are empty.
- part_slots and parts: the parts the evidence lists for this item, with each printed modifier line exactly as printed. part_id is a lowercase kebab id for the part (such as body-2 or twisted); a part shared by other items keeps the same id. slot_id from the part slots list. required is true when the item always has that part.
- drops: dedicated sources by name (enemies, locations, missions) and the world pools (ids from the list) the evidence names. There is no drop chance.
- action_skill_id: for an artifact, the action skill the page says it changes. Null otherwise.
- behaviour: short factual notes on how the item works past its card numbers, for the prose writer, each one a fact the evidence states.
- quirks: bugs, quirks or exceptions the evidence states. Say whether each is settled or only reported or disputed, without naming the page it came from. Not a fact already stored in another field (such as the prefix list, the parts, a drop source or a card number). Empty when there is none.
- flavour_evidence: for each flavour quote, what the evidence says the line does in play ("effect") and any aside it states, such as the song or film it references ("aside"). Copy only what the evidence says; null when it says nothing.

Reply with JSON only:
{"item_type_id": "", "subtype_id": null, "character_id": null, "dlc_id": null, "plain": false, "projectile_min": null, "projectile_max": null,
 "manufacturers": [], "rarities": [], "elements": [{"element_id": "", "multiplier_min": null, "multiplier_max": null}], "action_skill_id": null,
 "roll": {"level": null, "damage": null, "accuracy": null, "fire_rate": null, "magazine": null, "capacity": null, "recharge_rate": null, "recharge_delay": null, "element_id": null, "projectiles": null, "multiplier": null},
 "stat_ranges": [{"card_stat_id": "", "value_min": 0, "value_max": 0}], "skills": [{"skill_id": "", "points": 0}], "abilities": [],
 "flavours": [{"kind": "red", "quote": "", "self": false}], "prefixes": [{"name": ""}], "tags": [], "keywords": [{"keyword": "", "target_kind": "effect", "target_id": ""}],
 "part_slots": [{"slot_id": "", "min_count": 1, "max_count": 1}], "parts": [{"slot_id": "", "part_id": "", "name": "", "subtype_id": null, "manufacturer_id": null, "required": false, "modifiers": []}],
 "drops": {"enemies": [{"name": ""}], "locations": [{"name": ""}], "missions": [{"name": ""}], "pools": []},
 "flavour_evidence": [{"quote": "", "effect": null, "aside": null}],
 "behaviour": [], "quirks": [], "conflicts": []}`
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null)
const int = (v: unknown): number | null => {
  const n = num(v)
  return n === null ? null : Math.round(n)
}
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

/**
 * The extract's origin is an extracted fact. A website does not override it: when a page names
 * a different pack, the extract wins and the disagreement is listed for the operator.
 */
export function originDlc(row: Pick<Row, 'origin'>, proposed: string | null, conflicts: string[]): string | null {
  // A row added by hand has no extract to say otherwise: the pages decide.
  if (row.origin === 'manual') return proposed
  const fromExtract = ORIGINS[row.origin ?? '']?.dlcId ?? null
  if (proposed !== fromExtract) {
    conflicts.push(`A page suggests ${proposed ? `DLC ${proposed}` : 'the base game'}, but the extract places this in ${fromExtract ? `DLC ${fromExtract}` : 'the base game'}. The extract wins until you accept the page.`)
  }
  return fromExtract
}

/** Keeps the facts inside the published vocabulary. An unknown id is dropped and recorded as a conflict. */
export function cleanItemFacts(raw: Record<string, unknown>, row: Row, v: Vocab): ItemFacts {
  const conflicts = arr<string>(raw.conflicts).filter((c) => typeof c === 'string')
  const known = (kind: string, id: unknown, ids: Set<string>): string | null => {
    const s = str(id)
    if (!s) return null
    if (ids.has(s)) return s
    conflicts.push(`The agent proposed ${kind} "${s}", which is not a published id. Left out.`)
    return null
  }
  const manIds = new Set(v.manufacturers.map((m) => m.id))
  const rarIds = new Set(v.rarities.map((r) => r.id))
  const eleIds = new Set(v.elements.map((e) => e.id))
  const typeId = str(raw.item_type_id) && ITEM_TYPE_IDS.has(str(raw.item_type_id)!) ? str(raw.item_type_id)! : (row.itemType ?? 'weapon')
  const subIds = new Set(v.itemSubtypes.filter((s) => s.item_type_id === typeId).map((s) => s.id))
  const needsSub = typeId === 'weapon' || typeId === 'shield' || typeId === 'grenade-mod'
  const needsChar = typeId === 'class-mod' || typeId === 'artifact'
  const rawSub = str(raw.subtype_id ?? row.subtype)
  const subtype = needsSub ? known('subtype', rawSub?.includes('/') ? rawSub.split('/').pop() : rawSub, subIds) ?? (row.subtype && subIds.has(row.subtype) ? row.subtype : null) : null
  if (needsSub && !subtype) conflicts.push(`A ${typeId} needs a subtype and the evidence did not settle one.`)
  const character = needsChar ? known('character', raw.character_id ?? row.characterId, new Set(v.characters.map((c) => c.id))) ?? row.characterId : null
  if (needsChar && !character) conflicts.push(`A ${typeId} needs a character and the evidence did not settle one.`)
  const slotIds = new Set(v.partSlots.filter((s) => s.item_type_id === typeId).map((s) => s.id))
  const stats = new Set(['accuracy', 'fire-rate', 'magazine', 'recharge-delay'])
  const rawRoll = (raw.roll ?? null) as Record<string, unknown> | null
  let roll: ItemDraft['roll'] = null
  if (rawRoll && !needsChar) {
    const r = { ...emptyRoll() }
    for (const k of Object.keys(r) as (keyof typeof r)[]) {
      if (k === 'element_id') r.element_id = known('element', rawRoll.element_id, eleIds)
      else if (k === 'level' || k === 'damage' || k === 'magazine' || k === 'capacity' || k === 'projectiles' || k === 'multiplier') r[k] = int(rawRoll[k])
      else r[k] = num(rawRoll[k])
    }
    if (r.level !== null && Object.entries(r).some(([k, val]) => k !== 'level' && val !== null)) roll = r
    // A Borderlands 1 shield card has no recharge delay.
    if (roll && typeId === 'shield' && GAME_ID === 'borderlands' && roll.recharge_delay !== null) {
      conflicts.push(`The card's recharge delay ${roll.recharge_delay} was left null: a Borderlands 1 shield card has no delay.`)
      roll.recharge_delay = null
    }
    // An Eridian weapon recharges: its card has no magazine.
    if (roll && typeId === 'weapon' && (roll.damage === null || roll.accuracy === null || roll.fire_rate === null)) {
      conflicts.push('The card is missing damage, accuracy or fire rate, so no roll was kept.')
      roll = null
    }
    if (roll && typeId === 'shield' && (roll.capacity === null || roll.recharge_rate === null)) {
      conflicts.push('The shield card is missing capacity or recharge rate, so no roll was kept.')
      roll = null
    }
    if (roll && typeId === 'grenade-mod' && roll.damage === null) {
      conflicts.push('The grenade card has no damage, so no roll was kept.')
      roll = null
    }
  }
  const drops = (raw.drops ?? {}) as Record<string, unknown>
  const refs = (list: unknown) => arr<{ name?: string }>(list).map((x) => (typeof x === 'string' ? x : str(x?.name))).filter((n): n is string => !!n).map((name) => ({ id: null, candidate_id: null, name }))
  return {
    item_type_id: typeId,
    subtype_id: subtype,
    character_id: character,
    dlc_id: originDlc(row, known('dlc', raw.dlc_id, new Set(v.dlcs.map((d) => d.id))), conflicts),
    plain: raw.plain === true,
    projectile_min: typeId === 'weapon' ? int(raw.projectile_min) : null,
    projectile_max: typeId === 'weapon' ? int(raw.projectile_max) : null,
    manufacturers: [...new Set(arr<string>(raw.manufacturers).map((m) => known('manufacturer', m, manIds)).filter((m): m is string => !!m))],
    rarities: [...new Set(arr<string>(raw.rarities).map((m) => known('rarity', m, rarIds)).filter((m): m is string => !!m))],
    elements: arr<Record<string, unknown>>(raw.elements)
      .map((e) => ({ element_id: known('element', e.element_id, eleIds), multiplier_min: typeId === 'shield' ? null : int(e.multiplier_min), multiplier_max: typeId === 'shield' ? null : int(e.multiplier_max) }))
      .filter((e): e is { element_id: string; multiplier_min: number | null; multiplier_max: number | null } => !!e.element_id),
    action_skill_id: typeId === 'artifact' ? known('action skill', raw.action_skill_id, new Set(v.actionSkills.filter((a) => a.character_id === character).map((a) => a.id))) : null,
    roll,
    stat_ranges: arr<Record<string, unknown>>(raw.stat_ranges)
      .map((s) => ({ card_stat_id: str(s.card_stat_id) ?? '', value_min: num(s.value_min) ?? 0, value_max: num(s.value_max) ?? 0 }))
      .filter((s) => stats.has(s.card_stat_id) && s.value_max >= s.value_min && (s.value_min > 0 || (s.card_stat_id === 'recharge-delay' && s.value_min >= 0)))
      .filter((s) => (typeId === 'weapon' ? ['accuracy', 'fire-rate', 'magazine'] : typeId === 'shield' && GAME_ID !== 'borderlands' ? ['recharge-delay'] : []).includes(s.card_stat_id))
      .map((s) => (s.card_stat_id === 'magazine' ? { ...s, value_min: Math.round(s.value_min), value_max: Math.round(s.value_max) } : s)),
    skills: typeId === 'class-mod' ? arr<Record<string, unknown>>(raw.skills).map((s) => ({ skill_id: known('skill', s.skill_id, new Set(v.skills.filter((k) => k.character_id === character).map((k) => k.id))) ?? '', points: int(s.points) ?? 0 })).filter((s) => s.skill_id && s.points > 0) : [],
    abilities: arr<string>(raw.abilities).filter((a) => typeof a === 'string' && a.trim()).map((a) => a.trim()),
    flavours: arr<Record<string, unknown>>(raw.flavours)
      .filter((f) => str(f.quote))
      .map((f) => ({ kind: f.kind === 'white' ? ('white' as const) : ('red' as const), quote: str(f.quote)!, summary: null, description: null, notes: null, self: f.self === true })),
    prefixes: ['grenade-mod', 'class-mod', 'artifact'].includes(typeId) ? [] : arr<Record<string, unknown>>(raw.prefixes).filter((p) => str(p.name)).map((p) => ({ name: str(p.name)!, summary: null })),
    tags: arr<string>(raw.tags).filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim()),
    keywords: arr<Record<string, unknown>>(raw.keywords)
      .filter((k) => str(k.keyword) && str(k.target_id) && str(k.target_kind))
      .map((k) => ({ keyword: str(k.keyword)!.toLowerCase(), target_kind: str(k.target_kind) as ItemDraft['keywords'][number]['target_kind'], target_id: str(k.target_id)! })),
    part_slots: arr<Record<string, unknown>>(raw.part_slots)
      .map((s) => ({ slot_id: str(s.slot_id) ?? '', min_count: int(s.min_count) ?? 0, max_count: int(s.max_count) ?? 1 }))
      .filter((s) => slotIds.has(s.slot_id)),
    parts: arr<Record<string, unknown>>(raw.parts)
      .map((p) => ({ ...p, sub: str(p.subtype_id) && subIds.has(str(p.subtype_id)!) ? str(p.subtype_id) : null }) as Record<string, unknown> & { sub: string | null })
      .map((p) => ({
        slot_id: str(p.slot_id) ?? '',
        // One id per part shape: the subtype it fits and its name, so Body_2 on two SMGs is one row
        // and Body_2 on a repeater is another.
        part_id: slugify([p.sub, str(p.name) ?? str(p.part_id) ?? ''].filter(Boolean).join(' ')),
        name: str(p.name) ?? '',
        summary: null,
        subtype_id: p.sub,
        manufacturer_id: str(p.manufacturer_id) && manIds.has(str(p.manufacturer_id)!) ? str(p.manufacturer_id) : null,
        required: p.required === true,
        modifiers: arr<string>(p.modifiers).filter((m) => typeof m === 'string' && m.trim()).map((m) => m.trim()),
      }))
      .filter((p) => slotIds.has(p.slot_id) && p.part_id && p.name),
    drops: {
      enemies: refs(drops.enemies),
      locations: refs(drops.locations),
      missions: refs(drops.missions),
      pools: arr<string>(drops.pools).map((p) => known('pool', p, new Set(v.pools.map((x) => x.id)))).filter((p): p is string => !!p),
    },
    behaviour: arr<string>(raw.behaviour).filter((b) => typeof b === 'string'),
    quirks: arr<string>(raw.quirks).filter((b) => typeof b === 'string'),
    flavour_evidence: arr<Record<string, unknown>>(raw.flavour_evidence).filter((x) => str(x.quote)).map((x) => ({ quote: str(x.quote)!, effect: str(x.effect), aside: str(x.aside) })),
    conflicts,
  }
}

/* ------------------------------------------------------------------ */
/* Prose                                                               */
/* ------------------------------------------------------------------ */

type ItemProse = {
  summary: string
  description: string | null
  notes: string | null
  changed: { summary?: string | null; description?: string | null; notes?: string | null }
  flavours: { quote: string; summary: string; description: string | null; notes: string | null }[]
  prefixes: { name: string; summary: string | null }[]
  parts: { part_id: string; summary: string | null }[]
}

function itemProsePrompt(name: string, facts: ItemFacts, published: Record<string, unknown> | null): string {
  const factView = { ...facts, behaviour: undefined, quirks: undefined, conflicts: undefined, flavour_evidence: undefined, parts: facts.parts.map((x) => ({ part_id: x.part_id, name: x.name, slot_id: x.slot_id, modifiers: x.modifiers })) }
  return `You write the catalogue prose for one Borderlands 1 item on Claptrapedia. The facts below are already decided. Write the sentences from them.

ITEM: ${name}
FACTS: ${JSON.stringify(factView)}
HOW IT WORKS (from the evidence): ${JSON.stringify(facts.behaviour)}
BUGS, QUIRKS OR EXCEPTIONS (from the evidence): ${JSON.stringify(facts.quirks)}
WHAT THE EVIDENCE SAYS ABOUT EACH FLAVOUR LINE: ${JSON.stringify(facts.flavour_evidence)}

Use only these facts and evidence notes. Do not add a fact, a number, a name or a reference (a song, a film, a person) that is not in them. When the evidence says nothing about something, leave that field null rather than guessing.

RARITY: the rarities in FACTS are settled, partly from the game files, and win over anything the evidence notes say about rarity (a page that calls it common-only is wrong when FACTS lists more). Say what rarities it spawns at only as FACTS lists them, or not at all. Common, uncommon, rare, epic, legendary and pearlescent are rarity tiers here, so never use them in their everyday sense: a generic or non-unique name is "generic" or "standard", not "common"; something hard to find is "seldom seen" or "scarce", not "rare" or "uncommon".

COLUMN RULES
${schemaForPrompt(['items', 'item_flavours', 'prefixes', 'parts'])}

${published ? `THE CURRENT PUBLISHED SENTENCES\nsummary: ${JSON.stringify(published.summary ?? null)}\ndescription: ${JSON.stringify(published.description ?? null)}\nnotes: ${JSON.stringify(published.notes ?? null)}\n\nKeep a published sentence exactly as it is, character for character, while it still says the right thing. Replace it only when it is wrong or misses a fact in the facts above; then say which fact in "changed". A new wording of the same facts is not a change. Write description or notes only where the published value is null.` : 'Nothing is published yet.'}

${STYLE}
- summary: one line, no line breaks: what this item does. Not the red text, not a card number, not where it drops.
- description: how the item works past the summary. Not lore for its own sake, not the red text, not the card numbers, not a drop source. One or two short paragraphs, or null if the summary already says everything.
- notes: only a bug, quirk or exception from the list above that is not already a column. null when that list is empty. A quirk that the list attributes to a source (\"the talk page says\", \"players on the wiki report\") is written without the source, hedged as the rules above say.
- For each flavour quote: summary is the one-line effect of that line in play; description only when the line needs more; notes only for an aside such as a reference or a bug. Never repeat the quote.
- For each prefix, a one-line summary only when the facts say what it does; otherwise null.
- For each part, a one-line summary only when the part needs one; otherwise null.

Reply with JSON only:
{"summary": "", "description": null, "notes": null, "changed": {"summary": null, "description": null, "notes": null},
 "flavours": [{"quote": "", "summary": "", "description": null, "notes": null}], "prefixes": [{"name": "", "summary": null}], "parts": [{"part_id": "", "summary": null}]}`
}

function oneLine(s: unknown): string | null {
  const t = str(s)
  return t ? t.replace(/\s*\n+\s*/g, ' ') : null
}

function validateProse(value: unknown): ItemProse {
  const v = value as Record<string, unknown>
  const summary = oneLine(v.summary)
  if (!summary) throw new Error('summary is required')
  return {
    summary,
    description: str(v.description),
    notes: str(v.notes),
    changed: (v.changed ?? {}) as ItemProse['changed'],
    flavours: arr<Record<string, unknown>>(v.flavours).map((f) => ({ quote: str(f.quote) ?? '', summary: oneLine(f.summary) ?? '', description: str(f.description), notes: str(f.notes) })),
    prefixes: arr<Record<string, unknown>>(v.prefixes).map((p) => ({ name: str(p.name) ?? '', summary: oneLine(p.summary) })),
    parts: arr<Record<string, unknown>>(v.parts).map((p) => ({ part_id: str(p.part_id) ?? '', summary: oneLine(p.summary) })),
  }
}

/* ------------------------------------------------------------------ */
/* Writing one draft                                                   */
/* ------------------------------------------------------------------ */

/**
 * The published row for this candidate: by id, then by name within the game. When another row
 * shares the name (the two Gatling Turrets), a row found by name could be the other one, so only
 * the id counts.
 */
export async function findPublished(table: 'items' | 'enemies' | 'locations' | 'missions', name: string, slug: string, shared = false): Promise<Record<string, unknown> | null> {
  const byId = await publishedRow(table, slug, GAME_ID)
  if (byId || shared) return byId
  const rows = await query(`SELECT * FROM catalogue.${table} WHERE game_id = $1 AND (lower(name) = lower($2) OR slug = $3) LIMIT 1`, [GAME_ID, name, slug])
  return rows[0] ?? null
}

export function inputsHash(evidence: Evidence): string {
  return sha256(JSON.stringify([evidence.row.name, evidence.row.itemType, evidence.row.subtype, evidence.row.characterId, evidence.extract.length, evidence.own.map((c) => [c.url, c.factsHash, getCard(c.url)?.hash ?? null]), evidence.shared.map((s) => [s.capture.url, s.capture.factsHash])]))
}

/** The catalogue lookups a draft needs. Tests replace them so they do not need PostgreSQL. */
export const deps = {
  vocab: (): Promise<Vocab> => vocab(),
  published: (table: 'items' | 'enemies' | 'locations' | 'missions', name: string, slug: string, shared = false) => findPublished(table, name, slug, shared),
}

export type WriteResult = { draft: Draft; facts: AgentResult; prose: AgentResult | null }

export async function writeItemDraft(id: string, onStep?: (label: string) => void): Promise<WriteResult> {
  const evidence = gatherEvidence(id)
  const row = evidence.row
  if (!ITEM_TYPE_IDS.has(row.group)) throw new Error(`${row.name} is not an item.`)
  if (!hasEvidence(evidence)) throw new NoEvidence(`${row.name} has no captured page, of its own or from the library. Find pages, or add one from the library, and capture it first.`)
  const v = await deps.vocab()
  const slug = idFor(row)
  const published = await deps.published('items', row.name, slug, nameShared(row))
  const itemId = (published?.id as string | undefined) ?? slug

  const cards: Card[] = []
  const cardNotes: string[] = []
  for (const c of evidence.own) {
    try {
      if (!(await ensureCard(c.url))) continue
      onStep?.(`Waiting on the agent: reading the ${row.name} item card`)
      const card = await readCard(c.url, row.name, id, v.elements)
      if (card?.reading) cards.push(card)
    } catch (error) {
      cardNotes.push(`The item card on ${c.url} could not be read, so the roll comes from the page text. ${(error as Error).message}`)
    }
  }

  onStep?.(`Waiting on the agent: deciding the facts for ${row.name}`)
  const facts = await runAgentJson({ prompt: itemFactsPrompt(row, evidence, v, published, cards), step: `deciding the facts for ${row.name}`, candidateId: id }, (raw) => cleanItemFacts(raw as Record<string, unknown>, row, v))

  // The game files settle a rarity the pages leave at blue or below, unless LootLemon has the item.
  // Settled before the prose, so the prose describes the rarities that will be stored.
  const fix = gameRarityFix(row.pathKey, facts.value, evidence.own.map((c) => c.url))
  if (fix) {
    facts.value.rarities = fix.rarities
    facts.value.conflicts.push(fix.note)
  }

  onStep?.(`Waiting on the agent: writing the ${row.name} prose`)
  const prose = await runAgentJson({ prompt: itemProsePrompt(row.name, facts.value, published), step: `writing the ${row.name} prose`, candidateId: id, effort: 'low', agent: facts.agent }, validateProse)

  const f = facts.value
  const p = prose.value
  const card = cards[0]
  if (card?.reading) {
    const fromCard = rollFromCard(card.reading, f.item_type_id, new Set(v.elements.map((e) => e.id)))
    if (fromCard) {
      const differs = f.roll && (Object.keys(fromCard) as (keyof typeof fromCard)[]).filter((k) => fromCard[k] !== null && f.roll![k] !== null && fromCard[k] !== f.roll![k])
      if (differs?.length) cardNotes.push(`The page text gives a different ${differs.join(', ')} from the item card; the card wins.`)
      cardNotes.push(`The roll is read from the item card image on ${card.url} (level ${fromCard.level}).`)
      // The numbers come from the card, but its element must be one of the item's elements: an
      // icon read as shock on an explosive gun is a misread, and the catalogue refuses it.
      const own = new Set(f.elements.map((e) => e.element_id))
      if (fromCard.element_id && !own.has(fromCard.element_id)) {
        const agent = f.roll?.element_id && own.has(f.roll.element_id) ? f.roll.element_id : own.size === 1 ? [...own][0]! : null
        cardNotes.push(`The card image reads ${fromCard.element_id}, which is not one of the item's elements, so the card's element is ${agent ?? 'left empty'}.`)
        fromCard.element_id = agent
        if (!agent) fromCard.multiplier = null
      }
      // A number the card reading left empty (a grenade's damage read into a text line) keeps the
      // agent's value from the same card or page, rather than wiping it.
      if (f.roll) for (const k of Object.keys(fromCard) as (keyof typeof fromCard)[]) if (fromCard[k] === null && f.roll[k] !== null && k !== 'element_id' && k !== 'multiplier') (fromCard as Record<string, unknown>)[k] = f.roll[k]
      f.roll = fromCard
      const t = f.item_type_id
      const r = f.roll
      if ((t === 'weapon' && (r.damage === null || r.accuracy === null || r.fire_rate === null)) || (t === 'shield' && (r.capacity === null || r.recharge_rate === null)) || (t === 'grenade-mod' && r.damage === null)) {
        cardNotes.push('The card image is missing a number this kind of card needs, and no page gave it, so no roll was kept.')
        f.roll = null
      }
    }
  }
  const prefixSummary = new Map(p.prefixes.map((x) => [x.name.toLowerCase(), x.summary]))
  const partSummary = new Map(p.parts.map((x) => [x.part_id, x.summary]))
  const reasons: string[] = []
  for (const [field, why] of Object.entries(p.changed ?? {})) if (why) reasons.push(`${field} replaced: ${why}`)
  const draft: ItemDraft = {
    kind: 'item',
    id: itemId,
    slug,
    name: row.name,
    item_type_id: f.item_type_id,
    subtype_id: f.subtype_id,
    character_id: f.character_id,
    dlc_id: f.dlc_id,
    plain: f.plain,
    projectile_min: f.projectile_min,
    projectile_max: f.projectile_max,
    summary: p.summary,
    description: p.description,
    notes: f.quirks.length ? p.notes : null,
    manufacturers: f.manufacturers,
    rarities: f.rarities,
    elements: f.elements,
    action_skill_id: f.action_skill_id,
    roll: f.roll,
    stat_ranges: f.stat_ranges,
    skills: f.skills,
    abilities: f.abilities,
    flavours: f.flavours.map((fl) => {
      const w = p.flavours.find((x) => x.quote.trim() === fl.quote.trim()) ?? p.flavours[f.flavours.indexOf(fl)]
      return { ...fl, summary: w?.summary || null, description: w?.description ?? null, notes: w?.notes ?? null }
    }),
    prefixes: f.prefixes.map((x) => ({ name: x.name, summary: prefixSummary.get(x.name.toLowerCase()) ?? null })),
    aliases: row.extractName && row.extractName !== row.name ? [row.extractName] : [],
    tags: f.tags,
    keywords: f.keywords,
    part_slots: f.part_slots,
    parts: f.parts.map((x) => ({ ...x, summary: partSummary.get(x.part_id) ?? null })),
    drops: f.drops,
    references: [...evidence.own.map((c) => c.url), ...evidence.shared.filter((s) => s.direct).map((s) => s.capture.url)],
    changed: Object.fromEntries(Object.entries(p.changed ?? {}).filter(([, why]) => !!why)) as Record<string, string>,
    conflicts: [...f.conflicts, ...cardNotes, ...reasons, ...(evidence.missing.length ? [`${evidence.missing.length} saved page(s) have no capture yet and were not read.`] : [])],
  }
  const saved = saveProposal(id, draft, { agent: facts.agent, model: facts.model, proseModel: `${prose.agent === facts.agent ? '' : `${prose.agent} `}${prose.model} (low effort)`, published, inputsHash: inputsHash(evidence) })
  return { draft: saved.data, facts, prose }
}

export async function writeDraft(id: string, onStep?: (label: string) => void): Promise<WriteResult> {
  const row = gatherEvidence(id).row
  if (ITEM_TYPE_IDS.has(row.group)) return writeItemDraft(id, onStep)
  const { writeOtherDraft } = await import('./write-other.ts')
  return writeOtherDraft(id, onStep)
}

export { getDraft }
