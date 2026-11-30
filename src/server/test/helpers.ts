import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Test fixtures. The app never reads the extractions checkout; the tests use that zip as
 * the upload an operator would make, from a copy in a temporary store.
 */
export const EXTRACT_ZIP = process.env.CLAPTRAPEDIA_TEST_EXTRACT_ZIP ?? '/Users/keogh/Sites/claptrapedia/extractions/borderlands1e/extract-20261110-124546-348467.zip'

export function tempStore(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `workshop-${name}-`))
  process.env.WORKSHOP_DATA_DIR = dir
  return dir
}

export function hasZip(): boolean {
  return fs.existsSync(EXTRACT_ZIP)
}
