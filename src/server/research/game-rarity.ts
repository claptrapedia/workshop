import { gameRarityOf } from '../extract/rarity.ts'
import { RARITY_ORDER } from '../extract/rarity-range.ts'
import { siteOf } from '../sources/captures.ts'
import type { ItemDraft } from '../../shared/draft.ts'

/**
 * The game-file rarity check, run after a draft is written (and once over older drafts).
 *
 * The wiki often lists a generic name (Rifle, Repeater, Revolver) as Common only, because its name
 * part is Common; the spawn's colour comes from all its parts and can reach purple. So:
 * 1. an item whose own LootLemon page was captured keeps the draft's rarities: LootLemon is accurate.
 * 2. otherwise, when the draft's highest rarity is common, uncommon or rare (or it has none), the
 *    rarities become the range the game's parts allow, with a note saying what changed.
 * 3. otherwise (epic or above) the draft stands.
 * Only weapons, shields and grenade mods: class mods and artifacts are not covered by the range.
 */

const COVERED = new Set(['weapon', 'shield', 'grenade-mod'])
const ORDER: readonly string[] = RARITY_ORDER
const label = (ids: string[]) => (ids.length ? ids.map((r) => r[0]!.toUpperCase() + r.slice(1)).join(', ') : 'nothing')
const span = (ids: string[]) => (ids.length > 1 ? `${label([ids[0]!])} to ${label([ids[ids.length - 1]!])}` : label(ids))

export type GameRarityFix = { rarities: string[]; note: string }

/** The corrected rarities and the note for the operator, or null when the draft stands. */
export function gameRarityFix(pathKey: string, draft: Pick<ItemDraft, 'item_type_id' | 'rarities'>, ownUrls: string[]): GameRarityFix | null {
  if (!COVERED.has(draft.item_type_id)) return null
  if (ownUrls.some((u) => siteOf(u) === 'lootlemon')) return null
  const had = [...draft.rarities].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
  const top = had.length ? ORDER.indexOf(had[had.length - 1]!) : -1
  if (top > ORDER.indexOf('rare')) return null
  const game = gameRarityOf(pathKey)
  if (!game) return null
  if (game.rarities.join() === had.join()) return null
  const from = had.length ? `The pages list ${label(had)}` : 'The pages list no rarity'
  const stats = game.byStats ? ' The name also depends on the final stats, so the top is the most its parts allow.' : ''
  return {
    rarities: [...game.rarities],
    note: `Rarity from the game files: ${from}, and there is no LootLemon page for it. Its parts add up to a rarity level of ${game.min} to ${game.max}, which is ${span(game.rarities)}, so the rarities are now ${label(game.rarities)}.${stats}`,
  }
}
