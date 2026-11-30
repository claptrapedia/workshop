/**
 * The explicit column mapping for every table the workshop writes, with the conflict target
 * from the database contract. The generator never writes a table or a column that is not
 * here, and refuses one that db/schema.sql does not have.
 */

export type TableMap = {
  table: string
  key: string[]
  columns: string[]
  /** The prose columns: kept out of an update unless the value records a new fact or fills a null. */
  prose?: string[]
  /** The chunk that owns this table. A table is written once its chunk is built. */
  chunk: number
}

export const TABLES: Record<string, TableMap> = {
  items: { table: 'items', key: ['id', 'game_id'], columns: ['id', 'game_id', 'dlc_id', 'slug', 'name', 'item_type_id', 'subtype_id', 'character_id', 'plain', 'projectile_min', 'projectile_max', 'summary', 'description', 'notes'], prose: ['summary', 'description', 'notes'], chunk: 5 },
  item_images: { table: 'item_images', key: ['item_id', 'game_id', 'kind'], columns: ['item_id', 'game_id', 'kind', 'path'], chunk: 5 },
  item_manufacturers: { table: 'item_manufacturers', key: ['item_id', 'game_id', 'manufacturer_id'], columns: ['item_id', 'game_id', 'manufacturer_id'], chunk: 5 },
  item_rarities: { table: 'item_rarities', key: ['item_id', 'game_id', 'rarity_id'], columns: ['item_id', 'game_id', 'rarity_id'], chunk: 5 },
  item_elements: { table: 'item_elements', key: ['item_id', 'game_id', 'element_id'], columns: ['item_id', 'game_id', 'element_id', 'multiplier_min', 'multiplier_max'], chunk: 5 },
  item_references: { table: 'item_references', key: ['item_id', 'game_id', 'url'], columns: ['item_id', 'game_id', 'url'], chunk: 5 },
  item_rolls: { table: 'item_rolls', key: ['item_id', 'game_id'], columns: ['item_id', 'game_id', 'item_type_id', 'level', 'damage', 'accuracy', 'fire_rate', 'magazine', 'capacity', 'recharge_rate', 'recharge_delay', 'element_id', 'projectiles', 'multiplier'], chunk: 7 },
  item_stat_ranges: { table: 'item_stat_ranges', key: ['item_id', 'game_id', 'card_stat_id'], columns: ['item_id', 'game_id', 'item_type_id', 'card_stat_id', 'value_min', 'value_max'], chunk: 7 },
  item_skills: { table: 'item_skills', key: ['item_id', 'game_id', 'skill_id'], columns: ['item_id', 'game_id', 'character_id', 'skill_id', 'points'], chunk: 8 },
  item_abilities: { table: 'item_abilities', key: ['item_id', 'game_id', 'position'], columns: ['item_id', 'game_id', 'position', 'name'], chunk: 8 },
  item_flavours: { table: 'item_flavours', key: ['item_id', 'game_id', 'position'], columns: ['item_id', 'game_id', 'position', 'kind', 'quote', 'summary', 'description', 'notes', 'self'], prose: ['summary', 'description', 'notes'], chunk: 8 },
  prefixes: { table: 'prefixes', key: ['item_id', 'game_id', 'name'], columns: ['item_id', 'game_id', 'name', 'summary'], prose: ['summary'], chunk: 8 },
  aliases: { table: 'aliases', key: ['item_id', 'game_id', 'name'], columns: ['item_id', 'game_id', 'name'], chunk: 8 },
  item_tags: { table: 'item_tags', key: ['item_id', 'game_id', 'keyword'], columns: ['item_id', 'game_id', 'keyword'], chunk: 8 },
  keywords: { table: 'keywords', key: ['keyword'], columns: ['keyword', 'effect_id', 'element_id', 'manufacturer_id', 'rarity_id', 'family_id', 'rank_id', 'class_id', 'item_type_id', 'subtype_id', 'character_id', 'game_id'], chunk: 8 },
  enemies: { table: 'enemies', key: ['id', 'game_id'], columns: ['id', 'game_id', 'dlc_id', 'slug', 'name', 'kind', 'family_id', 'rank_id', 'summary', 'description'], prose: ['summary', 'description'], chunk: 9 },
  enemy_images: { table: 'enemy_images', key: ['enemy_id', 'game_id', 'kind'], columns: ['enemy_id', 'game_id', 'kind', 'path'], chunk: 9 },
  locations: { table: 'locations', key: ['id', 'game_id'], columns: ['id', 'game_id', 'dlc_id', 'slug', 'name', 'summary', 'description'], prose: ['summary', 'description'], chunk: 9 },
  missions: { table: 'missions', key: ['id', 'game_id'], columns: ['id', 'game_id', 'dlc_id', 'slug', 'name', 'story', 'summary', 'description'], prose: ['summary', 'description'], chunk: 9 },
  mission_enemies: { table: 'mission_enemies', key: ['mission_id', 'game_id', 'enemy_id'], columns: ['mission_id', 'game_id', 'enemy_id'], chunk: 9 },
  drops: { table: 'drops', key: ['item_id', 'game_id', 'enemy_id', 'location_id', 'mission_id', 'pool_id'], columns: ['game_id', 'item_id', 'enemy_id', 'location_id', 'mission_id', 'pool_id'], chunk: 10 },
  parts: { table: 'parts', key: ['id', 'item_type_id', 'slot_id'], columns: ['id', 'item_type_id', 'slot_id', 'subtype_id', 'manufacturer_id', 'name', 'summary'], prose: ['summary'], chunk: 11 },
  part_modifiers: { table: 'part_modifiers', key: ['part_id', 'item_type_id', 'slot_id', 'position'], columns: ['part_id', 'item_type_id', 'slot_id', 'position', 'line'], chunk: 11 },
  item_part_slots: { table: 'item_part_slots', key: ['item_id', 'game_id', 'slot_id'], columns: ['item_id', 'game_id', 'item_type_id', 'slot_id', 'min_count', 'max_count'], chunk: 11 },
  item_parts: { table: 'item_parts', key: ['item_id', 'game_id', 'part_id', 'slot_id'], columns: ['item_id', 'game_id', 'item_type_id', 'part_id', 'slot_id', 'required'], chunk: 11 },
  // Chunk 12: the description that is still null on a base row. Only these columns are ever written there.
  elements: { table: 'elements', key: ['id'], columns: ['id', 'description', 'card_line'], prose: ['description', 'card_line'], chunk: 12 },
  effects: { table: 'effects', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  manufacturers: { table: 'manufacturers', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  classes: { table: 'classes', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  skill_kinds: { table: 'skill_kinds', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  families: { table: 'families', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  ranks: { table: 'ranks', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  playthroughs: { table: 'playthroughs', key: ['id', 'game_id'], columns: ['id', 'game_id', 'description'], prose: ['description'], chunk: 12 },
  characters: { table: 'characters', key: ['id', 'game_id'], columns: ['id', 'game_id', 'description'], prose: ['description'], chunk: 12 },
  skill_trees: { table: 'skill_trees', key: ['id', 'character_id', 'game_id'], columns: ['id', 'character_id', 'game_id', 'description'], prose: ['description'], chunk: 12 },
  action_skills: { table: 'action_skills', key: ['id', 'character_id', 'game_id'], columns: ['id', 'character_id', 'game_id', 'description'], prose: ['description'], chunk: 12 },
  skills: { table: 'skills', key: ['id', 'character_id', 'game_id'], columns: ['id', 'character_id', 'game_id', 'description'], prose: ['description'], chunk: 12 },
  card_stats: { table: 'card_stats', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  item_types: { table: 'item_types', key: ['id'], columns: ['id', 'description'], prose: ['description'], chunk: 12 },
  item_subtypes: { table: 'item_subtypes', key: ['id', 'item_type_id'], columns: ['id', 'item_type_id', 'description'], prose: ['description'], chunk: 12 },
}

/** The order rows are written in, so a referenced row exists before its dependents. */
export const ORDER = [
  'elements', 'effects', 'manufacturers', 'classes', 'skill_kinds', 'families', 'ranks', 'playthroughs', 'characters', 'skill_trees', 'action_skills', 'skills', 'card_stats', 'item_types', 'item_subtypes',
  'enemies', 'enemy_images', 'locations', 'missions', 'mission_enemies',
  'items', 'item_images', 'item_manufacturers', 'item_rarities', 'item_elements', 'item_references', 'item_rolls', 'item_stat_ranges',
  'item_skills', 'item_abilities', 'item_flavours', 'prefixes', 'aliases', 'item_tags', 'keywords',
  'parts', 'part_modifiers', 'item_part_slots', 'item_parts',
  'drops',
]

/** Base tables whose rows the base migration fills: only an update of a null description, never an insert. */
export const BASE_TABLES = new Set(['elements', 'effects', 'manufacturers', 'classes', 'skill_kinds', 'families', 'ranks', 'playthroughs', 'characters', 'skill_trees', 'action_skills', 'skills', 'card_stats', 'item_types', 'item_subtypes'])
