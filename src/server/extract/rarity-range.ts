import { str } from './read.ts'

/**
 * The rarity range of each weapon, shield and grenade mod name, worked out from the game's own rules.
 *
 * A spawn's rarity level is the sum of a Rarity score on every part it has, its name parts included,
 * plus the base rarity of its weapon type or item definition (every Eridian gun starts at Rare, 5;
 * grenade mods at 6). The scores are the gd_Balance_Inventory.Rarity_* attributes (weapon parts:
 * Common 0, Uncommon 1, Uncommoner 3, Rare 5, VeryRare 8, Legendary 50; item parts 0 to 10, though
 * a unique item part can carry the weapon Legendary 50). gd_globals' RarityLevelColors turns the
 * level into the colour on the card: see BANDS. No balance in Borderlands 1 caps the rarity.
 *
 * Which parts a spawn can have:
 * - each InventoryBalanceDefinition (following BaseDefinition) names a weapon type or item
 *   definition, its manufacturers and an optional part collection. A collection replaces the
 *   type's list slot by slot (PartReplacementMode 1, the usual one), outright (2) or adds to it (0).
 * - each part-list entry has per-manufacturer weights; a part is possible for a manufacturer when
 *   its weight is not a plain 0. A weight on the AwesomeLevel curve is 0 for an ordinary drop but
 *   positive from chests, bosses and missions, so it counts as possible.
 * - level gates (Rare parts from level 9 and so on) narrow when a part appears, not whether.
 * - a part with a TitleList names the spawn. When two parts name it, the higher Priority wins, so a
 *   name's range only counts other named parts that rank below it. A spawn with no naming part takes
 *   the type's own names (Rifle, Repeater, Stomper): those also depend on the final stats, which this
 *   cannot work out, so their range is what the parts allow.
 * Prefixes add at most their top score. Class mods (named by prefixes) and elemental artifacts are
 * not covered.
 */

export type Range = { min: number; max: number }
export type Loose = Record<string, any>
export type Obj = { path: string; cls: string; props: Loose }

export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'pearlescent'] as const
export type RarityId = (typeof RARITY_ORDER)[number]

/** gd_globals.General.Globals RarityLevelColors, by colour: white, green, blue, purple, the three oranges, cyan. */
export const BANDS: [number, number, RarityId][] = [
  [-1, 4, 'common'],
  [5, 10, 'uncommon'],
  [11, 15, 'rare'],
  [16, 49, 'epic'],
  [50, 100, 'legendary'],
  [101, 169, 'pearlescent'],
]

export function bandOf(level: number): RarityId | null {
  return BANDS.find(([a, b]) => level >= a && level <= b)?.[2] ?? null
}

/** Every rarity from the band of min to the band of max. */
export function rarityIds(range: Range): RarityId[] {
  const lo = bandOf(range.min)
  const hi = bandOf(range.max)
  if (!lo || !hi) return []
  return RARITY_ORDER.slice(RARITY_ORDER.indexOf(lo), RARITY_ORDER.indexOf(hi) + 1)
}

/** The objects the range needs, kept from the one pass over the extract. */
export function keepForRanges(cls: string, key: string): boolean {
  return /InventoryBalanceDefinition|WeaponTypeDefinition|ItemDefinition|PartListDefinition|PartListCollectionDefinition|PartDefinition|AttributeInitializationDefinition/.test(cls) || key.startsWith('gd_balance_inventory.rarity_')
}

const ref = (v: unknown) => str((v as Loose | undefined)?.$ref).toLowerCase()
const refsOf = (list: unknown): string[] => (((list as Loose | undefined)?.items ?? []) as Loose[]).map((x) => ref(x)).filter(Boolean)

type Entry = { r: number; titles: string[]; prefixes: string[]; allowed: (man: string) => boolean }

