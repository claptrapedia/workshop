import path from 'node:path'
import { runAgentJson } from '../agents/run.ts'
import { captureCard, cardDir, cardSrcOf, getCard, saveCardReading, type Card, type CardReading } from '../sources/captures.ts'
import { one } from '../store/db.ts'
import { emptyRoll, type ItemDraft } from '../../shared/draft.ts'

/**
 * The roll comes from the item card image LootLemon shows (img#item-card). The agent reads
 * the printed values off the image once per image; the reading is stored with the capture
 * and only read again when the image itself changes.
 */

function readPrompt(name: string, elements: { id: string; name: string }[]): string {
  return `This is a Borderlands 1 item card for ${name}. Read the values printed on it, exactly as printed. Do not use what you know about the item; only what the image shows.

- level: the number after LEVEL REQUIREMENT.
- title: the name line(s) at the top, joined with a space.
- manufacturer: the brand logo text, or null.
- damage, accuracy, fire_rate, magazine: a weapon card's numbers. magazine is the number beside the magazine icon on the right.
- projectiles: the xN printed beside damage (such as "x3"), or null when there is none.
- capacity and recharge_rate: a shield card's numbers.
- element: the elemental icon on the right, as one of these ids: ${elements.map((e) => `${e.id} (${e.name})`).join(', ')}; null when there is no icon. multiplier: the xN printed on that icon (such as 4 for x4), or null.
- lines: every other line of text on the card in order (red text included), exactly as printed.
Null for any value the card does not print.

Reply with JSON only:
{"level": null, "title": null, "manufacturer": null, "damage": null, "projectiles": null, "accuracy": null, "fire_rate": null, "magazine": null, "capacity": null, "recharge_rate": null, "element": null, "multiplier": null, "lines": []}`
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v.replace(/[x,]/gi, ''))) ? Number(v.replace(/[x,]/gi, '')) : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

export function validateReading(value: unknown): CardReading {
  const v = (value ?? {}) as Record<string, unknown>
  const reading: CardReading = {
    level: num(v.level),
    title: str(v.title),
    manufacturer: str(v.manufacturer),
    damage: num(v.damage),
    projectiles: num(v.projectiles),
    accuracy: num(v.accuracy),
    fire_rate: num(v.fire_rate),
    magazine: num(v.magazine),
    capacity: num(v.capacity),
    recharge_rate: num(v.recharge_rate),
    element: str(v.element)?.toLowerCase() ?? null,
    multiplier: num(v.multiplier),
    lines: Array.isArray(v.lines) ? v.lines.map(str).filter((l): l is string => !!l) : [],
  }
  if (reading.level === null) throw new Error('The card reading has no level.')
  return reading
}

/** A page captured before cards were saved gets its card from the stored HTML, without a recapture. */
export async function ensureCard(url: string): Promise<Card | null> {
  const have = getCard(url)
  if (have) return have
  const html = one<{ html: string | null }>('SELECT html FROM captures WHERE url = ?', url)?.html
  if (!html || !cardSrcOf(html, url)) return null
  return captureCard(url, html)
}

/** The card of one captured page, read when it has not been read for this image yet. */
export async function readCard(url: string, name: string, candidateId: string, elements: { id: string; name: string }[]): Promise<Card | null> {
  const card = getCard(url)
  if (!card) return null
  if (card.reading && card.readHash === card.hash) return card
  const result = await runAgentJson({ prompt: readPrompt(name, elements), step: `reading the ${name} item card`, candidateId, images: [path.join(cardDir(), card.file)] }, validateReading)
  saveCardReading(url, result.value, result.model, card.hash)
  return getCard(url)
}

/**
 * The roll a card reading gives. The element must be a published id. The multiplier and the
 * projectile count are kept only when the item rolls a spread, as the item_rolls rules say.
 */
export function rollFromCard(r: CardReading, typeId: string, elements: ItemDraft['elements'], projectileSpread: boolean, elementIds: Set<string>): ItemDraft['roll'] {
  const roll = { ...emptyRoll() }
  roll.level = r.level === null ? null : Math.round(r.level)
  const element = r.element && elementIds.has(r.element) ? r.element : null
  roll.element_id = element
  if (typeId === 'weapon') {
    roll.damage = r.damage === null ? null : Math.round(r.damage)
    roll.accuracy = r.accuracy
    roll.fire_rate = r.fire_rate
    roll.magazine = r.magazine === null ? null : Math.round(r.magazine)
    if (projectileSpread && r.projectiles !== null) roll.projectiles = Math.round(r.projectiles)
  } else if (typeId === 'shield') {
    roll.capacity = r.capacity === null ? null : Math.round(r.capacity)
    roll.recharge_rate = r.recharge_rate
    if (r.damage !== null) roll.damage = Math.round(r.damage)
  } else if (typeId === 'grenade-mod') {
    roll.damage = r.damage === null ? null : Math.round(r.damage)
  } else return null
  const spread = elements.find((e) => e.element_id === element)
  if (element && r.multiplier !== null && spread && spread.multiplier_min !== null && spread.multiplier_max !== null && spread.multiplier_min !== spread.multiplier_max) roll.multiplier = Math.round(r.multiplier)
  return roll
}
