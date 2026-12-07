import { useEffect, useState, useSyncExternalStore } from 'react'
import { usePersisted } from '../persist.ts'
import { Box, Collapse } from '@mui/material'
import { ChevronDown, Crosshair, Pause, Play, Square } from 'lucide-react'
import { useNavigate } from 'react-router'
import { post, requests } from '../api.ts'
import { useAction, useWork } from '../work.tsx'
import { C, EASE, LEVEL, MONO } from '../theme.ts'
import { MonoButton, TextAction, Kicker } from '../ui/kit.tsx'

const RAINBOW = 'linear-gradient(90deg,#00F0FF 0%,#A5FF00 26%,#FFD400 46%,#FF8A1F 64%,#FF3DBE 82%,#A855F7 100%)'
const PAUSED = 'linear-gradient(90deg,#FFD400 0%,#FF8A1F 100%)'

const PAD = { px: { xs: 2.5, md: 4, xl: 5 } }
/** A waiting-line count beside the state chip. */
const QUEUED = { fontFamily: MONO, borderRadius: '3.6px', border: '1px solid rgba(0,240,255,0.4)', px: '6px', py: '2px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.primary } as const

function clock(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** How many requests the page is waiting on, once they have taken longer than a blink (no flicker on quick ones). */
function useLoading(delayMs = 300): number {
  const n = useSyncExternalStore(requests.subscribe, requests.count)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (!n) {
      setShown(0)
      return
    }
    const t = setTimeout(() => setShown(requests.count()), delayMs)
    return () => clearTimeout(t)
  }, [n, delayMs])
  return n ? shown : 0
}