export function scanRarityRanges(objs: Map<string, Obj>): Map<string, Range & { byStats: boolean }> {
  const get = (key: string) => objs.get(key)
  const score = new Map<string, number>()
  for (const [key, o] of objs) {
    const m = /^(gd_balance_inventory\.rarity_\w+\.\w+):constantattributevalueresolver/.exec(key)
    if (m && typeof o.props.ConstantValue === 'number') score.set(m[1]!, o.props.ConstantValue)
  }
  const initScore = (f: Loose | undefined) => (f?.BaseValueConstant ?? 0) + (f?.BaseValueAttribute ? (score.get(ref(f.BaseValueAttribute)) ?? 0) : 0)
  const rar = (o: Obj | undefined) => (o ? initScore(o.props.Rarity?.fields) : 0)
  const nameRar = (key: string) => rar(get(key))
  const priority = (key: string): number => get(key)?.props.Priority ?? 0

  /** A weight is possible unless it is a plain 0, or a formula that is 0 whatever the level. */
  const positive = (w: Loose | undefined): boolean => {
    const f = w?.fields ?? {}
    if (f.InitializationDefinition) {
      const v = get(ref(f.InitializationDefinition))?.props.ValueFormula?.fields
      if (!v) return true
      const c = (x: Loose | undefined) => (x?.fields?.BaseValueAttribute ? null : x?.fields?.BaseValueConstant)
      const mult = c(v.Multiplier)
      const off = c(v.Offset)
      if (off === 0 && (mult === 0 || c(v.Level) === 0)) return false
      return true
    }
    if (f.BaseValueAttribute) return true
    return (f.BaseValueConstant ?? 0) > 0
  }

  const entries = (weighted: Loose[]): Entry[] =>
    weighted.flatMap((w) => {
      const f = w.fields ?? {}
      const part = get(ref(f.Part))
      if (!part) return []
      const mans = ((f.Manufacturers?.items ?? []) as Loose[]).map((m) => ({ man: m.fields?.Manufacturer ? ref(m.fields.Manufacturer).split('.').pop()! : '*', ok: positive(m.fields?.DefaultWeight) }))
      const dflt = positive(f.DefaultWeight)
      return [{
        r: rar(part),
        titles: refsOf(part.props.TitleList),
        prefixes: refsOf(part.props.PrefixList),
        allowed: (man: string) => {
          const own = mans.find((m) => m.man === man)
          if (own) return own.ok
          const any = mans.find((m) => m.man === '*')
          if (any) return any.ok && dflt
          return dflt || mans.length === 0
        },
      }]
    })

  const slotsOf = (def: Obj) => Object.entries(def.props).filter(([k, v]) => /Parts$/.test(k) && v && typeof v === 'object' && '$ref' in v).map(([k]) => k.replace(/Parts$/, ''))

  const out = new Map<string, Range & { byStats: boolean }>()
  const note = (title: string, lo: number, hi: number, byStats: boolean) => {
    const r = out.get(title) ?? { min: Infinity, max: -Infinity, byStats: false }
    r.min = Math.min(r.min, lo)
    r.max = Math.max(r.max, hi)
    r.byStats ||= byStats
    out.set(title, r)
  }

  for (const [, b] of objs) {
    if (b.cls !== 'WillowGame.InventoryBalanceDefinition') continue
    const chain: Loose[] = []
    for (let x: Obj | undefined = b; x && chain.length < 8; x = get(ref(x.props.BaseDefinition))) chain.push(x.props)
    const pick = (k: string) => chain.map((c) => c[k]).find((v) => v && (v.$ref || v.items?.length))
    const def = get(ref(pick('InventoryDefinition')))
    if (!def || !/TypeDefinition|ItemDefinition/.test(def.cls)) continue
    const pc = get(ref(pick('PartListCollection')))
    const manufacturers = (pick('Manufacturers')?.items ?? []) as Loose[]
    const mode = pc?.props.PartReplacementMode ?? 1
    const slots = slotsOf(def)
    const lists: Record<string, Entry[]> = {}
    for (const s of slots) {
      const base = entries(get(ref(def.props[`${s}Parts`]))?.props.WeightedParts?.items ?? [])
      const custom = entries(pc?.props[`${s}PartData`]?.fields?.WeightedParts?.items ?? [])
      lists[s] = !pc ? base : mode === 2 ? custom : mode === 0 ? [...base, ...custom] : custom.length ? custom : base
    }
    const baseR = initScore(def.props.BaseRarity?.fields)
    const defTitles = refsOf(def.props.TitleList)
    const prefixScores = refsOf(def.props.PrefixList).map(nameRar)
    const prefixMax = Math.max(0, ...prefixScores)

    for (const m of manufacturers) {
      const man = m.fields?.Manufacturer ? ref(m.fields.Manufacturer).split('.').pop()! : '*'
      const avail: Record<string, Entry[]> = {}
      for (const s of slots) avail[s] = lists[s]!.filter((e) => e.allowed(man))
      // A slot with nothing for this manufacturer is left empty; a slot whose parts are all ruled out makes the spawn impossible (NaN).
      const span = (s: string, keep: (e: Entry) => boolean): [number, number] => {
        if (!avail[s]!.length) return [0, 0]
        const xs = avail[s]!.filter(keep).map((e) => e.r)
        return xs.length ? [Math.min(...xs), Math.max(...xs)] : [NaN, NaN]
      }
      // No naming part: the type's own names.
      if (defTitles.length) {
        let lo = 0
        let hi = 0
        for (const s of slots) {
          const [a, z] = span(s, (e) => !e.titles.length)
          lo += a
          hi += z
        }
        if (!Number.isNaN(lo)) for (const t of defTitles) note(t, baseR + lo + nameRar(t), baseR + hi + nameRar(t) + prefixMax, true)
      }
      // A naming part in one slot: its names, with the other slots plain or named lower.
      for (const s of slots) {
        for (const e of avail[s]!) {
          for (const t of e.titles) {
            let lo = e.r
            let hi = e.r
            for (const x of slots) {
              if (x === s) continue
              const [a, z] = span(x, (o) => !o.titles.length || o.titles.every((u) => u === t || priority(u) < priority(t)))
              lo += a
              hi += z
            }
            if (Number.isNaN(lo)) continue
            const ePrefix = Math.max(0, ...e.prefixes.map(nameRar))
            note(t, baseR + lo + nameRar(t), baseR + hi + nameRar(t) + Math.max(prefixMax, ePrefix), false)
          }
        }
      }
    }
  }
  return out
}
