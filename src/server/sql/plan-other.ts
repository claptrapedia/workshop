import { linkOps, planDeps, rowOp, type ItemContext, type Plan, type Ref, type RowOp } from './plan.ts'
import { siteImagePath } from '../images.ts'
import { resolveRefs } from './resolve.ts'
import { GAME_ID } from '../../shared/vocab.ts'
import type { Draft } from '../../shared/draft.ts'

/** Enemies, locations and missions (chunk 9), and the null descriptions of base rows (chunk 12). */

function changes(draft: Draft): Set<string> {
  return new Set(Object.keys(draft.changed ?? {}))
}

export async function planOther(draft: Draft, _maxChunk = 99, ctx: ItemContext | null = null): Promise<Plan> {
  const game = GAME_ID
  const ops: RowOp[] = []
  const refs: Ref[] = []
  const notes: string[] = []
  if (draft.kind === 'enemy' || draft.kind === 'location' || draft.kind === 'mission') {
    const table = draft.kind === 'enemy' ? 'enemies' : draft.kind === 'location' ? 'locations' : 'missions'
    const published = (await planDeps.rows(table, { id: draft.id, game_id: game }))[0] ?? null
    const values: Record<string, string | number | boolean | null> = { id: draft.id, game_id: game, dlc_id: draft.dlc_id, slug: draft.slug, name: draft.name, summary: draft.summary, description: draft.description }
    if (draft.kind === 'enemy') {
      values.kind = draft.enemy_kind
      values.family_id = draft.family_id
      values.rank_id = draft.rank_id
      if (draft.family_id) refs.push({ table: 'families', where: { id: draft.family_id }, label: `family ${draft.family_id}` })
      if (draft.rank_id) refs.push({ table: 'ranks', where: { id: draft.rank_id }, label: `rank ${draft.rank_id}` })
    }
    if (draft.kind === 'mission') values.story = draft.story
    const op = rowOp(table, `${draft.id} · ${table}`, values, published, changes(draft))
    if (op) ops.push(op)
    // The card the enemy's row matched, as the WebP the site serves. Only when the file exists.
    if (draft.kind === 'enemy' && ctx?.image) {
      const base = { enemy_id: draft.id, game_id: game }
      ops.push(...(await linkOps('enemy_images', `${draft.id} · enemy_images`, [{ ...base, kind: 'card', path: siteImagePath(ctx.image) }], base)))
    }
    if (draft.dlc_id) refs.push({ table: 'dlcs', where: { id: draft.dlc_id, game_id: game }, label: `dlc ${draft.dlc_id}` })
    if (draft.kind === 'mission') {
      const have = await planDeps.rows('mission_enemies', { mission_id: draft.id, game_id: game })
      const linked = new Set<string>()
      for (const e of draft.enemies) {
        const enemyIds = e.id ? [e.id] : await resolveRefs('enemy', e.name, draft.dlc_id ?? null)
        if (!enemyIds.length) {
          notes.push(`${e.name} is not an enemy row yet, so no mission_enemies row was written for it.`)
          continue
        }
        for (const enemyId of enemyIds) {
          if (linked.has(enemyId)) continue
          linked.add(enemyId)
          if (have.some((h) => h.enemy_id === enemyId)) continue
          const link = rowOp('mission_enemies', `${draft.id} · mission_enemies`, { mission_id: draft.id, game_id: game, enemy_id: enemyId }, null, new Set())
          if (link) ops.push(link)
          refs.push({ table: 'enemies', where: { id: enemyId, game_id: game }, label: `enemy ${enemyId}` })
        }
      }
    }
    return { entry: draft.id, ops, refs, notes }
  }
  if (draft.kind === 'base') {
    const key: Record<string, string> = { id: draft.id }
    if (['playthroughs', 'characters', 'skill_trees', 'action_skills', 'skills'].includes(draft.table)) key.game_id = game
    if (['skill_trees', 'action_skills', 'skills'].includes(draft.table) && draft.character_id) key.character_id = draft.character_id
    if (draft.table === 'item_subtypes' && draft.character_id) key.item_type_id = draft.character_id
    const published = (await planDeps.rows(draft.table, key))[0] ?? null
    if (!published) {
      notes.push(`catalogue.${draft.table} ${draft.id} is not published, so there is no description to fill.`)
      return { entry: draft.id, ops, refs, notes }
    }
    const values: Record<string, string | number | boolean | null> = { ...key, description: draft.description }
    if (draft.table === 'elements') values.card_line = draft.card_line
    const op = rowOp(draft.table, `${draft.id} · ${draft.table}`, values, published, changes(draft))
    if (op) ops.push(op)
    return { entry: `${draft.table}:${draft.id}`, ops, refs, notes }
  }
  throw new Error('Unknown draft kind.')
}
