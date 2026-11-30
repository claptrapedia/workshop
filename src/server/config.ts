import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const envFile = path.join(ROOT, '.env')
if (fs.existsSync(envFile) && !process.env.WORKSHOP_SKIP_ENV_FILE) process.loadEnvFile(envFile)

export const HOST = '127.0.0.1'
export const PORT = Number(process.env.WORKSHOP_PORT ?? 7914)

export type Paths = {
  data: string
  store: string
  previous: string
  tmp: string
  extract: string
  sqlite: string
  activity: string
  img: string
}

/**
 * The workshop store. Everything a snapshot holds lives under `store`. Read at call
 * time so a test can point the app at a temporary directory.
 */
export function paths(): Paths {
  const data = path.resolve(process.env.WORKSHOP_DATA_DIR ?? path.join(ROOT, '.data'))
  const store = path.join(data, 'store')
  return {
    data,
    store,
    previous: path.join(data, 'previous'),
    tmp: path.join(data, 'tmp'),
    extract: path.join(store, 'extract'),
    sqlite: path.join(store, 'workshop.sqlite'),
    activity: path.join(store, 'activity.jsonl'),
    img: path.resolve(process.env.WORKSHOP_IMG_DIR ?? path.join(ROOT, 'src/data/img')),
  }
}

export const EXTENSION_DIR = path.join(ROOT, 'src/extension')

export type Env = {
  databaseDir: string
  siteDir: string
  databaseUrl: string
  testDatabaseUrl: string
}

export function env(): Env {
  return {
    databaseDir: process.env.CLAPTRAPEDIA_DATABASE_DIR ?? '',
    siteDir: process.env.CLAPTRAPEDIA_SITE_DIR ?? '',
    databaseUrl: process.env.CLAPTRAPEDIA_DATABASE_URL ?? 'postgres://claptrapedia:claptrapedia@127.0.0.1:5432/claptrapedia',
    testDatabaseUrl: process.env.CLAPTRAPEDIA_TEST_DATABASE_URL ?? 'postgres://claptrapedia:claptrapedia@127.0.0.1:5433/claptrapedia',
  }
}

export function ensureDirs(): void {
  const p = paths()
  for (const dir of [p.data, p.store, p.tmp]) fs.mkdirSync(dir, { recursive: true })
}
