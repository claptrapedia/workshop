import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

/**
 * UI state that survives a refresh and a server restart: which groups are open, filters,
 * toggles. It lives in this browser's localStorage under one prefix, so Reset app can clear
 * all of it at once. Storage can be missing (private window, blocked site data); the UI then
 * simply starts from its defaults.
 */

const PREFIX = 'workshop.'

function read<T>(key: string, initial: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? initial : (JSON.parse(raw) as T)
  } catch {
    return initial
  }
}

export function usePersisted<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => read(key, initial))
  useEffect(() => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
      /* per-browser convenience only */
    }
  }, [key, value])
  return [value, setValue]
}

/** Forget every remembered UI state (Reset app). */
export function clearPersisted(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
  } catch {
    /* nothing stored */
  }
}
