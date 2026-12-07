import { query } from '../catalogue/db.ts'
import { schemaTables } from '../catalogue/schema.ts'
import { BASE_TABLES, ORDER, TABLES } from './tables.ts'
import { same, type Value } from './literal.ts'
import { GAME_ID, slugify } from '../../shared/vocab.ts'
import { siteImagePath } from '../images.ts'
import type { Draft, ItemDraft } from '../../shared/draft.ts'

/**
 * Turns an approved revision into row operations against the current catalogue. A row that
 * is not there is inserted. A row that is there is updated only in the columns the revision
 * changes; a published sentence stays unless the new value records a fact it does not, or
 * the published value is null. An entry missing from the revision is not a deletion.
 */

export type RowOp = {
  table: string
  label: string
  kind: 'insert' | 'update' | 'delete'
  values: Record<string, Value>
  key: string[]
  changed: string[]
  previous: Record<string, Value> | null
}

export type Plan = { entry: string; ops: RowOp[]; refs: Ref[]; notes: string[] }
export type Ref = { table: string; where: Record<string, Value>; label: string }

type Row = Record<string, unknown>

/** How the plan reads the catalogue. Tests replace it with an in-memory catalogue. */
export const planDeps = {
  rows: async (table: string, where: Record<string, Value>): Promise<Row[]> => readRows(table, where),
}

function rows(table: string, where: Record<string, Value>): Promise<Row[]> {
  return planDeps.rows(table, where)
}

async function readRows(table: string, where: Record<string, Value>): Promise<Row[]> {
  const keys = Object.keys(where)
  const sql = `SELECT * FROM catalogue.${table}${keys.length ? ` WHERE ${keys.map((k, i) => `${k === 'position' ? '"position"' : k} = $${i + 1}`).join(' AND ')}` : ''}`
  return query(sql, keys.map((k) => where[k] as string | number | boolean | null))
}

function pick(row: Row | null, columns: string[]): Record<string, Value> | null {
  if (!row) return null
  const out: Record<string, Value> = {}
  for (const c of columns) out[c] = (row[c] ?? null) as Value
  return out
}

function keyOf(values: Record<string, Value>, key: string[]): string {
  return key.map((k) => String(values[k] ?? '∅')).join('|')
}

/** One row against what is published. Returns null when nothing would change. */
export function rowOp(table: string, label: string, values: Record<string, Value>, published: Row | null, factChanges: Set<string>): RowOp | null {
  const map = TABLES[table]!
  const columns = BASE_TABLES.has(table) && published ? Object.keys(published).filter((c) => c in published) : map.columns
  const prev = pick(published, columns)
  if (!prev) {
    if (BASE_TABLES.has(table)) return null
    const full: Record<string, Value> = {}
    for (const c of map.columns) full[c] = values[c] ?? null
    return { table, label, kind: 'insert', values: full, key: map.key, changed: map.columns.filter((c) => !map.key.includes(c)), previous: null }
  }
  const changed: string[] = []
  for (const c of Object.keys(values)) {
    if (map.key.includes(c) || !columns.includes(c)) continue
    const next = values[c] ?? null
    const was = prev[c] ?? null
    if (same(next, was)) continue
    if (map.prose?.includes(c)) {
      // A published sentence stays while it still says the right thing. A null is filled.
      if (next === null) continue
      if (was !== null && !factChanges.has(c)) continue
    }
    changed.push(c)
  }
  if (!changed.length) return null
  const merged: Record<string, Value> = { ...prev }
  for (const c of changed) merged[c] = values[c] ?? null
  return { table, label, kind: 'update', values: merged, key: map.key, changed, previous: prev }
}

/** A link row, such as a brand on an item: inserted when absent, left when present. */
export async function linkOps(table: string, label: string, wanted: Record<string, Value>[], scope: Record<string, Value>, factChanges = new Set<string>()): Promise<RowOp[]> {
  const map = TABLES[table]!
  const have = await rows(table, scope)
  const byKey = new Map(have.map((r) => [keyOf(pick(r, map.columns)!, map.key), r]))
  const out: RowOp[] = []
  for (const w of wanted) {
    const op = rowOp(table, label, w, byKey.get(keyOf(w, map.key)) ?? null, factChanges)
    if (op) out.push(op)
  }
  return out
}

