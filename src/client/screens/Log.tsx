import { useMemo, useState } from 'react'
import { usePersisted } from '../persist.ts'
import { Box, InputBase } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { KEYS, get } from '../api.ts'
import { useWork } from '../work.tsx'
import { C, LEVEL, MONO } from '../theme.ts'
import { Chip, OutputBlock, PageHeader, Panel, TextAction } from '../ui/kit.tsx'
import type { ActivityLine } from '../../shared/types.ts'

function Entry({ entry }: { entry: ActivityLine }) {
  const [open, setOpen] = useState(entry.level === 'error')
  const { report } = useWork()
  const hue = LEVEL[entry.level] ?? LEVEL.note
  const d = new Date(entry.time)
  return (
    <Box sx={{ borderBottom: '1px solid rgba(35,41,52,0.4)', px: 2, py: 1.5, '&:last-of-type': { borderBottom: 0 } }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
        <Box component="span" className="tnum" sx={{ width: 150, flexShrink: 0, fontFamily: MONO, fontSize: 13, color: C.mutedFg }} title={entry.time}>
          {d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} {d.toLocaleTimeString('en-GB')}
        </Box>
        <Box component="span" sx={{ width: 76, flexShrink: 0, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: hue }}>{entry.level}</Box>
        <Box component="span" sx={{ width: 96, flexShrink: 0, fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.7)' }}>{entry.action}</Box>
        <Box component="span" sx={{ minWidth: 0, flex: 1, fontSize: 15, lineHeight: 1.6, color: 'rgba(236,240,244,0.9)' }}>
          {entry.message}
          {entry.candidate_id && (
            <Box component={Link} to={`/items/${encodeURIComponent(entry.candidate_id)}`} sx={{ ml: 1, fontFamily: MONO, fontSize: 12, color: C.primary }}>open</Box>
          )}
        </Box>
        {entry.detail && <TextAction onClick={() => setOpen((v) => !v)}>{open ? 'hide detail' : 'detail'}</TextAction>}
      </Box>
      {entry.detail && open && <OutputBlock label="detail" text={entry.detail} maxHeight={360} onCopy={() => report('success', 'Log detail copied.')} sx={{ mt: 1.25, ml: { md: '330px' } }} />}
    </Box>
  )
}

type RunRow = { id: number; label: string; job: string; done: number; skipped: number; failed: number; left: number; total: number; state: string; error: string | null }

function RunsPanel() {
  const { data } = useQuery({ queryKey: KEYS.runs, queryFn: () => get<{ history: RunRow[] }>('/api/runs') })
  const { report } = useWork()
  const runs = data?.history ?? []
  if (!runs.length) return null
  const tone = (s: string) => (s === 'done' ? 'signal' : s === 'running' ? 'ion' : s === 'stopped' ? 'danger' : s === 'paused' ? 'warn' : 'muted') as 'signal'
  return (
    <Panel title="Runs" kicker="most recent first" accent={C.primary} dense>
      {runs.map((r) => (
        <Box key={r.id} sx={{ px: 2, py: 1.25, borderBottom: '1px solid rgba(35,41,52,0.4)' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Chip tone={tone(r.state)}>{r.state}</Chip>
            <Box sx={{ flex: 1, fontSize: 15 }}>{r.label}</Box>
            <Box className="tnum" sx={{ fontFamily: MONO, fontSize: 13, color: C.mutedFg }}>{r.done} done · {r.skipped} skipped · {r.failed} attention · {r.left} left of {r.total}</Box>
          </Box>
          {r.error && <OutputBlock label="the error that stopped it" text={r.error} maxHeight={200} onCopy={() => report('success', 'Run error copied.')} sx={{ mt: 1 }} />}
        </Box>
      ))}
    </Panel>
  )
}

/** A plain reading screen of activity.jsonl in the workshop store. */
export default function Log() {
  const { data: lines = [] } = useQuery({ queryKey: KEYS.log, queryFn: () => get<ActivityLine[]>('/api/activity') })
  const [level, setLevel] = usePersisted<string | null>('log.level', null)
  const [q, setQ] = usePersisted('log.q', '')
  const shown = useMemo(() => lines.filter((l) => (!level || l.level === level) && (!q.trim() || `${l.message} ${l.action} ${l.detail ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [lines, level, q])
  const errors = lines.filter((l) => l.level === 'error').length
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader
        step="Activity log"
        title="activity.jsonl"
        description="One line per event, the same line the work bar shows. An error keeps the CLI output, the statement or the page response in full."
        meta={
          <>
            <Chip>{lines.length} events</Chip>
            <Chip>appended by the workshop</Chip>
            {errors > 0 && <Chip tone="warn">{errors} errors</Chip>}
          </>
        }
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
        <InputBase value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the log" sx={{ width: 320, height: 36, px: 1.5, fontSize: 15, border: '1px solid rgba(35,41,52,0.7)' }} />
        {(['success', 'note', 'warning', 'error'] as const).map((l) => (
          <Box key={l} component="button" onClick={() => setLevel(level === l ? null : l)} sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, borderRadius: '3.6px', border: '1px solid', borderColor: level === l ? `${LEVEL[l]}88` : 'rgba(35,41,52,0.7)', bgcolor: level === l ? `${LEVEL[l]}18` : 'transparent', px: 1.25, py: 0.75, fontSize: 14, color: level === l ? C.foreground : C.mutedFg, cursor: 'pointer' }}>
            <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: LEVEL[l] }} />
            {l}
          </Box>
        ))}
      </Box>
      <RunsPanel />
      <Panel title="Events" kicker="newest first" accent={C.signal} dense>
        {shown.slice(0, 1000).map((entry, i) => <Entry key={`${entry.time}-${i}`} entry={entry} />)}
        {shown.length === 0 && <Box sx={{ p: 3, color: C.mutedFg }}>No events.</Box>}
      </Panel>
    </Box>
  )
}
