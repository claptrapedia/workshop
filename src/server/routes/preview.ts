import type { Router } from '../http.ts'
import { HttpError } from '../http.ts'
import { CatalogueDown, query } from '../catalogue/db.ts'
import { GAME_ID } from '../../shared/vocab.ts'

/**
 * Preview: everything the catalogue database on 5432 holds for each item, read only, so the
 * operator can see what has been published without opening every table. Structured sections
 * for the tables the workshop writes, plus every row of every table that has an item_id, so a
 * table added later still shows up.
 */

type R = Record<string, unknown>

async function q(text: string, params: (string | number | null)[] = []): Promise<R[]> {
  try {
    return await query<R>(text, params)
  } catch (error) {
    if (error instanceof CatalogueDown) throw new HttpError(503, error.message, undefined, false)
    throw error
  }
}

export async function previewTree(): Promise<R[]> {
  return q(
    `SELECT i.id, i.name, i.item_type_id, t.name AS type_name, t.position AS type_position,
            i.subtype_id, s.name AS subtype_name, s.position AS subtype_position,
            i.character_id, c.name AS character_name, c.position AS character_position,
            (SELECT r.rarity_id FROM catalogue.item_rarities r LEFT JOIN catalogue.rarities ra ON ra.id = r.rarity_id
              WHERE r.item_id = i.id AND r.game_id = i.game_id ORDER BY ra.position DESC NULLS LAST LIMIT 1) AS rarity_id
       FROM catalogue.items i
       JOIN catalogue.item_types t ON t.id = i.item_type_id
       LEFT JOIN catalogue.item_subtypes s ON s.id = i.subtype_id
       LEFT JOIN catalogue.characters c ON c.id = i.character_id AND c.game_id = i.game_id
      WHERE i.game_id = $1
      ORDER BY t.position, s.position NULLS LAST, c.position NULLS LAST, lower(i.name)`,
    [GAME_ID],
  )
}

