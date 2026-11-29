import type { Candidate } from './candidates.ts'

/**
 * The automatic passes that turn 5,964 extract rows into the working set:
 * the duplicate pass, the folds, the enemy pass and the cull. Every pass is a pure
 * function of the candidates and the rows the operator has restored. A restored row
 * is never removed again and never folded onto another row.
 */

export type Stage = 'duplicate' | 'fold' | 'enemy' | 'cull'

export type Removal = {
  reason: string
  stage: Stage
  /** The row whose records now include this row's records, when the pass folded it. */
  keeperId: string | null
}

export type RuleResult = {
  removals: Map<string, Removal>
  /** Automatic names taken from the file. The extract name stays on the row. */
  renames: Map<string, string>
  counts: Record<string, number>
}

class Pass {
  removals = new Map<string, Removal>()
  renames = new Map<string, string>()
  counts: Record<string, number> = {}
  byId: Map<string, Candidate>
  restored: Set<string>

  constructor(candidates: Candidate[], restored: Set<string>) {
    this.byId = new Map(candidates.map((c) => [c.id, c]))
    this.restored = restored
  }

  working(): Candidate[] {
    return [...this.byId.values()].filter((c) => !this.removals.has(c.id))
  }

  name(c: Candidate): string {
    return this.renames.get(c.id) ?? c.name
  }

  key(c: Candidate): string {
    return this.name(c).trim().toLowerCase().replace(/\s+/g, ' ')
  }

  remove(c: Candidate, stage: Stage, counter: string, reason: string, keeper?: Candidate): boolean {
    if (this.restored.has(c.id) || this.removals.has(c.id)) return false
    this.removals.set(c.id, { reason, stage, keeperId: keeper?.id ?? null })
    this.counts[counter] = (this.counts[counter] ?? 0) + 1
    return true
  }
}

export function stem(pathKey: string): string {
  const dot = pathKey.split('.').pop() ?? pathKey
  return (dot.split(':').pop() ?? dot).toLowerCase()
}

/* ------------------------------------------------------------------ */
/* Duplicate pass                                                      */
/* ------------------------------------------------------------------ */

function core(value: string): string {
  return value.replace(/dlc\d_/g, '')
}

function weaponToken(value: string): string {
  return value.replace(/^dlc\d_/, '').replace(/^title[ump]?_+/, '').replace(/_+$/, '')
}

