import { classify, familyLabel, isNamedEnemy, playerFromPath } from './classify.ts'
import type { ExtractScan, IdentityRow, MentionRow } from './read.ts'
import { slugify } from '../../shared/vocab.ts'

export type RecordRef = {
  recordType: string
  recordId: string
  file: string
  role: 'identity' | 'object' | 'binding' | 'mention' | 'folded'
}

export type Candidate = {
  id: string
  pathKey: string
  pathOriginal: string
  /** The first extract name. Never changed by a rule or a rename. */
  extractName: string
  /** The display name. A rule may set it from the file; a manual rename overrides it later. */
  name: string
  className: string
  category: string
  group: string
  itemType: string | null
  subtype: string | null
  characterId: string | null
  family: string | null
  named: boolean
  origin: string
  hasObject: boolean
  records: RecordRef[]
}

function preferredField(className: string): string | null {
  if (className === 'AIPawnBalanceDefinition') return 'DisplayName'
  if (className === 'MissionDefinition') return 'MissionName'
  return null
}

function displayName(identities: IdentityRow[], className: string): string {
  const field = preferredField(className)
  if (field) {
    for (const identity of identities) {
      const hit = identity.names.find((entry) => entry.field === field)
      if (hit) return hit.name
    }
  }
  for (const identity of identities) {
    const first = identity.names[0]
    if (first) return first.name
  }
  return ''
}

function decodeEntities(text: string): string {
  return text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
}

function makeCandidate(pathKey: string, identities: IdentityRow[]): Candidate {
  const asset = identities.find((identity) => identity.status === 'asset_evidence')
  const loc = identities.find((identity) => identity.status === 'localisation_candidate')
  const primary = asset ?? loc ?? identities[0]!
  const id = asset ? asset.id : (loc ?? primary).id
  const className = asset?.className || loc?.className || primary.className
  const ordered = loc ? [loc, ...identities.filter((i) => i !== loc)] : identities
  let name = decodeEntities(displayName(ordered, className).trim())
  const player = className === 'PlayerClassDefinition' ? playerFromPath(pathKey) : null
  if (player) name = player.name
  const pathOriginal = asset?.pathOriginal || loc?.pathOriginal || pathKey
  const category = asset?.category || loc?.category || primary.category || 'unknown'
  const bucket = classify({ className, pathKey, category, name })
  return {
    id,
    pathKey,
    pathOriginal,
    extractName: name,
    name,
    className,
    category,
    group: bucket.group,
    itemType: bucket.itemType,
    subtype: bucket.subtype,
    characterId: bucket.characterId,
    family: familyLabel(pathOriginal, bucket.group),
    named: isNamedEnemy(pathOriginal, bucket.group),
    origin: asset?.origin || loc?.origin || '',
    hasObject: false,
    records: identities.map((identity) => ({ recordType: 'catalogue_identity', recordId: identity.id, file: identity.file, role: 'identity' as const })),
  }
}

function resolveMention(mention: MentionRow, identityPath: Map<string, string>, byPath: Map<string, Candidate>): Candidate | null {
  const fromIdentity = mention.sourceIdentity ? identityPath.get(mention.sourceIdentity) : undefined
  if (fromIdentity) return byPath.get(fromIdentity) ?? null
  const asset = mention.sourceAsset.toLowerCase()
  if (asset && byPath.has(asset)) return byPath.get(asset) ?? null
  if (mention.sourceRecord.startsWith('object:')) {
    return byPath.get(mention.sourceRecord.slice('object:'.length).toLowerCase()) ?? null
  }
  return null
}

/**
 * The candidate rule. One asset path is one candidate. Both identity rows on the path,
 * the object with that path and any binding with that path sit behind it. Field mentions
 * hang off their source; map mentions are grouped by package name into map rows.
 */
export function buildCandidates(scan: ExtractScan): Candidate[] {
  const grouped = new Map<string, IdentityRow[]>()
  for (const identity of scan.identities) {
    const list = grouped.get(identity.pathKey) ?? []
    list.push(identity)
    grouped.set(identity.pathKey, list)
  }
  const byPath = new Map<string, Candidate>()
  const identityPath = new Map<string, string>()
  for (const [pathKey, identities] of grouped) {
    byPath.set(pathKey, makeCandidate(pathKey, identities))
    for (const identity of identities) identityPath.set(identity.id, pathKey)
  }

  for (const object of scan.objects) {
    const candidate = byPath.get(object.pathKey)
    if (!candidate) continue
    if (object.recordType === 'object') candidate.hasObject = true
    candidate.records.push({
      recordType: object.recordType,
      recordId: object.id,
      file: object.file,
      role: object.recordType === 'object' ? 'object' : 'binding',
    })
  }

  const maps = new Map<string, Candidate>()
  for (const mention of scan.mentions) {
    const ref: RecordRef = { recordType: 'catalogue_identity', recordId: mention.id, file: mention.file, role: 'mention' }
    if (mention.category === 'map') {
      const key = mention.internalName.toLowerCase()
      if (!key) continue
      let map = maps.get(key)
      if (!map) {
        map = {
          id: `map:${key}`,
          pathKey: key,
          pathOriginal: mention.internalName,
          extractName: mention.internalName,
          name: mention.internalName,
          className: 'Map',
          category: 'map',
          group: 'map',
          itemType: null,
          subtype: null,
          characterId: null,
          family: null,
          named: false,
          origin: /^dlc(\d)/.exec(key) ? `dlc${/^dlc(\d)/.exec(key)![1]}` : '',
          hasObject: false,
          records: [],
        }
        maps.set(key, map)
      }
      map.records.push(ref)
      continue
    }
    const source = resolveMention(mention, identityPath, byPath)
    if (source) source.records.push(ref)
  }

  return [...byPath.values(), ...maps.values()]
}

export function slugFor(candidate: Pick<Candidate, 'name'>): string {
  return slugify(candidate.name)
}
