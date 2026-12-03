import { refreshImages } from './images.ts'
import { setStopHook } from './store/snapshot.ts'
import { publishRun, resumeAfterRestart, stopAllRuns } from './runs.ts'
import { storeReady } from './extract/import.ts'
import { ensureTopRarities } from './extract/rarity.ts'

/** Work that runs once the server listens: load the image folder, continue a run that was going. */
export async function startup(): Promise<void> {
  refreshImages()
  setStopHook(stopAllRuns)
  try {
    const { loadBaseRows } = await import('./research/base.ts')
    await loadBaseRows()
  } catch {
    /* the catalogue database is down; the Catalogue screen says so */
  }
  if (storeReady()) {
    ensureTopRarities()
    publishRun()
    resumeAfterRestart()
  }
}