function duplicatePass(pass: Pass): void {
  const groups = new Map<string, Candidate[]>()
  for (const c of pass.working()) {
    const key = pass.key(c)
    if (!key) continue
    const list = groups.get(`${key}\0${c.className}`) ?? []
    list.push(c)
    groups.set(`${key}\0${c.className}`, list)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const withObject = group.filter((c) => c.hasObject)
    if (!withObject.length) continue
    const keeper = withObject.find((c) => !c.origin) ?? withObject[0]!
    const baseCores = new Set(withObject.filter((c) => !c.origin).map((c) => core(stem(c.pathKey))))
    const baseTokens = new Set(withObject.filter((c) => !c.origin && c.group === 'weapon').map((c) => weaponToken(stem(c.pathKey))))
    for (const c of group) {
      if (!c.hasObject) {
        pass.remove(c, 'duplicate', 'noObject', `No game object. Kept ${pass.name(keeper)} at ${keeper.pathOriginal}, which has one.`)
        continue
      }
      if (!c.origin) continue
      const piece = stem(c.pathKey)
      if (baseCores.has(core(piece)) || (c.group === 'weapon' && baseTokens.has(weaponToken(piece)))) {
        pass.remove(c, 'duplicate', 'dlcCopy', `DLC copy of the base-game row at ${keeper.pathOriginal}. Kept that one.`)
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Folds                                                               */
/* ------------------------------------------------------------------ */

const ARTIFACT_LEVEL = /^gd_elementalupgrade\.(roland|lilith|mordecai|brick)\.(corrosive|explosive|incendiary|shock)_level_(\d+)$/
const ELEMENT_NAME: Record<string, string> = { corrosive: 'Corrosive', explosive: 'Explosive', incendiary: 'Incendiary', shock: 'Shock' }

function artifactFold(pass: Pass): void {
  const groups = new Map<string, { level: number; c: Candidate }[]>()
  for (const c of pass.byId.values()) {
    if (c.group !== 'artifact') continue
    const match = ARTIFACT_LEVEL.exec(c.pathKey)
    if (!match) continue
    const key = `${match[1]}\0${match[2]}`
    const list = groups.get(key) ?? []
    list.push({ level: Number(match[3]), c })
    groups.set(key, list)
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.level - b.level)
    const keeper = list[0]
    if (!keeper) continue
    const element = ARTIFACT_LEVEL.exec(keeper.c.pathKey)?.[2] ?? ''
    const plain = ELEMENT_NAME[element] ?? pass.name(keeper.c)
    pass.renames.set(keeper.c.id, plain)
    for (const member of list.slice(1)) {
      pass.remove(member.c, 'fold', 'artifactLevel', `Level ${member.level} of the ${plain} artifact. The levels sit on the level 1 row.`, keeper.c)
    }
  }
}

const LEVEL_NAME = /^(.*?)(?:\s*-\s*level\s+(\d+)|:\s*round\s+(\d+))$/i

function levelFold(pass: Pass): void {
  const groups = new Map<string, { level: number; c: Candidate }[]>()
  for (const c of pass.working()) {
    const match = LEVEL_NAME.exec(pass.name(c).trim())
    if (!match) continue
    const level = Number(match[2] ?? match[3])
    const key = `${c.group}\0${(match[1] ?? '').trim().toLowerCase()}`
    const list = groups.get(key) ?? []
    list.push({ level, c })
    groups.set(key, list)
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue
    list.sort((a, b) => a.level - b.level)
    const keeper = list[0]!
    let plain = pass.name(keeper.c).replace(LEVEL_NAME, '$1').trim()
    if (!plain || plain === '-') plain = keeper.c.pathKey.includes('storagedeckupgrade') ? 'Storage Deck Upgrade' : pass.name(keeper.c)
    pass.renames.set(keeper.c.id, plain)
    for (const member of list.slice(1)) {
      pass.remove(member.c, 'fold', 'copy', `${pass.name(member.c)} is a level of ${plain}. The levels sit on that one row.`, keeper.c)
    }
  }
}

function cores(value: string): string[] {
  const found = [value]
  let current = value
  const trail = /(_\d+|\d+|_[a-z])$/
  while (trail.test(current)) {
    current = current.replace(trail, '')
    found.push(current)
  }
  if (current.length > 1 && /[a-z]$/.test(current)) found.push(current.slice(0, -1))
  return found
}

function pickNumbered(members: Candidate[]): Candidate {
  return [...members].sort((a, b) => {
    const an = Number(/\d+$/.exec(stem(a.pathKey))?.[0] ?? 0)
    const bn = Number(/\d+$/.exec(stem(b.pathKey))?.[0] ?? 0)
    return an - bn || stem(a.pathKey).length - stem(b.pathKey).length
  })[0]!
}

function variantSuffix(base: string, other: string): boolean {
  if (!other.startsWith(base) || other.length === base.length || base.length < 16) return false
  return /^(?:_?\d.*|turret|_depricated|_deprecated)$/.test(other.slice(base.length))
}

function enemyCluster(members: Candidate[]): { keeper: Candidate; rest: Candidate[] } | null {
  const byStem = new Map(members.map((m) => [stem(m.pathKey), m]))
  const reached = new Map<string, Set<string>>()
  for (const m of members) {
    for (const c of cores(stem(m.pathKey))) {
      const set = reached.get(c) ?? new Set()
      set.add(m.id)
      reached.set(c, set)
    }
  }
  let best = ''
  for (const [name, set] of reached) {
    if (set.size !== members.length || name.length < 12) continue
    if (name.length > best.length) best = name
  }
  if (best) {
    const keeper = byStem.get(best) ?? pickNumbered(members)
    return { keeper, rest: members.filter((m) => m.id !== keeper.id) }
  }
  const stems = [...byStem.keys()]
  let prefix = stems[0] ?? ''
  for (const value of stems.slice(1)) while (prefix && !value.startsWith(prefix)) prefix = prefix.slice(0, -1)
  if (prefix.length >= 22 && stems.every((value) => value !== prefix)) {
    const keeper = pickNumbered(members)
    return { keeper, rest: members.filter((m) => m.id !== keeper.id) }
  }
  let found: { keeper: Candidate; rest: Candidate[] } | null = null
  for (const [base, keeper] of byStem) {
    const rest = members.filter((m) => m.id !== keeper.id && variantSuffix(base, stem(m.pathKey)))
    if (rest.length && (!found || rest.length > found.rest.length)) found = { keeper, rest }
  }
  return found
}

/** Numbered spawns of one enemy in one package (Zombie, Zombie_2) sit on one row. */
function numberedFold(pass: Pass): void {
  const groups = new Map<string, Candidate[]>()
  for (const c of pass.working()) {
    if (c.group !== 'enemy') continue
    const key = `${pass.key(c)}\0${c.pathKey.split('.')[0]}`
    const list = groups.get(key) ?? []
    list.push(c)
    groups.set(key, list)
  }
  for (const members of groups.values()) {
    if (members.length < 2) continue
    const cluster = enemyCluster(members)
    if (!cluster) continue
    for (const m of cluster.rest) {
      pass.remove(m, 'fold', 'copy', `Another spawn of ${pass.name(cluster.keeper)}. The copies sit on ${cluster.keeper.pathOriginal}.`, cluster.keeper)
    }
  }
}

function deletedFileFold(pass: Pass): void {
  const groups = new Map<string, Candidate[]>()
  for (const c of pass.working()) {
    const key = `${pass.key(c)}\0${c.className}`
    if (!pass.key(c)) continue
    const list = groups.get(key) ?? []
    list.push(c)
    groups.set(key, list)
  }
  for (const members of groups.values()) {
    const junk = members.filter((m) => m.pathKey.includes('delete'))
    const keeper = members.find((m) => !m.pathKey.includes('delete'))
    if (!junk.length || !keeper) continue
    for (const m of junk) pass.remove(m, 'fold', 'copy', `Deleted file. Kept ${pass.name(keeper)} at ${keeper.pathOriginal}.`, keeper)
  }
}

function olderSkillFold(pass: Pass): void {
  const groups = new Map<string, Candidate[]>()
  for (const c of pass.working()) {
    if (c.group !== 'skill') continue
    const match = /^(gd_skills2_|gd_skills_)(.+)$/.exec(c.pathKey.split('.')[0] ?? '')
    if (!match) continue
    const key = `${pass.key(c)}\0${match[2]}\0${stem(c.pathKey)}`
    const list = groups.get(key) ?? []
    list.push(c)
    groups.set(key, list)
  }
  for (const members of groups.values()) {
    const newer = members.find((m) => m.pathKey.startsWith('gd_skills2_'))
    if (!newer) continue
    for (const m of members) {
      if (m.pathKey.startsWith('gd_skills_')) {
        pass.remove(m, 'fold', 'copy', `Older skill file of ${pass.name(newer)}. Kept ${newer.pathOriginal}.`, newer)
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Enemy pass                                                          */
/* ------------------------------------------------------------------ */

const ROLE_ALIAS: Record<string, string> = {
  outlaw: 'bandit thug',
  killer: 'bandit killer',
  desperado: 'bandit raider',
  'badass desperado': 'badass raider',
  'wild alpha skag': 'alpha skag',
}

function stripTrap(name: string): string {
  return name.replace(/[\s-]*trap/g, '').replace(/\s+/g, ' ').trim()
}

function enemyTokens(pathKey: string): string[] {
  let s = stem(pathKey).replace('pawn_balanced_', 'pawn_balance_').replace(/^dlc\d_/, '').replace(/^(pawn_balance_|balance_)/, '')
  const original = s
  s = s.replace('alphaskag-trap_', 'alpha_').replace('skag-trap_', 'skag_').replace('-trap_', '_').replace('-trap', '').replace('trap_', '')
  if (s !== 'd-fault') s = s.replace('midget-d-fault_', 'midget_').replace('-d-fault_', '_').replace('-dfault', '').replace('_dfault', '')
  s = s.replace(/dlc\d_/g, '').replace(/_00_intro$/, '').replace(/_intro$/, '')
  const found = new Set<string>([s, s.replaceAll('_', '')])
  if (original.endsWith('_dfault')) {
    found.add(`${original.slice(0, -7)}_basic`)
    found.add(original.slice(0, -7))
  }
  return [...found].filter((token) => token.length >= 4)
}

function enemyScore(c: Candidate): number {
  const copy = /trap|dfault|d-fault|dlc/.test(c.pathKey) ? 10 : 0
  return (c.origin ? 100 : 0) + copy + c.pathKey.length / 1000
}

function enemyPass(pass: Pass): void {
  for (const c of pass.working()) {
    if (c.group !== 'enemy') continue
    const s = stem(c.pathKey)
    if ((c.family?.toLowerCase() === 'bandits' && !c.hasObject) || s.includes('delete')) {
      pass.remove(c, 'enemy', 'unusedName', 'Unused bandit name with no game object.')
    }
  }
  const rows = pass.working().filter((c) => c.group === 'enemy')
  const index = new Map<string, Candidate[]>()
  for (const c of rows) {
    if (!c.hasObject) continue
    for (const token of enemyTokens(c.pathKey)) {
      const list = index.get(token) ?? []
      list.push(c)
      index.set(token, list)
    }
  }
  const lower = (c: Candidate) => pass.name(c).trim().toLowerCase()
  const sameEnemy = (copy: Candidate, keeper: Candidate) => {
    const left = lower(copy)
    const right = lower(keeper)
    if (!left || !right) return false
    if (left === right || stripTrap(left) === stripTrap(right)) return true
    if (left.startsWith('d-fault ') && left !== 'd-fault') return true
    return ROLE_ALIAS[left] === right
  }
  const keeperFor = (c: Candidate): Candidate | null => {
    const intro = /_00_intro|_intro|_allrange|_longrange|_medrange|_shortrange/
    if (intro.test(c.pathKey)) {
      const keeper = rows
        .filter((o) => pass.key(o) === pass.key(c) && o.id !== c.id && !intro.test(o.pathKey))
        .sort((a, b) => enemyScore(a) - enemyScore(b))[0]
      if (keeper && enemyScore(keeper) < enemyScore(c)) return keeper
    }
    if (/trap/i.test(pass.name(c))) {
      const stripped = stripTrap(lower(c))
      const keeper = rows
        .filter((o) => {
          if (o.id === c.id) return false
          const n = lower(o)
          return n === stripped || (stripped.startsWith(n) && n.length >= 12)
        })
        .sort((a, b) => pass.name(b).length - pass.name(a).length || enemyScore(a) - enemyScore(b))[0]
      if (keeper && enemyScore(keeper) < enemyScore(c)) return keeper
    }
    const copy = /(-trap|trap_|dfault|d-fault|dlc2_|dlc3_|dlc4_|_intro)/.test(c.pathKey) || ['dlc2', 'dlc3', 'dlc4'].includes(c.origin)
    if (!copy) return null
    const found: Candidate[] = []
    for (const token of enemyTokens(c.pathKey)) {
      for (const o of index.get(token) ?? []) {
        if (o.id !== c.id && sameEnemy(c, o) && enemyScore(o) < enemyScore(c)) found.push(o)
      }
    }
    return found.sort((a, b) => enemyScore(a) - enemyScore(b))[0] ?? null
  }
  for (const c of rows) {
    const keeper = keeperFor(c)
    if (keeper) pass.remove(c, 'enemy', 'enemyCopy', `Same enemy as ${pass.name(keeper)} (${keeper.pathOriginal}). The copy sits on that row.`, keeper)
  }
}

/* ------------------------------------------------------------------ */
/* Cull                                                                */
/* ------------------------------------------------------------------ */

const NOT_A_RECORD: Record<string, string> = {
  item: 'Mission pickup, ammo, currency or an item shell. Not a catalogue item.',
  equipment_name: 'A prefix, a shared element word or a leftover title. Not its own item.',
  equipment_part: 'A part on an item. The crawl attaches it to that item.',
  equipment_balance: 'A balance under an item. The crawl attaches it to that item.',
  loot_pool: 'A loot pool. The crawl attaches it as a source.',
  population_source: 'A spawn population, not an enemy.',
  interactive_object: 'A crate, vendor or switch. Not a catalogue record.',
  weapon_type: 'An internal weapon type. The weapon row is the item.',
  challenge: 'A challenge. Not a catalogue record.',
  contact: 'An ECHO caller id. Not a character.',
  npc: 'A mission placement of a person. Not a catalogue record.',
  vehicle: 'A vehicle or its spawn station. Not a catalogue record.',
  region: 'A game-stage region, not a location.',
  named_definition: 'A barrel or a menu definition. Not a catalogue record.',
  location_list: 'A list of fast-travel stations, not a place.',
  map_list: 'A list of maps. The map rows are the maps.',
  character_class: 'Not a playable character. Only the four player class files are characters.',
  unknown: 'Unclassified seed. Not a catalogue record.',
}

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[])
  for (let j = 1; j <= b.length; j++) d[0]![j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length]![b.length]!
}

/**
 * Spellings the file cannot give, and one row the file names by the wrong role. Everything
 * else is renamed by the general rules below; this list only fixes how a name is written.
 */
const SPELLING: Record<string, string> = {
  plague: 'The Plague',
}
const NAME_OVERRIDE: [RegExp, string][] = [
  // The Crimson Lance driver's string reads Lance Infantry; the file says driver. Without this it
  // would fold onto the infantry as a copy.
  [/pawn_balance_cldriver$/, 'Lance Driver'],
]

/**
 * A weapon title whose string belongs to a different gun is renamed from its file: the title
 * string is shared with another weapon title, and the file's own name is not a spelling of it
 * (The Plague's file says Crux, Executioner's says Invader, Driver's says Thunder).
 */
function wrongTitleRenames(pass: Pass): void {
  const titles = [...pass.byId.values()].filter((c) => c.className === 'WeaponNamePartDefinition')
  const uses = new Map<string, number>()
  for (const t of titles) uses.set(flat(t.extractName), (uses.get(flat(t.extractName)) ?? 0) + 1)
  for (const c of titles) {
    if (c.group !== 'weapon') continue
    const token = stem(c.pathKey).split('_').pop() ?? ''
    const name = flat(c.extractName)
    if (!token || !name || (uses.get(name) ?? 0) < 2) continue
    if (name.includes(token) || token.includes(name) || distance(token, name) <= 2) continue
    pass.renames.set(c.id, SPELLING[token] ?? token[0]!.toUpperCase() + token.slice(1))
  }
}

const PLAYER_NAMES = ['Roland', 'Lilith', 'Mordecai', 'Brick']

/** A skill in one character's file whose shared string names another character takes its own character's name. */
function skillCharacterRenames(pass: Pass): void {
  for (const c of pass.byId.values()) {
    const owner = /^gd_skills2_(roland|lilith|mordecai|brick)\./.exec(c.pathKey)?.[1]
    if (!owner) continue
    const own = owner[0]!.toUpperCase() + owner.slice(1)
    const name = pass.name(c)
    const other = PLAYER_NAMES.find((p) => p !== own && new RegExp(`\\b${p}\\b`).test(name))
    if (other) pass.renames.set(c.id, name.replace(new RegExp(`\\b${other}\\b`), own))
  }
}

/** A reskin marker in an enemy's file name: a Crimson Lance copy (cl…) or a friendly copy. */
const RESKIN = /^cl(?=[a-z])|friendly|frindly/

function enemyCore(pathKey: string): string {
  return flat(stem(pathKey).replace(/^dlc\d_/, '').replace(/^pawn_balanced?_/, ''))
}

/** Two copies the files do not mark as copies. Folded by hand. */
const SAME_ENEMY: [RegExp, RegExp][] = [
  [/pawn_balance_scythid_poison$/, /pawn_balance_scythid_corrosive$/],
  [/bloodwingmanualreturn$/, /bloodwingactualreturn$/],
]

/**
 * A reskin sits on the enemy it copies: same display name, same family, both with a game object,
 * the copy's file carries a reskin marker, and without the marker its file name is part of the
 * other's (clinfantry on infantry, frindlyguard on hyperionguard, turret_gatling_friendly on
 * turret_gatling). This catches every marked reskin, not a list of them.
 */
function reskinFold(pass: Pass): void {
  const working = pass.working().filter((c) => c.group === 'enemy' && c.hasObject && pass.key(c))
  for (const copy of working) {
    const c = enemyCore(copy.pathKey)
    if (!RESKIN.test(c)) continue
    const bare = c.replace(RESKIN, '')
    if (bare.length < 4) continue
    const keeper = working
      .filter((k) => k.id !== copy.id && pass.key(k) === pass.key(copy) && (k.family ?? '') === (copy.family ?? '') && !RESKIN.test(enemyCore(k.pathKey)) && enemyCore(k.pathKey).includes(bare))
      .sort((a, b) => Number(!!a.origin) - Number(!!b.origin) || a.pathKey.length - b.pathKey.length)[0]
    if (keeper) pass.remove(copy, 'cull', 'cull', `A reskin of ${pass.name(keeper)} (${keeper.pathOriginal}). The copy sits on that row.`, keeper)
  }
  for (const [copyPattern, keeperPattern] of SAME_ENEMY) {
    const live = pass.working()
    const copy = live.find((c) => copyPattern.test(c.pathKey))
    const keeper = live.find((c) => keeperPattern.test(c.pathKey))
    if (copy && keeper && pass.key(copy) === pass.key(keeper)) pass.remove(copy, 'cull', 'cull', `Same enemy as ${pass.name(keeper)} (${keeper.pathOriginal}). The copy sits on that row.`, keeper)
  }
}

function playerSkill(pathKey: string): boolean {
  return /^gd_skills2_(roland|lilith|mordecai|brick)$/.test(pathKey.split('.')[0] ?? '') && !pathKey.includes(':')
}

function cullReason(pass: Pass, c: Candidate): string | null {
  const dropped = NOT_A_RECORD[c.group]
  if (dropped) return dropped
  if (c.group === 'character' && (c.className === 'WillowAIPawn' || c.className === 'WillowAICranePawn')) {
    return 'The enemy mesh. The enemy row already has the name.'
  }
  if (c.group === 'character' && c.className !== 'PlayerClassDefinition') return 'Not a playable character.'
  if (c.group === 'skill' && !playerSkill(c.pathKey)) return 'Not a player skill: a status effect, a vehicle skill, a loyalty bonus or an older skill file.'
  if (c.group === 'manufacturer' && /cash_manufacturer|\.stock$|startingweapon/.test(c.pathKey)) return 'Not a manufacturer.'
  if (c.group === 'location' && (c.pathKey === 'engine.watervolume' || pass.key(c) === 'under water')) return 'Under water is a volume, not a place.'
  if (!pass.name(c).trim()) return 'No display name. The crawl would have nothing to search for.'
  if (pass.key(c) === 'dlc5testmap' || c.pathKey === 'missiontest') return 'A test map. Not in the game.'
  if (c.family && (/^SkagMount[1-5]$/i.test(c.family) || c.family === 'PopOpDen' || c.family === 'BalanceDefs')) {
    return 'A mount piece or a mission spawn. The named enemy is the catalogue row.'
  }
  if (c.family === 'population' && c.pathKey.includes('rakkhive')) return 'A spawn copy of that rakk. The rakk row is the enemy.'
  if (c.group === 'skill' && (/_| - activ/i.test(pass.name(c)) || / - health gain| - spawn cash/i.test(pass.name(c)))) {
    return 'A proc on the skill, not the skill.'
  }
  return null
}

function cull(pass: Pass): void {
  wrongTitleRenames(pass)
  skillCharacterRenames(pass)
  for (const c of pass.byId.values()) {
    for (const [pattern, name] of NAME_OVERRIDE) if (pattern.test(c.pathKey)) pass.renames.set(c.id, name)
  }
  for (const c of pass.working()) {
    const reason = cullReason(pass, c)
    if (reason) pass.remove(c, 'cull', 'cull', reason)
  }
  reskinFold(pass)
}

export function runRules(candidates: Candidate[], restored: Set<string> = new Set()): RuleResult {
  const pass = new Pass(candidates, restored)
  duplicatePass(pass)
  artifactFold(pass)
  numberedFold(pass)
  levelFold(pass)
  deletedFileFold(pass)
  olderSkillFold(pass)
  enemyPass(pass)
  cull(pass)
  return { removals: pass.removals, renames: pass.renames, counts: pass.counts }
}
