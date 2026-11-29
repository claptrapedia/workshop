import postgres from 'postgres'
import { env } from '../config.ts'

/**
 * The catalogue database on 127.0.0.1:5432, read only. Existing rows and their ids come
 * from here. Nothing in this module writes to it; Apply locally runs the checkout's
 * pnpm migrate instead.
 */

type Sql = ReturnType<typeof postgres>

let sql: Sql | null = null
let lastUrl = ''

export function catalogue(): Sql {
  const url = env().databaseUrl
  if (!sql || lastUrl !== url) {
    sql = postgres(url, { max: 4, idle_timeout: 30, connect_timeout: 5, onnotice: () => {} })
    lastUrl = url
  }
  return sql
}

export async function closeCatalogue(): Promise<void> {
  const s = sql
  sql = null
  if (s) await s.end({ timeout: 2 }).catch(() => {})
}

export class CatalogueDown extends Error {}

export async function query<T = Record<string, unknown>>(text: string, params: (string | number | boolean | null)[] = []): Promise<T[]> {
  try {
    return (await catalogue().unsafe(text, params as never[])) as unknown as T[]
  } catch (error) {
    const e = error as { code?: string; message: string }
    if (e.code === 'ECONNREFUSED' || e.code === 'CONNECT_TIMEOUT' || /connect|ECONNREFUSED|timeout/i.test(e.message)) {
      throw new CatalogueDown(`The catalogue database at ${env().databaseUrl.replace(/:[^:@/]+@/, ':***@')} is not reachable: ${e.message}`)
    }
    throw error
  }
}

export async function catalogueUp(): Promise<{ ok: boolean; error: string | null; migrations: number }> {
  try {
    const rows = await query<{ n: string }>('SELECT COUNT(*)::text AS n FROM public.schema_migrations')
    return { ok: true, error: null, migrations: Number(rows[0]?.n ?? 0) }
  } catch (error) {
    return { ok: false, error: (error as Error).message, migrations: 0 }
  }
}

/** The published ids and labels the agent may choose from. */
export type Vocab = {
  manufacturers: { id: string; name: string }[]
  elements: { id: string; name: string }[]
  rarities: { id: string; name: string }[]
  itemSubtypes: { id: string; item_type_id: string; name: string }[]
  characters: { id: string; name: string; class_id: string }[]
  dlcs: { id: string; name: string }[]
  pools: { id: string; name: string }[]
  partSlots: { id: string; item_type_id: string; name: string }[]
  cardStats: { id: string; name: string }[]
  effects: { id: string; name: string }[]
  families: { id: string; name: string }[]
  ranks: { id: string; name: string }[]
  actionSkills: { id: string; character_id: string; name: string }[]
  skillTrees: { id: string; character_id: string; name: string }[]
  skills: { id: string; character_id: string; tree_id: string; name: string; points: number }[]
  keywords: { keyword: string }[]
}

let vocabCache: { at: number; vocab: Vocab } | null = null

export async function vocab(game = 'borderlands', fresh = false): Promise<Vocab> {
  if (!fresh && vocabCache && Date.now() - vocabCache.at < 60_000) return vocabCache.vocab
  const [manufacturers, elements, rarities, itemSubtypes, characters, dlcs, pools, partSlots, cardStats, effects, families, ranks, actionSkills, skillTrees, skills, keywords] = await Promise.all([
    query<{ id: string; name: string }>('SELECT m.id, m.name FROM catalogue.manufacturers m JOIN catalogue.game_manufacturers g ON g.manufacturer_id = m.id AND g.game_id = $1 ORDER BY m.name', [game]),
    query<{ id: string; name: string }>('SELECT e.id, e.name FROM catalogue.elements e JOIN catalogue.game_elements g ON g.element_id = e.id AND g.game_id = $1 ORDER BY e.name', [game]),
    query<{ id: string; name: string }>('SELECT r.id, r.name FROM catalogue.rarities r JOIN catalogue.game_rarities g ON g.rarity_id = r.id AND g.game_id = $1 ORDER BY r.position', [game]),
    query<{ id: string; item_type_id: string; name: string }>('SELECT id, item_type_id, name FROM catalogue.item_subtypes ORDER BY item_type_id, position'),
    query<{ id: string; name: string; class_id: string }>('SELECT id, name, class_id FROM catalogue.characters WHERE game_id = $1 ORDER BY position', [game]),
    query<{ id: string; name: string }>('SELECT id, name FROM catalogue.dlcs WHERE game_id = $1 ORDER BY position', [game]),
    query<{ id: string; name: string }>('SELECT id, name FROM catalogue.pools WHERE game_id = $1 ORDER BY id', [game]),
    query<{ id: string; item_type_id: string; name: string }>('SELECT id, item_type_id, name FROM catalogue.part_slots ORDER BY item_type_id, position'),
    query<{ id: string; name: string }>('SELECT c.id, c.name FROM catalogue.card_stats c JOIN catalogue.game_card_stats g ON g.card_stat_id = c.id AND g.game_id = $1 ORDER BY c.id', [game]),
    query<{ id: string; name: string }>('SELECT id, name FROM catalogue.effects ORDER BY id'),
    query<{ id: string; name: string }>('SELECT id, name FROM catalogue.families ORDER BY id'),
    query<{ id: string; name: string }>('SELECT id, name FROM catalogue.ranks ORDER BY id'),
    query<{ id: string; character_id: string; name: string }>('SELECT id, character_id, name FROM catalogue.action_skills WHERE game_id = $1', [game]),
    query<{ id: string; character_id: string; name: string }>('SELECT id, character_id, name FROM catalogue.skill_trees WHERE game_id = $1 ORDER BY character_id, position', [game]),
    query<{ id: string; character_id: string; tree_id: string; name: string; points: number }>('SELECT id, character_id, tree_id, name, points FROM catalogue.skills WHERE game_id = $1 ORDER BY character_id, tree_id, position', [game]),
    query<{ keyword: string }>('SELECT keyword FROM catalogue.keywords ORDER BY keyword'),
  ])
  const v: Vocab = { manufacturers, elements, rarities, itemSubtypes, characters, dlcs, pools, partSlots, cardStats, effects, families, ranks, actionSkills, skillTrees, skills, keywords }
  vocabCache = { at: Date.now(), vocab: v }
  return v
}

/** The published row with this id in this table and game, or null. */
export async function publishedRow(table: string, id: string, game: string | null = 'borderlands'): Promise<Record<string, unknown> | null> {
  if (!/^\w+$/.test(table)) throw new Error(`Bad table ${table}`)
  const rows = game
    ? await query(`SELECT * FROM catalogue.${table} WHERE id = $1 AND game_id = $2`, [id, game])
    : await query(`SELECT * FROM catalogue.${table} WHERE id = $1`, [id])
  return rows[0] ?? null
}
