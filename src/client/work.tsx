import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { KEYS, get, keyFor, post, queryClient } from './api.ts'
import type { ActivityLine, AppState, BarState, Level } from '../shared/types.ts'

type WorkContextValue = {
  state: AppState | undefined
  bar: BarState
  recent: ActivityLine[]
  /** Records a client-side event in the same activity log the server writes. */
  report: (level: Level, message: string, detail?: string) => void
  /** Ask the Library to scroll to a row. Used by Current. */
  focus: string | null
  setFocus: (id: string | null) => void
}

const IDLE: BarState = { mode: 'idle', label: 'Idle', progress: 0, run: null, queued: { fetches: 0, drafts: [] } }

const Ctx = createContext<WorkContextValue | null>(null)

export function WorkProvider({ children }: { children: ReactNode }) {
  const { data: state } = useQuery({ queryKey: KEYS.state, queryFn: () => get<AppState>('/api/state') })
  const [bar, setBar] = useState<BarState>(IDLE)
  const [recent, setRecent] = useState<ActivityLine[]>([])
  const [focus, setFocus] = useState<string | null>(null)
  const seeded = useRef(false)

  useEffect(() => {
    if (!state) return
    setBar(state.bar)
    if (!seeded.current || state.recent.length === 0) {
      setRecent(state.recent)
      seeded.current = true
    }
  }, [state])

  useEffect(() => {
    let source: EventSource | null = null
    let retry: ReturnType<typeof setTimeout> | null = null
    const connect = () => {
      source = new EventSource('/api/events')
      source.onmessage = (event) => {
        const data = JSON.parse(event.data) as
          | { type: 'bar'; bar: BarState }
          | { type: 'activity'; line: ActivityLine }
          | { type: 'invalidate'; keys: string[] }
        if (data.type === 'bar') setBar(data.bar)
        else if (data.type === 'activity') {
          setRecent((lines) => [data.line, ...lines].slice(0, 30))
          void queryClient.invalidateQueries({ queryKey: KEYS.log })
        } else if (data.type === 'invalidate') {
          for (const key of data.keys) void queryClient.invalidateQueries({ queryKey: keyFor(key) })
        }
      }
      source.onerror = () => {
        source?.close()
        retry = setTimeout(() => {
          void queryClient.invalidateQueries()
          connect()
        }, 1500)
      }
    }
    connect()
    return () => {
      source?.close()
      if (retry) clearTimeout(retry)
    }
  }, [])

  const value = useMemo<WorkContextValue>(
    () => ({
      state,
      bar,
      recent,
      focus,
      setFocus,
      report: (level, message, detail) => {
        void post('/api/log', { level, message, detail }).catch(() => {
          setRecent((lines) => [{ time: new Date().toISOString(), level, action: 'client', message, detail }, ...lines].slice(0, 30))
        })
      },
    }),
    [state, bar, recent, focus],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useWork(): WorkContextValue {
  const value = useContext(Ctx)
  if (!value) throw new Error('useWork outside WorkProvider')
  return value
}

/** Runs an action; a failure is written to the line under the bar, never only a toast. */
export function useAction() {
  const { report } = useWork()
  return async function act<T>(fn: () => Promise<T>, failure?: string): Promise<T | undefined> {
    try {
      return await fn()
    } catch (error) {
      const err = error as { message?: string; detail?: string; status?: number }
      // The server writes its own failures to the activity log; a network failure is logged here.
      if (!err.status) report('error', failure ? `${failure} ${err.message ?? ''}`.trim() : (err.message ?? 'Something failed.'), err.detail)
      return undefined
    }
  }
}
