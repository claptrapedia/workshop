import { itemType } from './vocab.ts'

/** The list group a row sits in, such as weapon/smg, class-mod/lilith or enemy/Bandits. */
export function groupKey(r: { group: string; subtype: string | null; characterId: string | null; family: string | null }): string {
  const type = itemType(r.group)
  if (type && type.subtypes.length) return `${r.group}/${r.subtype ?? '-'}`
  if (r.group === 'class-mod' || r.group === 'artifact') return `${r.group}/${r.characterId ?? '-'}`
  if (r.group === 'enemy') return `enemy/${r.family ?? '-'}`
  return r.group
}

export function topGroup(key: string): string {
  return key.split('/')[0] ?? key
}