function changesOf(draft: Draft): Set<string> {
  return new Set(Object.entries((draft as { changed?: Record<string, string | null> }).changed ?? {}).filter(([, why]) => !!why).map(([k]) => k))
}

export type ItemContext = { image: string | null; candidateName: string }

export async function planItem(draft: ItemDraft, ctx: ItemContext, maxChunk = 99): Promise<Plan> {
  const game = GAME_ID
  const id = draft.id
  const base = { item_id: id, game_id: game }
  const ops: RowOp[] = []
  const refs: Ref[] = []
  const notes: string[] = []
  const on = (table: string) => TABLES[table]!.chunk <= maxChunk
  const label = (table: string) => `${id} · ${table}`

  const published = (await rows('items', { id, game_id: game }))[0] ?? null
  const item = rowOp('items', label('items'), {
    id, game_id: game, dlc_id: draft.dlc_id, slug: draft.slug, name: draft.name, item_type_id: draft.item_type_id, subtype_id: draft.subtype_id,
    character_id: draft.character_id, plain: draft.plain, projectile_min: draft.projectile_min, projectile_max: draft.projectile_max,
    summary: draft.summary, description: draft.description, notes: draft.notes,
  }, published, changesOf(draft))
  if (item) ops.push(item)
  if (draft.dlc_id) refs.push({ table: 'dlcs', where: { id: draft.dlc_id, game_id: game }, label: `dlc ${draft.dlc_id}` })
  if (draft.subtype_id) refs.push({ table: 'item_subtypes', where: { id: draft.subtype_id, item_type_id: draft.item_type_id }, label: `subtype ${draft.item_type_id}/${draft.subtype_id}` })
  if (draft.character_id) refs.push({ table: 'characters', where: { id: draft.character_id, game_id: game }, label: `character ${draft.character_id}` })

  if (ctx.image && on('item_images')) ops.push(...(await linkOps('item_images', label('item_images'), [{ ...base, kind: 'card', path: siteImagePath(ctx.image) }], base)))
  if (on('item_manufacturers')) {
    ops.push(...(await linkOps('item_manufacturers', label('item_manufacturers'), draft.manufacturers.map((m) => ({ ...base, manufacturer_id: m })), base)))
    for (const m of draft.manufacturers) refs.push({ table: 'game_manufacturers', where: { game_id: game, manufacturer_id: m }, label: `manufacturer ${m} in ${game}` })
  }
  if (on('item_rarities')) {
    ops.push(...(await linkOps('item_rarities', label('item_rarities'), draft.rarities.map((r) => ({ ...base, rarity_id: r })), base)))
    for (const r of draft.rarities) refs.push({ table: 'game_rarities', where: { game_id: game, rarity_id: r }, label: `rarity ${r} in ${game}` })
  }
  if (on('item_elements')) {
    // A tech-rating spread left null is filled later; a stored spread is not cleared by a missing one.
    const have = await rows('item_elements', base)
    for (const e of draft.elements) {
      const prev = have.find((h) => h.element_id === e.element_id) ?? null
      const values = { ...base, element_id: e.element_id, multiplier_min: e.multiplier_min ?? (prev?.multiplier_min as Value) ?? null, multiplier_max: e.multiplier_max ?? (prev?.multiplier_max as Value) ?? null }
      const op = rowOp('item_elements', label('item_elements'), values, prev, new Set())
      if (op) ops.push(op)
      refs.push({ table: 'game_elements', where: { game_id: game, element_id: e.element_id }, label: `element ${e.element_id} in ${game}` })
    }
  }
  if (on('item_references')) ops.push(...(await linkOps('item_references', label('item_references'), draft.references.map((url) => ({ ...base, url })), base)))

  if (on('item_rolls') && draft.roll && draft.roll.level !== null && draft.item_type_id !== 'class-mod' && draft.item_type_id !== 'artifact') {
    const r = draft.roll
    const isWeapon = draft.item_type_id === 'weapon'
    const isShield = draft.item_type_id === 'shield'
    const values: Record<string, Value> = {
      ...base,
      item_type_id: draft.item_type_id,
      level: r.level,
      damage: r.damage,
      accuracy: isWeapon ? r.accuracy : null,
      fire_rate: isWeapon ? r.fire_rate : null,
      magazine: isWeapon ? r.magazine : null,
      capacity: isShield ? r.capacity : null,
      recharge_rate: isShield ? r.recharge_rate : null,
      recharge_delay: isShield ? r.recharge_delay : null,
      element_id: r.element_id,
      projectiles: isWeapon ? r.projectiles : null,
      multiplier: r.element_id ? r.multiplier : null,
    }
    ops.push(...(await linkOps('item_rolls', label('item_rolls'), [values], base)))
  }
  if (on('item_stat_ranges')) {
    ops.push(...(await linkOps('item_stat_ranges', label('item_stat_ranges'), draft.stat_ranges.map((s) => ({ ...base, item_type_id: draft.item_type_id, card_stat_id: s.card_stat_id, value_min: s.value_min, value_max: s.value_max })), base)))
    for (const s of draft.stat_ranges) refs.push({ table: 'item_type_card_stats', where: { item_type_id: draft.item_type_id, card_stat_id: s.card_stat_id }, label: `card stat ${s.card_stat_id} on ${draft.item_type_id}` })
  }
  if (on('item_skills') && draft.character_id) {
    ops.push(...(await linkOps('item_skills', label('item_skills'), draft.skills.map((s) => ({ ...base, character_id: draft.character_id, skill_id: s.skill_id, points: s.points })), base)))
    for (const s of draft.skills) refs.push({ table: 'skills', where: { id: s.skill_id, character_id: draft.character_id, game_id: game }, label: `skill ${draft.character_id}/${s.skill_id}` })
  }
  if (on('item_abilities')) ops.push(...(await linkOps('item_abilities', label('item_abilities'), draft.abilities.map((name, i) => ({ ...base, position: i + 1, name })), base)))
  if (on('item_flavours')) {
    const flavours = draft.flavours.filter((f) => f.summary)
    if (draft.flavours.length !== flavours.length) notes.push(`${draft.flavours.length - flavours.length} flavour line(s) have no summary and were left out.`)
    ops.push(...(await linkOps('item_flavours', label('item_flavours'), flavours.map((f, i) => ({ ...base, position: i + 1, kind: f.kind, quote: f.quote, summary: f.summary, description: f.description, notes: f.notes, self: f.self })), base, changesOf(draft))))
  }
  if (on('prefixes')) ops.push(...(await linkOps('prefixes', label('prefixes'), draft.prefixes.map((p) => ({ ...base, name: p.name, summary: p.summary })), base)))
  if (on('aliases')) ops.push(...(await linkOps('aliases', label('aliases'), draft.aliases.filter((a) => a && a !== draft.name).map((name) => ({ ...base, name })), base)))
  if (on('keywords')) {
    const published = new Set((await planDeps.rows('keywords', {})).map((k) => String(k.keyword)))
    const ownKeywords = new Set(draft.keywords.map((k) => k.keyword))
    const tags = draft.tags.map((t) => t.toLowerCase().trim()).filter((t) => t && !published.has(t) && !ownKeywords.has(t))
    ops.push(...(await linkOps('item_tags', label('item_tags'), tags.map((keyword) => ({ ...base, keyword })), base)))
    for (const k of draft.keywords) {
      if (published.has(k.keyword)) continue
      const target: Record<string, Value> = { keyword: k.keyword, effect_id: null, element_id: null, manufacturer_id: null, rarity_id: null, family_id: null, rank_id: null, class_id: null, item_type_id: null, subtype_id: null, character_id: null, game_id: null }
      if (k.target_kind === 'subtype') {
        const [type, sub] = k.target_id.includes('/') ? k.target_id.split('/') : [k.item_type_id ?? draft.item_type_id, k.target_id]
        target.item_type_id = type!
        target.subtype_id = sub!
      } else if (k.target_kind === 'character') {
        target.character_id = k.target_id
        target.game_id = game
      } else target[`${k.target_kind}_id`] = k.target_id
      ops.push(...(await linkOps('keywords', `${k.keyword} · keywords`, [target], { keyword: k.keyword })))
      const refTable: Record<string, string> = { effect: 'effects', element: 'elements', manufacturer: 'manufacturers', rarity: 'rarities', family: 'families', rank: 'ranks', class: 'classes' }
      if (k.target_kind === 'subtype') refs.push({ table: 'item_subtypes', where: { id: target.subtype_id as string, item_type_id: target.item_type_id as string }, label: `keyword ${k.keyword} → subtype ${target.item_type_id}/${target.subtype_id}` })
      else if (k.target_kind === 'character') refs.push({ table: 'characters', where: { id: k.target_id, game_id: game }, label: `keyword ${k.keyword} → character ${k.target_id}` })
      else if (refTable[k.target_kind]) refs.push({ table: refTable[k.target_kind]!, where: { id: k.target_id }, label: `keyword ${k.keyword} → ${k.target_kind} ${k.target_id}` })
    }
  }
  if (on('parts') && draft.parts.length) {
    for (const p of draft.parts) {
      const partKey = { id: p.part_id, item_type_id: draft.item_type_id, slot_id: p.slot_id }
      const prev = (await rows('parts', partKey))[0] ?? null
      const op = rowOp('parts', `${p.part_id} · parts`, { ...partKey, subtype_id: p.subtype_id, manufacturer_id: p.manufacturer_id, name: p.name, summary: p.summary }, prev, new Set())
      if (op) ops.push(op)
      refs.push({ table: 'part_slots', where: { id: p.slot_id, item_type_id: draft.item_type_id }, label: `part slot ${draft.item_type_id}/${p.slot_id}` })
      ops.push(...(await linkOps('part_modifiers', `${p.part_id} · part_modifiers`, p.modifiers.map((line, i) => ({ part_id: p.part_id, item_type_id: draft.item_type_id, slot_id: p.slot_id, position: i + 1, line })), { part_id: p.part_id, item_type_id: draft.item_type_id, slot_id: p.slot_id })))
    }
    const slots = new Map(draft.part_slots.map((s) => [s.slot_id, s]))
    for (const p of draft.parts) if (!slots.has(p.slot_id)) slots.set(p.slot_id, { slot_id: p.slot_id, min_count: p.required ? 1 : 0, max_count: 1 })
    ops.push(...(await linkOps('item_part_slots', label('item_part_slots'), [...slots.values()].map((s) => ({ ...base, item_type_id: draft.item_type_id, slot_id: s.slot_id, min_count: s.min_count, max_count: Math.max(1, s.max_count) })), base)))
    ops.push(...(await linkOps('item_parts', label('item_parts'), draft.parts.map((p) => ({ ...base, item_type_id: draft.item_type_id, part_id: p.part_id, slot_id: p.slot_id, required: p.required })), base)))
  }
  if (on('drops')) {
    const wanted: Record<string, Value>[] = []
    const none = { enemy_id: null, location_id: null, mission_id: null, pool_id: null }
    const { resolveRefs } = await import('./resolve.ts')
    const unresolved: { name: string }[] = []
    const kinds: [('enemy' | 'location' | 'mission'), { id: string | null; name: string }[], string][] = [['enemy', draft.drops.enemies, 'enemy_id'], ['location', draft.drops.locations, 'location_id'], ['mission', draft.drops.missions, 'mission_id']]
    for (const [kind, list, column] of kinds) {
      for (const ref of list) {
        const refIds = ref.id ? [ref.id] : await resolveRefs(kind, ref.name, draft.dlc_id ?? null)
        // Two names for one row (Crawmerax and Crawmerax the Invincible) are one drop.
        for (const refId of refIds) if (!wanted.some((w) => w[column] === refId)) wanted.push({ ...base, ...none, [column]: refId })
        if (!refIds.length) unresolved.push(ref)
      }
    }
    for (const p of draft.drops.pools) wanted.push({ ...base, ...none, pool_id: p })
    if (unresolved.length) notes.push(`Not written as drops until they are catalogue rows: ${unresolved.map((r) => r.name).join(', ')}.`)
    ops.push(...(await linkOps('drops', label('drops'), wanted, base)))
    for (const w of wanted) {
      if (w.enemy_id) refs.push({ table: 'enemies', where: { id: w.enemy_id, game_id: game }, label: `enemy ${w.enemy_id}` })
      if (w.location_id) refs.push({ table: 'locations', where: { id: w.location_id, game_id: game }, label: `location ${w.location_id}` })
      if (w.mission_id) refs.push({ table: 'missions', where: { id: w.mission_id, game_id: game }, label: `mission ${w.mission_id}` })
      if (w.pool_id) refs.push({ table: 'pools', where: { id: w.pool_id, game_id: game }, label: `pool ${w.pool_id}` })
    }
    for (const removed of draft.drops_removed ?? []) {
      const key: Record<string, Value> = { ...base, ...none, ...removed }
      const have = await rows('drops', base)
      const hit = have.find((h) => ['enemy_id', 'location_id', 'mission_id', 'pool_id'].every((k) => (h[k] ?? null) === (key[k as keyof typeof key] ?? null)))
      if (hit) ops.push({ table: 'drops', label: label('drops'), kind: 'delete', values: pick(hit, TABLES.drops!.columns)!, key: TABLES.drops!.key, changed: [], previous: pick(hit, TABLES.drops!.columns) })
    }
  }
  return { entry: id, ops, refs, notes }
}