export async function previewItem(id: string): Promise<R> {
  const p = [id, GAME_ID]
  const [item] = await q(
    `SELECT i.*, t.name AS type_name, s.name AS subtype_name, c.name AS character_name, d.name AS dlc_name, g.name AS game_name
       FROM catalogue.items i
       JOIN catalogue.item_types t ON t.id = i.item_type_id
       LEFT JOIN catalogue.item_subtypes s ON s.id = i.subtype_id
       LEFT JOIN catalogue.characters c ON c.id = i.character_id AND c.game_id = i.game_id
       LEFT JOIN catalogue.dlcs d ON d.id = i.dlc_id
       LEFT JOIN catalogue.games g ON g.id = i.game_id
      WHERE i.id = $1 AND i.game_id = $2`,
    p,
  )
  if (!item) throw new HttpError(404, `The catalogue has no item ${id}.`, undefined, false)

  const [manufacturers, rarities, elements, rolls, statRanges, skills, abilities, flavours, prefixes, aliases, tags, slots, parts, drops, images, references] = await Promise.all([
    q(`SELECT m.id, m.name, m.summary FROM catalogue.item_manufacturers x JOIN catalogue.manufacturers m ON m.id = x.manufacturer_id WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY m.name`, p),
    q(`SELECT r.id, r.name, r.colour, r.position FROM catalogue.item_rarities x JOIN catalogue.rarities r ON r.id = x.rarity_id WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY r.position`, p),
    q(`SELECT e.id, e.name, e.card_line, x.multiplier_min, x.multiplier_max FROM catalogue.item_elements x JOIN catalogue.elements e ON e.id = x.element_id WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY e.name`, p),
    q(`SELECT x.*, e.name AS element_name FROM catalogue.item_rolls x LEFT JOIN catalogue.elements e ON e.id = x.element_id WHERE x.item_id = $1 AND x.game_id = $2`, p),
    q(`SELECT x.card_stat_id, cs.name, x.value_min, x.value_max FROM catalogue.item_stat_ranges x JOIN catalogue.card_stats cs ON cs.id = x.card_stat_id WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY cs.name`, p),
    q(`SELECT x.skill_id, sk.name, x.points, sk.points AS max_points, st.name AS tree_name, ch.name AS character_name
         FROM catalogue.item_skills x
         JOIN catalogue.skills sk ON sk.id = x.skill_id AND sk.game_id = x.game_id
         LEFT JOIN catalogue.skill_trees st ON st.id = sk.tree_id AND st.game_id = sk.game_id
         LEFT JOIN catalogue.characters ch ON ch.id = x.character_id AND ch.game_id = x.game_id
        WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY st.position NULLS LAST, sk.position NULLS LAST`, p),
    q(`SELECT position, name FROM catalogue.item_abilities WHERE item_id = $1 AND game_id = $2 ORDER BY position`, p),
    q(`SELECT kind, quote, summary, description, notes, self, position FROM catalogue.item_flavours WHERE item_id = $1 AND game_id = $2 ORDER BY position`, p),
    q(`SELECT name, summary FROM catalogue.prefixes WHERE item_id = $1 AND game_id = $2 ORDER BY name`, p),
    q(`SELECT name FROM catalogue.aliases WHERE item_id = $1 AND game_id = $2 ORDER BY name`, p),
    q(`SELECT keyword FROM catalogue.item_tags WHERE item_id = $1 AND game_id = $2 ORDER BY keyword`, p),
    q(`SELECT x.slot_id, ps.name, ps.summary, x.min_count, x.max_count, ps.position
         FROM catalogue.item_part_slots x LEFT JOIN catalogue.part_slots ps ON ps.id = x.slot_id AND ps.item_type_id = x.item_type_id
        WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY ps.position NULLS LAST, x.slot_id`, p),
    q(`SELECT x.part_id, x.slot_id, x.required, pa.name, pa.summary, m.name AS manufacturer_name, s.name AS subtype_name,
              COALESCE((SELECT json_agg(pm.line ORDER BY pm.position) FROM catalogue.part_modifiers pm
                         WHERE pm.part_id = x.part_id AND pm.item_type_id = x.item_type_id AND pm.slot_id = x.slot_id), '[]'::json) AS modifiers
         FROM catalogue.item_parts x
         LEFT JOIN catalogue.parts pa ON pa.id = x.part_id AND pa.item_type_id = x.item_type_id AND pa.slot_id = x.slot_id
         LEFT JOIN catalogue.manufacturers m ON m.id = pa.manufacturer_id
         LEFT JOIN catalogue.item_subtypes s ON s.id = pa.subtype_id
        WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY x.slot_id, pa.name NULLS LAST, x.part_id`, p),
    q(`SELECT d.enemy_id, en.name AS enemy_name, d.location_id, lo.name AS location_name, d.mission_id, mi.name AS mission_name, d.pool_id, po.name AS pool_name
         FROM catalogue.drops d
         LEFT JOIN catalogue.enemies en ON en.id = d.enemy_id AND en.game_id = d.game_id
         LEFT JOIN catalogue.locations lo ON lo.id = d.location_id AND lo.game_id = d.game_id
         LEFT JOIN catalogue.missions mi ON mi.id = d.mission_id AND mi.game_id = d.game_id
         LEFT JOIN catalogue.pools po ON po.id = d.pool_id AND po.game_id = d.game_id
        WHERE d.item_id = $1 AND d.game_id = $2`, p),
    q(`SELECT kind, path FROM catalogue.item_images WHERE item_id = $1 AND game_id = $2 ORDER BY kind`, p),
    q(`SELECT url FROM catalogue.item_references WHERE item_id = $1 AND game_id = $2 ORDER BY url`, p),
  ])

  // Keywords that point at something this item has: its type, subtype, character, brands, tiers, elements.
  const keywords = await q(
    `SELECT keyword, COALESCE(effect_id, element_id, manufacturer_id, rarity_id, family_id, rank_id, class_id, item_type_id, subtype_id, character_id) AS target,
            CASE WHEN element_id IS NOT NULL THEN 'element' WHEN manufacturer_id IS NOT NULL THEN 'manufacturer' WHEN rarity_id IS NOT NULL THEN 'rarity'
                 WHEN subtype_id IS NOT NULL THEN 'subtype' WHEN item_type_id IS NOT NULL THEN 'item type' WHEN character_id IS NOT NULL THEN 'character' ELSE 'other' END AS kind
       FROM catalogue.keywords
      WHERE (game_id IS NULL OR game_id = $2)
        AND (item_type_id = $3 OR subtype_id = $4 OR character_id = $5
             OR manufacturer_id = ANY($6::text[]) OR rarity_id = ANY($7::text[]) OR element_id = ANY($8::text[]))
      ORDER BY kind, keyword`,
    [id, GAME_ID, item.item_type_id as string, (item.subtype_id as string) ?? null, (item.character_id as string) ?? null,
      `{${manufacturers.map((m) => m.id).join(',')}}`, `{${rarities.map((r) => r.id).join(',')}}`, `{${elements.map((e) => e.id).join(',')}}`] as never,
  ).catch(() => [])

  // Every table with an item_id column, row by row: nothing the database holds for this item is left out.
  const tables = await q(`SELECT table_name FROM information_schema.columns WHERE table_schema = 'catalogue' AND column_name = 'item_id' ORDER BY table_name`)
  const raw: Record<string, R[]> = { items: [(await q(`SELECT * FROM catalogue.items WHERE id = $1 AND game_id = $2`, p))[0]!] }
  for (const t of tables) {
    const name = String(t.table_name)
    const hasGame = (await q(`SELECT 1 FROM information_schema.columns WHERE table_schema = 'catalogue' AND table_name = $1 AND column_name = 'game_id'`, [name])).length > 0
    raw[name] = await q(`SELECT * FROM catalogue.${name.replace(/[^a-z_]/g, '')} WHERE item_id = $1${hasGame ? ' AND game_id = $2' : ''}`, hasGame ? p : [id])
  }
  // A part's modifier lines live on part_modifiers, keyed by the part.
  raw.part_modifiers = parts.length
    ? await q(`SELECT pm.* FROM catalogue.part_modifiers pm JOIN catalogue.item_parts x ON x.part_id = pm.part_id AND x.item_type_id = pm.item_type_id AND x.slot_id = pm.slot_id WHERE x.item_id = $1 AND x.game_id = $2 ORDER BY pm.part_id, pm.position`, p)
    : []

  return {
    item,
    manufacturers,
    rarities,
    elements,
    roll: rolls[0] ?? null,
    statRanges,
    skills,
    abilities,
    flavours,
    prefixes,
    aliases,
    tags,
    keywords,
    slots,
    parts,
    drops,
    images,
    references,
    raw,
  }
}

export function previewRoutes(router: Router): void {
  router.get('/api/preview/items', () => previewTree())
  router.get('/api/preview/items/:id', (ctx) => previewItem(ctx.params.id!))
}
