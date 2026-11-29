import { refreshImages } from './images.ts'

/** Work that runs once the server listens: load the image folder, resume a run that was going. */
export async function startup(): Promise<void> {
  refreshImages()
}