/** The one work bar. It is the only progress indicator in the app: the server's jobs, and the page waiting on the server. */
export default function WorkBar({ ready }: { ready: boolean }) {
  const { bar, recent, setFocus } = useWork()
  const act = useAction()
  const navigate = useNavigate()
  const [open, setOpen] = usePersisted('workbar.open', false)
  const run = bar.run
  const paused = bar.mode === 'paused'
  const loading = useLoading()
  // The server has nothing on its bar, but the page is still waiting on it.
  const pageOnly = bar.mode === 'idle' && loading > 0
  const idle = bar.mode === 'idle' && !pageOnly
  const latest = recent[0]
  const hue = latest ? (LEVEL[latest.level] ?? LEVEL.note!) : LEVEL.note!
  const indeterminate = pageOnly || (!idle && bar.progress === null)
  const pct = idle ? 0 : Math.round((bar.progress ?? 0) * 100)

  const current = () => {
    if (!run?.current) return
    setFocus(run.current.id)
    navigate('/')
  }

  return (
    <Box sx={{ position: 'relative', zIndex: 30, flexShrink: 0, borderBottom: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(17,21,29,0.35)', backdropFilter: 'blur(4px)' }}>
      <Box sx={{ display: 'flex', height: 44, alignItems: 'center', gap: 1.5, ...PAD }}>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.18em', color: C.mutedFg }}>Work</Box>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, height: 12, width: '1px', bgcolor: C.border }} />
        <Box sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15, fontWeight: 500, color: C.foreground }} data-testid="bar-label">
          {idle ? <Box component="span" sx={{ color: C.mutedFg }}>Idle</Box> : pageOnly ? `Loading the page: waiting on the server (${loading} request${loading === 1 ? '' : 's'})` : paused ? <Box component="span" sx={{ color: C.amber }}>Paused · {bar.label}</Box> : bar.label}
        </Box>
        {run && ready && (
          <Box sx={{ display: 'flex', flexShrink: 0, alignItems: 'center', gap: 0.75 }}>
            {run.current && (
              <MonoButton onClick={current} title="Clear the search and the filter and scroll to this row">
                <Crosshair /> Current
              </MonoButton>
            )}
            {paused ? (
              <MonoButton onClick={() => void act(() => post('/api/runs/resume'))}>
                <Play /> Resume
              </MonoButton>
            ) : (
              <MonoButton onClick={() => void act(() => post('/api/runs/pause'))}>
                <Pause /> Pause
              </MonoButton>
            )}
            <MonoButton hover={C.danger} onClick={() => void act(() => post('/api/runs/cancel'))}>
              <Square /> Cancel
            </MonoButton>
          </Box>
        )}
      </Box>

      <Box sx={{ ...PAD, pb: 1.5 }}>
        <Box sx={{ mb: 0.75, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 2 }}>
          <Box sx={{ display: 'flex', minWidth: 0, flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
            <Kicker sx={{ color: 'rgba(236,240,244,0.8)' }}>Progress</Kicker>
            <Box
              component="span"
              sx={{
                fontFamily: MONO,
                borderRadius: '3.6px',
                border: '1px solid',
                px: '6px',
                py: '2px',
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: '0.12em',
                ...(paused
                  ? { borderColor: 'rgba(251,191,36,0.4)', color: C.amber }
                  : idle
                    ? { borderColor: 'rgba(35,41,52,0.7)', color: C.mutedFg }
                    : { borderColor: 'rgba(165,255,0,0.4)', color: C.signal }),
              }}
            >
              {idle ? 'idle' : paused ? 'paused' : pageOnly ? 'loading' : 'running'}
            </Box>
            {loading > 0 && !pageOnly && (
              <Box component="span" className="tnum" title="Requests this page is waiting on" sx={QUEUED}>
                page loading · {loading}
              </Box>
            )}
            {bar.queued.drafts.length > 0 && (
              <Box component="span" className="tnum" title={`Drafts waiting for their turn, in order: ${bar.queued.drafts.join(', ')}`} sx={QUEUED}>
                {bar.queued.drafts.length} draft{bar.queued.drafts.length === 1 ? '' : 's'} queued
              </Box>
            )}
            {bar.queued.fetches > 0 && (
              <Box component="span" className="tnum" title="Page fetches waiting for their turn" sx={QUEUED}>
                {bar.queued.fetches} fetch{bar.queued.fetches === 1 ? '' : 'es'} queued
              </Box>
            )}
            {run && (
              <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} className="tnum">
                {run.done} done · {run.skipped} skipped · {run.left} left
                {run.failed ? ` · ${run.failed} need attention` : ''} · {run.title}
              </Box>
            )}
          </Box>
          <Box component="span" sx={{ fontWeight: 800, fontSize: 20, lineHeight: 1, color: C.foreground }} className="tnum">
            {indeterminate ? '··' : pct}
            <Box component="span" sx={{ ml: '2px', fontSize: 13, fontWeight: 700, color: C.mutedFg }}>%</Box>
          </Box>
        </Box>

        <Box sx={{ position: 'relative', height: 12, overflow: 'hidden', borderRadius: 999, border: '1px solid rgba(255,255,255,0.1)', bgcolor: 'rgba(0,0,0,0.6)', boxShadow: 'inset 0 1px 6px rgba(0,0,0,0.85)' }}>
          {indeterminate ? (
            <Box sx={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
              <Box sx={{ position: 'absolute', top: 0, bottom: 0, width: '34%', borderRadius: 999, backgroundImage: RAINBOW, boxShadow: '0 0 18px -2px rgba(0,240,255,0.55)', animation: 'bar-sheen 1.6s cubic-bezier(.4,0,.2,1) infinite' }} />
            </Box>
          ) : (
            <Box sx={{ position: 'relative', height: '100%', width: `${pct}%`, borderRadius: 999, backgroundImage: paused ? PAUSED : RAINBOW, boxShadow: '0 0 18px -2px rgba(0,240,255,0.55)', transition: `width .55s ${EASE}` }} />
          )}
          <Box sx={{ pointerEvents: 'none', position: 'absolute', inset: 0, display: 'flex', opacity: 0.7 }}>
            {Array.from({ length: 10 }).map((_, i) => (
              <Box key={i} component="span" sx={{ flex: 1, borderRight: i < 9 ? '1px solid rgba(0,0,0,0.5)' : 0 }} />
            ))}
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', height: 36, alignItems: 'center', gap: 1, ...PAD }}>
        <Box component="span" sx={{ width: 6, height: 6, flexShrink: 0, borderRadius: '50%', bgcolor: hue, boxShadow: `0 0 8px ${hue}` }} />
        <Box component="span" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, color: hue }} data-testid="status-line" title={latest?.message}>
          {latest?.message ?? ''}
        </Box>
        <TextAction onClick={() => setOpen((v) => !v)}>
          recent
          <ChevronDown style={{ width: 12, height: 12, transition: 'transform .2s', transform: open ? 'rotate(180deg)' : 'none' }} />
        </TextAction>
        {ready && (
          <>
            <Box component="span" sx={{ height: 12, width: '1px', bgcolor: C.border }} />
            <TextAction color={C.primary} onClick={() => navigate('/log')} sx={{ '&:hover': { textDecoration: 'underline' } }}>
              Open log
            </TextAction>
          </>
        )}
      </Box>

      <Collapse in={open} timeout={260} easing={EASE}>
        <Box sx={{ maxHeight: 224, overflowY: 'auto', borderTop: '1px solid rgba(35,41,52,0.4)', bgcolor: 'rgba(0,0,0,0.25)', ...PAD }}>
          {recent.length === 0 && <Box sx={{ py: 1.5, fontSize: 14, color: C.mutedFg }}>No events yet.</Box>}
          {recent.slice(0, 12).map((row, i) => (
            <Box key={`${row.time}-${i}`} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, py: 1, borderBottom: '1px solid rgba(35,41,52,0.25)', '&:last-of-type': { borderBottom: 0 } }}>
              <Box component="span" className="tnum" sx={{ width: 72, flexShrink: 0, fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.7)' }}>
                {clock(row.time)}
              </Box>
              <Box component="span" sx={{ width: 72, flexShrink: 0, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: LEVEL[row.level] ?? LEVEL.note }}>
                {row.level}
              </Box>
              <Box component="span" sx={{ minWidth: 0, flex: 1, fontSize: 14, lineHeight: 1.6, color: 'rgba(236,240,244,0.85)' }}>
                {row.message}
              </Box>
            </Box>
          ))}
        </Box>
      </Collapse>
    </Box>
  )
}
