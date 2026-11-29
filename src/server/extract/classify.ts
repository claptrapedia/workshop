import { slugify } from '../../shared/vocab.ts'

/**
 * The bucket rule from the specification's candidate section. Input is the lowercase
 * asset path, the class (last segment), the extract category and the display name.
 */

export type Bucket = {
  group: string
  itemType: string | null
  subtype: string | null
  characterId: string | null
}

/** The grenade subtypes the candidate rule reads from the PartName. `MOD` and `Tech` have none. */
const GRENADE_IDS = new Set(['contact', 'sticky', 'rubberized', 'bouncing-bettie', 'proximity-mine', 'longbow', 'mirv', 'rain'])
const PLAYERS = ['roland', 'lilith', 'mordecai', 'brick'] as const
const PLAYER_SET = new Set<string>(PLAYERS)

const WEAPON_PACKAGE: Record<string, string> = {
  gd_weap_repeater_pistol: 'repeater-pistol',
  gd_weap_machine_pistol: 'repeater-pistol',
  gd_weap_revolver_pistol: 'revolver',
  gd_weap_patrol_smg: 'smg',
  gd_weap_combat_rifle: 'combat-rifle',
  gd_weap_support_machinegun: 'combat-rifle',
  gd_weap_combat_shotgun: 'shotgun',
  gd_weap_assault_shotgun: 'shotgun',
  gd_weap_sniper_rifle: 'sniper-rifle',
  gd_weap_sniper_rifle_semiauto: 'sniper-rifle',
  gd_weap_rocket_launcher: 'rocket-launcher',
  gd_weap_grenade_launcher: 'rocket-launcher',
  gd_weap_alien_rifle: 'eridian-weapon',
}

const FILE_TOKEN: [string, string][] = [
  ['titleu_repeater_', 'repeater-pistol'],
  ['titleu_smg_', 'smg'],
  ['titleu_supportmg_', 'combat-rifle'],
  ['titleu_semiautosniper_', 'sniper-rifle'],
]

/** A loyalty prefix takes its character from the body that lists it. */
const LOYALTY: Record<string, string> = {
  pangolin: 'brick',
  tediore: 'brick',
  torgue: 'brick',
  dahl: 'lilith',
  eridian: 'lilith',
  maliwan: 'lilith',
  anshin: 'mordecai',
  hyperion: 'mordecai',
  jakobs: 'mordecai',
  atlas: 'roland',
  sands: 'roland',
  vladof: 'roland',
}

export function classModCharacter(file: string): string | null {
  const stem = file.toLowerCase()
  for (const id of PLAYERS) {
    if (stem.includes(`_${id}_`) || stem.endsWith(`_${id}`)) return id
  }
  const loyalty = /^prefix_loyalty_([a-z]+)/.exec(stem)
  if (loyalty) return LOYALTY[loyalty[1] ?? ''] ?? null
  return null
}

export function weaponSubtype(pathKey: string): string | null {
  if (pathKey.includes('deletedelete')) return null
  const parts = pathKey.split('.')
  const pkg = parts[0] ?? ''
  const segment = parts[1] ?? ''
  const file = parts[parts.length - 1] ?? ''
  for (const [token, subtype] of FILE_TOKEN) if (file.includes(token)) return subtype
  if (segment.startsWith('title_eridan')) return 'eridian-weapon'
  return WEAPON_PACKAGE[pkg] ?? null
}

const NAME_GROUP: Bucket = { group: 'equipment_name', itemType: null, subtype: null, characterId: null }

export function classify(input: { className: string; pathKey: string; category: string; name: string }): Bucket {
  const parts = input.pathKey.split('.')
  const pkg = parts[0] ?? ''
  const segment = parts[1] ?? ''
  const file = parts[parts.length - 1] ?? ''
  const kind = input.className
  const isPrefix = segment.startsWith('prefix')
  const isTitle = segment.startsWith('title')
  const commandDeck = pkg === 'gd_commanddecks' || pkg === 'dlc3_gd_commanddecks'

  if (kind === 'WeaponNamePartDefinition') {
    if (!isTitle || pkg === 'gd_weap_names_shared') return NAME_GROUP
    return { group: 'weapon', itemType: 'weapon', subtype: weaponSubtype(input.pathKey), characterId: null }
  }

  if (kind === 'ItemNamePartDefinition') {
    if (commandDeck && isPrefix) {
      return { group: 'class-mod', itemType: 'class-mod', subtype: null, characterId: classModCharacter(file) }
    }
    if (!isTitle) return NAME_GROUP
    if (pkg === 'gd_shields' || pkg === 'dlc3_gd_item_uniqueparts') {
      return { group: 'shield', itemType: 'shield', subtype: null, characterId: null }
    }
    if (pkg === 'gd_tunercuffs') {
      const sub = slugify(input.name)
      return { group: 'grenade-mod', itemType: 'grenade-mod', subtype: GRENADE_IDS.has(sub) ? sub : null, characterId: null }
    }
    return NAME_GROUP
  }

  if (kind === 'ItemDefinition' && pkg === 'gd_elementalupgrade' && PLAYER_SET.has(segment)) {
    return { group: 'artifact', itemType: 'artifact', subtype: null, characterId: segment }
  }

  if (kind === 'AIPawnBalanceDefinition') return { group: 'enemy', itemType: null, subtype: null, characterId: null }

  if (kind === 'TeleportOutpostLookupObject' || kind === 'EmergencyTeleportOutpostDefinition') {
    return { group: 'location', itemType: null, subtype: null, characterId: null }
  }

  if (kind === 'MissionDefinition') return { group: 'mission', itemType: null, subtype: null, characterId: null }

  if (kind === 'PlayerClassDefinition') {
    const player = playerFromPath(input.pathKey)
    if (player) return { group: 'character', itemType: null, subtype: null, characterId: player.id }
    return { group: 'character_class', itemType: null, subtype: null, characterId: null }
  }

  return { group: input.category || 'unknown', itemType: null, subtype: null, characterId: null }
}

export function playerFromPath(pathKey: string): { id: string; name: string } | null {
  const match = /characterclass_(roland|lilith|mordecai|brick)$/.exec(pathKey.toLowerCase())
  const id = match?.[1]
  if (!id) return null
  return { id, name: id[0]!.toUpperCase() + id.slice(1) }
}

/** The family label groups enemies on the list. It is the path segment after the package. */
export function familyLabel(pathOriginal: string, group: string): string | null {
  if (group !== 'enemy') return null
  return pathOriginal.split('.')[1] || null
}

export function isNamedEnemy(pathOriginal: string, group: string): boolean {
  if (group !== 'enemy') return false
  return pathOriginal.split('.').some((segment) => segment.toLowerCase() === 'named')
}
