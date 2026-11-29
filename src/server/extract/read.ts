import fs from 'node:fs'
import path from 'node:path'

/**
 * Reads the unzipped capture and returns the three kinds of record the candidate
 * rule needs: identities (one asset path each), mentions (field rows that hang off
 * a source asset) and game objects or bindings (keyed by lowercase path).
 */

export type IdentityRow = {
  id: string
  status: 'asset_evidence' | 'localisation_candidate'
  names: { name: string; field: string }[]
  className: string
  category: string
  pathOriginal: string
  pathKey: string
  origin: string
  file: string
}

export type MentionRow = {
  id: string
  status: string
  category: string
  internalName: string
  sourceIdentity: string
  sourceAsset: string
  sourceRecord: string
  file: string
}

export type ObjectRef = {
  id: string
  recordType: 'object' | 'archetype_binding' | 'world_binding'
  pathKey: string
  className: string
  file: string
}

export type ExtractScan = {
  identities: IdentityRow[]
  mentions: MentionRow[]
  objects: ObjectRef[]
  identityCount: number
}

type Loose = Record<string, unknown>

export function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Last segment of a dotted class name, such as `WillowGame.WeaponNamePartDefinition`. */
export function lastSegment(value: string): string {
  const parts = value.split('.')
  return parts[parts.length - 1] ?? ''
}

export function chunkFiles(root: string): string[] {
  const dir = path.join(root, 'data')
  if (!fs.existsSync(dir)) throw new Error(`The extract has no data directory at ${dir}.`)
  return fs
    .readdirSync(dir)
    .filter((file) => /^records-\d+\.json$/.test(file))
    .sort()
    .map((file) => `data/${file}`)
}

export function readChunk(root: string, file: string): Loose[] {
  const full = path.join(root, file)
  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(full, 'utf8'))
  } catch (error) {
    throw new Error(`${file} is not JSON: ${(error as Error).message}`)
  }
  if (!Array.isArray(parsed)) throw new Error(`${file} is not a list of records.`)
  return parsed as Loose[]
}

function namesOf(row: Loose): { name: string; field: string }[] {
  if (!Array.isArray(row.names)) return []
  const out: { name: string; field: string }[] = []
  for (const item of row.names) {
    if (!item || typeof item !== 'object') continue
    const name = str((item as Loose).name)
    if (!name) continue
    out.push({ name, field: str((item as Loose).field) })
  }
  return out
}

export function scanExtract(root: string): ExtractScan {
  const identities: IdentityRow[] = []
  const mentions: MentionRow[] = []
  const objects: ObjectRef[] = []
  let identityCount = 0
  for (const file of chunkFiles(root)) {
    for (const row of readChunk(root, file)) {
      const type = str(row.record_type)
      if (type === 'catalogue_identity') {
        identityCount += 1
        const status = str(row.identity_status)
        if (status === 'asset_evidence' || status === 'localisation_candidate') {
          const pathOriginal = str(row.asset_path) || str(row.asset_path_hint)
          identities.push({
            id: str(row.id),
            status,
            names: namesOf(row),
            className: lastSegment(str(row.class) || str(row.class_hint)),
            category: str(row.category),
            pathOriginal,
            pathKey: pathOriginal ? pathOriginal.toLowerCase() : `missing-path:${str(row.id)}`,
            origin: str(row.origin_hint),
            file,
          })
        } else {
          mentions.push({
            id: str(row.id),
            status,
            category: str(row.category),
            internalName: str(row.internal_name) || str(row.source_value),
            sourceIdentity: str(row.source_identity),
            sourceAsset: str(row.source_asset_path),
            sourceRecord: str(row.source_record),
            file,
          })
        }
      } else if (type === 'object' || type === 'archetype_binding' || type === 'world_binding') {
        const p = str(row.path)
        if (!p) continue
        objects.push({ id: str(row.id), recordType: type, pathKey: p.toLowerCase(), className: lastSegment(str(row.class)), file })
      }
    }
  }
  return { identities, mentions, objects, identityCount }
}
