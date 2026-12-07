/**
 * Ids already published by the database repo's base migration. The candidate rule
 * and the type correction use them. The live values are read from PostgreSQL when the
 * app needs names or summaries; these lists only decide buckets.
 */

export const GAME_ID = 'borderlands'
export const GAME_LABEL = 'Borderlands 1'
export const EXTRACT_ID = 'extract-20261110-124546-348467'

export type Option = { id: string; label: string }

export const WEAPON_SUBTYPES: Option[] = [
  { id: 'repeater-pistol', label: 'Repeater pistol' },
  { id: 'revolver', label: 'Revolver' },
  { id: 'smg', label: 'SMG' },
  { id: 'combat-rifle', label: 'Combat rifle' },
  { id: 'shotgun', label: 'Shotgun' },
  { id: 'sniper-rifle', label: 'Sniper rifle' },
  { id: 'rocket-launcher', label: 'Rocket launcher' },
  { id: 'eridian-weapon', label: 'Eridian weapon' },
]

export const SHIELD_SUBTYPES: Option[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'resistance', label: 'Resistance' },
  { id: 'healing', label: 'Healing' },
  { id: 'wave', label: 'Wave' },
  { id: 'nova', label: 'Nova' },
  { id: 'health-boost', label: 'Health boost' },
]

export const GRENADE_SUBTYPES: Option[] = [
  { id: 'contact', label: 'Contact' },
  { id: 'sticky', label: 'Sticky' },
  { id: 'rubberized', label: 'Rubberized' },
  { id: 'bouncing-bettie', label: 'Bouncing Betty' },
  { id: 'proximity-mine', label: 'Proximity mine' },
  { id: 'longbow', label: 'Longbow' },
  { id: 'mirv', label: 'MIRV' },
  { id: 'rain', label: 'Rain' },
  { id: 'transfusion', label: 'Transfusion' },
]

export type ItemTypeId = 'weapon' | 'shield' | 'grenade-mod' | 'class-mod' | 'artifact'

export const ITEM_TYPES: { id: ItemTypeId; label: string; plural: string; folder: string; subtypes: Option[] }[] = [
  { id: 'weapon', label: 'Weapon', plural: 'Weapons', folder: 'weapons', subtypes: WEAPON_SUBTYPES },
  { id: 'shield', label: 'Shield', plural: 'Shields', folder: 'shields', subtypes: SHIELD_SUBTYPES },
  { id: 'grenade-mod', label: 'Grenade mod', plural: 'Grenade mods', folder: 'grenade-mods', subtypes: GRENADE_SUBTYPES },
  { id: 'class-mod', label: 'Class mod', plural: 'Class mods', folder: 'class-mods', subtypes: [] },
  { id: 'artifact', label: 'Artifact', plural: 'Artifacts', folder: 'artifacts', subtypes: [] },
]

export const ITEM_TYPE_IDS = new Set<string>(ITEM_TYPES.map((type) => type.id))

/** Rows with a card image in src/data/img: every item type, and enemies (under enemies/<family>/). */
export function takesCardImage(group: string): boolean {
  return ITEM_TYPE_IDS.has(group) || group === 'enemy'
}

export function itemType(id: string | null | undefined) {
  return ITEM_TYPES.find((type) => type.id === id) ?? null
}

export function subtypeLabel(typeId: string | null | undefined, subtypeId: string | null | undefined): string {
  if (!subtypeId) return 'No subtype'
  return itemType(typeId)?.subtypes.find((sub) => sub.id === subtypeId)?.label ?? subtypeId
}

export const CHARACTERS: Option[] = [
  { id: 'roland', label: 'Roland' },
  { id: 'lilith', label: 'Lilith' },
  { id: 'mordecai', label: 'Mordecai' },
  { id: 'brick', label: 'Brick' },
]

export function characterLabel(id: string | null | undefined): string {
  if (!id) return 'No character'
  return CHARACTERS.find((c) => c.id === id)?.label ?? id
}

/** The groups on the library list, in order. Item types first, then the other records. */
export const GROUPS: { id: string; label: string }[] = [
  ...ITEM_TYPES.map((type) => ({ id: type.id, label: type.plural })),
  { id: 'enemy', label: 'Enemies' },
  { id: 'character', label: 'Characters' },
  { id: 'location', label: 'Locations' },
  { id: 'mission', label: 'Missions' },
  { id: 'skill', label: 'Skills' },
  { id: 'manufacturer', label: 'Manufacturers' },
]

export const WORKING_GROUPS = new Set(GROUPS.map((g) => g.id))

export function groupLabel(id: string): string {
  return GROUPS.find((g) => g.id === id)?.label ?? id.replace(/_/g, ' ')
}

export const ORIGINS: Record<string, { label: string; dlcId: string | null }> = {
  '': { label: 'Base game', dlcId: null },
  dlc1: { label: 'Zombie Island', dlcId: 'zombie-island' },
  dlc2: { label: 'Underdome', dlcId: 'underdome' },
  dlc3: { label: 'General Knoxx', dlcId: 'general-knoxx' },
  dlc4: { label: 'Robot Revolution', dlcId: 'robot-revolution' },
}

export function originLabel(hint: string | null | undefined): string {
  if (hint === 'manual') return 'Added by hand'
  return ORIGINS[hint ?? '']?.label ?? hint ?? 'Base game'
}

/** Lowercase kebab-case, as `catalogue.slug` wants it. */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’.]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export type Status = 'not_started' | 'drafted' | 'approved' | 'exported' | 'needs_attention'

export const STATUS_FILTERS: { id: Status; label: string }[] = [
  { id: 'not_started', label: 'Not started' },
  { id: 'drafted', label: 'Drafted' },
  { id: 'exported', label: 'Exported' },
  { id: 'needs_attention', label: 'Needs attention' },
]