export async function planDraft(draft: Draft, ctx: ItemContext, maxChunk = 99): Promise<Plan> {
  if (draft.kind === 'item') return planItem(draft, ctx, maxChunk)
  const { planOther } = await import('./plan-other.ts')
  return planOther(draft, maxChunk, ctx)
}

/** Every table and column the plan writes must be in db/schema.sql. */
export function checkAgainstSchema(ops: RowOp[]): string[] {
  const tables = schemaTables()
  const problems: string[] = []
  for (const op of ops) {
    const t = tables.get(op.table)
    if (!t) {
      problems.push(`catalogue.${op.table} is not in db/schema.sql.`)
      continue
    }
    for (const c of Object.keys(op.values)) if (!t.columns.some((col) => col.name === c)) problems.push(`catalogue.${op.table}.${c} is not in db/schema.sql.`)
  }
  return [...new Set(problems)]
}

/** A reference absent from both the existing catalogue and the batch. */
export async function missingReferences(plans: Plan[]): Promise<string[]> {
  const inBatch = new Set<string>()
  for (const p of plans) for (const op of p.ops) if (op.kind !== 'delete') inBatch.add(`${op.table}:${JSON.stringify(Object.fromEntries(Object.entries(op.values).sort()))}`)
  const batchHas = (ref: Ref) =>
    plans.some((p) => p.ops.some((op) => op.table === ref.table && op.kind !== 'delete' && Object.entries(ref.where).every(([k, v]) => same(op.values[k], v))))
  const out: string[] = []
  for (const p of plans) {
    for (const ref of p.refs) {
      if (batchHas(ref)) continue
      const found = await rows(ref.table, ref.where)
      if (!found.length) out.push(`${p.entry}: ${ref.label} is not in the catalogue or in this batch.`)
    }
  }
  return [...new Set(out)]
}

/**
 * Two entries in one batch that write the same row differently. Entries are told apart by their
 * plan, not their id: two drafts with the same id are exactly the case to catch.
 */
export function conflictingEdits(plans: Plan[]): string[] {
  const seen = new Map<string, { plan: Plan; entry: string; values: string }>()
  const out: string[] = []
  for (const p of plans) {
    for (const op of p.ops) {
      const k = `${op.table}:${op.key.map((c) => String(op.values[c])).join('|')}`
      const v = JSON.stringify(op.values)
      const prior = seen.get(k)
      if (prior && prior.plan !== p && prior.values !== v) out.push(`${prior.entry} and ${p.entry} both change catalogue.${op.table} ${op.key.map((c) => op.values[c]).join(' / ')} differently.`)
      seen.set(k, { plan: p, entry: p.entry, values: v })
    }
  }
  return out
}

export function sortOps(ops: RowOp[]): RowOp[] {
  return [...ops].sort((a, b) => ORDER.indexOf(a.table) - ORDER.indexOf(b.table) || a.label.localeCompare(b.label) || JSON.stringify(a.key.map((k) => a.values[k])).localeCompare(JSON.stringify(b.key.map((k) => b.values[k]))))
}

export { slugify }
