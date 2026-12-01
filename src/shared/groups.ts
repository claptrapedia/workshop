import { characterLabel, groupLabel, itemType } from './vocab.ts'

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

/** A group key in words: Weapons → SMG, Artifacts → Roland, Enemies → Bandits, Locations. */
export function groupKeyLabel(key: string): string {
  const [top, sub] = key.split('/') as [string, string | undefined]
  const type = itemType(top)
  const topLabel = type?.plural ?? groupLabel(top)
  if (sub === undefined) return topLabel
  const none = sub === '-'
  if (type && type.subtypes.length) return `${topLabel} → ${none ? 'No subtype' : (type.subtypes.find((s) => s.id === sub)?.label ?? sub)}`
  if (top === 'class-mod' || top === 'artifact') return `${topLabel} → ${none ? 'No character' : characterLabel(sub)}`
  if (top === 'enemy') return `${topLabel} → ${none ? 'No family' : sub}`
  return `${topLabel} → ${sub}`
}

