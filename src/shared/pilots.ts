export type PilotScope = {
  kind: 'manufacturer' | 'element'
  value: string
}

export type Pilot = {
  path: string
  kind: string
  noun: string
  itemType: 'weapon' | 'shield' | 'grenade-mod' | 'class-mod' | 'artifact'
  lootlemon: string
  subtype: string | null
  scopes: PilotScope[]
}

export const PILOTS: Pilot[] = [
  {
    path: 'titlem_maliwan1_hellfire',
    kind: 'Maliwan SMG',
    noun: 'weapon',
    itemType: 'weapon',
    lootlemon: '/weapon/',
    subtype: null,
    scopes: [
      { kind: 'manufacturer', value: 'maliwan' },
      { kind: 'element', value: 'incendiary' },
    ],
  },
  {
    path: 'titleu_ninetoes_theclipper',
    kind: 'repeater pistol',
    noun: 'weapon',
    itemType: 'weapon',
    lootlemon: '/weapon/',
    subtype: null,
    scopes: [],
  },
  {
    path: 'title_tediore1_healingshield',
    kind: 'Tediore shield',
    noun: 'shield',
    itemType: 'shield',
    lootlemon: '/shield/',
    subtype: 'healing',
    scopes: [{ kind: 'manufacturer', value: 'tediore' }],
  },
  {
    path: 'title_transfusion',
    kind: 'transfusion grenade mod',
    noun: 'grenade mod',
    itemType: 'grenade-mod',
    lootlemon: '/grenade-mod/',
    subtype: null,
    scopes: [],
  },
  {
    path: 'title_fireball',
    kind: 'Eridian weapon',
    noun: 'weapon',
    itemType: 'weapon',
    lootlemon: '/weapon/',
    subtype: null,
    scopes: [],
  },
  {
    path: 'lilith.shock_level_1',
    kind: 'Lilith artifact',
    noun: 'artifact',
    itemType: 'artifact',
    lootlemon: '/artifact/',
    subtype: null,
    scopes: [{ kind: 'element', value: 'shock' }],
  },
  {
    path: 'prefix_lilith_catalyst',
    kind: 'Lilith class mod',
    noun: 'class mod',
    itemType: 'class-mod',
    lootlemon: '/class-mod/',
    subtype: null,
    scopes: [],
  },
]

export function pilotForPath(path: string): Pilot | null {
  const lower = path.toLowerCase()
  return PILOTS.find((pilot) => lower.includes(pilot.path)) ?? null
}
