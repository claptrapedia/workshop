import { refreshImages } from './images.ts'
import { setStopHook } from './store/snapshot.ts'
import { publishRun, resumeAfterRestart, stopAllRuns } from './runs.ts'
import { storeReady } from './extract/import.ts'

/** Work that runs once the server listens: load the image folder, continue a run that was going. */
export async function startup(): Promise<void> {
  refreshImages()
  setStopHook(stopAllRuns)
  if (storeReady()) {
    publishRun()
    resumeAfterRestart()
  }
}
