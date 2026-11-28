export type PilotScope = {
  kind: 'manufacturer' | 'element'
  value: string
}

export type Pilot = {
  path: string
  kind: string
  noun: 'weapon' | 'shield'
  lootlemon: '/weapon/' | '/shield/'
  scopes: PilotScope[]
}

export const PILOTS: Pilot[] = [
  {
    path: 'titlem_maliwan1_hellfire',
    kind: 'Maliwan SMG',
    noun: 'weapon',
    lootlemon: '/weapon/',
    scopes: [
      { kind: 'manufacturer', value: 'maliwan' },
      { kind: 'element', value: 'incendiary' },
    ],
  },
  {
    path: 'titleu_ninetoes_theclipper',
    kind: 'repeater pistol',
    noun: 'weapon',
    lootlemon: '/weapon/',
    scopes: [],
  },
  {
    path: 'title_tediore1_healingshield',
    kind: 'Tediore shield',
    noun: 'shield',
    lootlemon: '/shield/',
    scopes: [{ kind: 'manufacturer', value: 'tediore' }],
  },
]

export function pilotForPath(path: string): Pilot | null {
  const lower = path.toLowerCase()
  return PILOTS.find((pilot) => lower.includes(pilot.path)) ?? null
}
