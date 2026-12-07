import { useState } from 'react'
import { Box, Button, Checkbox } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Download, FlaskConical, Play, X } from 'lucide-react'
import { Link } from 'react-router'
import { KEYS, get, post } from '../api.ts'
import { useAction, useWork } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Chip, Empty, Facts, Kicker, OutputBlock, PageHeader, Panel, TextAction } from '../ui/kit.tsx'
import { SqlBlock } from '../ui/SqlBlock.tsx'

type QueueData = {
  entries: { candidateId: string; name: string; id: string | null; kind: string | null; table: string; change: string; revision: number; selected: boolean; stale: boolean }[]
  exports: { file: string; path: string; at: string; entries: { name: string; id: string; revision: number }[]; exists: boolean }[]
}
type BatchData = {
  state: { ready: boolean; reason: string | null; test: { fileName: string; ok: boolean; output: string; at: string; sql: string } | null; destination: string; existing: string | null }
  batch: { statements: number; problems: string[]; notes: string[]; slug: string; alreadyApplied: boolean } | null
}
type PreviewData = { preview: { sql: string; statements: number; notes: string[] } | null; error: string | null }

type DatabaseData = {
  checkout: { dir: string; schema: string; migrations: string; ok: boolean; missing: string[] }
  history: { count: number; last: string | null } | null
  catalogue: { url: string; ok: boolean; error: string | null; migrations: number }
  test: { url: string; image: string; container: string }
  site: { dir: string; ok: boolean; img: string | null }
}

function QueueRow({ entry }: { entry: QueueData['entries'][number] }) {
  const [open, setOpen] = useState(false)
  const act = useAction()
  // A row's SQL is worked out only when it is opened.
  const { data: p, isFetching } = useQuery({ queryKey: [...KEYS.queue, 'preview', entry.candidateId], queryFn: () => get<PreviewData>(`/api/queue/preview?id=${encodeURIComponent(entry.candidateId)}`), enabled: open })
  return (
    <Box sx={{ borderBottom: '1px solid rgba(35,41,52,0.4)', px: 2, py: 1.5, '&:last-of-type': { borderBottom: 0 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Checkbox size="small" checked={entry.selected} onChange={(e) => void act(() => post('/api/queue/select', { candidateId: entry.candidateId, selected: e.target.checked }))} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box component={Link} to={`/items/${encodeURIComponent(entry.candidateId)}`} sx={{ fontSize: 16, fontWeight: 600, '&:hover': { color: C.primary } }}>{entry.name}</Box>
            <Chip tone={entry.change === 'update' ? 'ion' : 'signal'}>{entry.change}</Chip>
            {entry.stale && <Chip tone="warn">revision changed · requeue</Chip>}
          </Box>
          <Box sx={{ mt: 0.25, fontFamily: MONO, fontSize: 13, color: C.mutedFg }}>catalogue.{entry.table} · {entry.id} · revision {entry.revision}</Box>
        </Box>
        <Box component="span" className="tnum" sx={{ fontFamily: MONO, fontSize: 13, color: C.mutedFg }}>{p?.preview ? `${p.preview.statements} stmt` : ''}</Box>
        <TextAction onClick={() => setOpen((v) => !v)}><ChevronDown style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} /></TextAction>
        <TextAction hover={C.danger} onClick={() => void act(() => post('/api/queue/remove', { candidateId: entry.candidateId }))} title="Take out of the queue"><X /></TextAction>
      </Box>
      {open && p?.error && <Box sx={{ mt: 1, ml: 5, fontFamily: MONO, fontSize: 13, color: C.danger }}>{p.error}</Box>}
      {open && !p && isFetching && <Box sx={{ mt: 1, ml: 5, fontFamily: MONO, fontSize: 13, color: C.mutedFg }}>Working out the SQL…</Box>}
      {open && p?.preview && (
        <Box sx={{ mt: 1.5, ml: { md: 5 } }}>
          <Kicker sx={{ mb: 1 }}>Preview SQL · {entry.name}</Kicker>
          {p.preview.notes.map((n) => <Box key={n} sx={{ mb: 1, fontSize: 13.5, color: C.amber }}>{n}</Box>)}
          <SqlBlock sql={p.preview.sql || '-- This entry changes nothing that is not already in the catalogue.'} />
        </Box>
      )}
    </Box>
  )
}

export function useDatabase() {
  return useQuery({ queryKey: KEYS.database, queryFn: () => get<DatabaseData>('/api/database') })
}

export default function Queue() {
  const { data } = useQuery({ queryKey: KEYS.queue, queryFn: () => get<QueueData>('/api/queue') })
  // The batch check (statements, problems, export state) is slower, so it loads on its own and shows on the bar.
  const { data: checked, isFetching: checking } = useQuery({ queryKey: [...KEYS.queue, 'batch'], queryFn: () => get<BatchData>('/api/queue/batch') })
  const { data: db } = useDatabase()
  const { report } = useWork()
  const act = useAction()
  const entries = data?.entries ?? []
  const selected = entries.filter((e) => e.selected)
  const test = checked?.state?.test
  const canTest = !checking && selected.length > 0 && !checked?.batch?.alreadyApplied && !(checked?.batch?.problems.length)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader
        step="Queue and SQL"
        title={entries.length === 1 ? 'One approved draft' : `${entries.length} approved drafts`}
        description="Each approved revision waits here with its own SQL preview. One timestamped migration is assembled from the entries you keep, applied on the disposable database first, then written to the database checkout."
        meta={
          <>
            <Chip tone="ion">{entries.length} approved</Chip>
            <Chip>{checking ? 'checking the batch…' : `${checked?.batch?.statements ?? 0} statements selected`}</Chip>
            <Chip tone="signal">one _DATA_ file</Chip>
          </>
        }
        actions={
          <>
            <Button variant="outlined" startIcon={<FlaskConical />} disabled={!canTest} onClick={() => void act(() => post('/api/migration/test'))}>Test migration</Button>
            <Button variant="contained" startIcon={<Download />} disabled={checking || !checked?.state?.ready} onClick={() => void act(() => post('/api/migration/export'))}>Export</Button>
            <Button variant="text" startIcon={<Play />} onClick={() => void act(() => post('/api/migration/apply-local'))} title="Runs the database checkout's pnpm migrate against 127.0.0.1:5432">Apply locally</Button>
          </>
        }
      />
      {checked?.state?.reason && (
        <Box sx={{ borderRadius: '3.6px', border: `1px solid ${checked.batch?.alreadyApplied ? 'rgba(165,255,0,0.35)' : 'rgba(251,191,36,0.35)'}`, bgcolor: checked.batch?.alreadyApplied ? 'rgba(165,255,0,0.06)' : 'rgba(251,191,36,0.06)', px: 2, py: 1.25, fontSize: 15, color: C.foreground }}>
          <Kicker color={checked.batch?.alreadyApplied ? C.signal : C.amber}>{checked.batch?.alreadyApplied ? 'already applied' : 'export is off'}</Kicker>
          <Box sx={{ mt: 0.5 }}>{checked.state.reason}</Box>
        </Box>
      )}
      {(checked?.batch?.problems.length ?? 0) > 0 && (
        <Box sx={{ borderRadius: '3.6px', border: '1px solid rgba(255,0,85,0.4)', bgcolor: 'rgba(255,0,85,0.06)', px: 2, py: 1.25 }}>
          <Kicker color={C.danger}>before export</Kicker>
          <Box component="ul" sx={{ m: 0, mt: 0.75, pl: 2.5, fontSize: 14.5, lineHeight: 1.6 }}>{checked!.batch!.problems.map((p) => <li key={p}>{p}</li>)}</Box>
        </Box>
      )}
      <Box sx={{ display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: { xl: 'minmax(0, 1.6fr) minmax(0, 1fr)' } }}>
        <Panel title="Queue" kicker="each row previews its own SQL" accent="#FF3DBE" actions={entries.length ? <TextAction color={C.primary} onClick={() => void act(() => post('/api/queue/clear'))}>Clear</TextAction> : undefined} dense>
          {entries.length ? entries.map((e) => <QueueRow key={e.candidateId} entry={e} />) : <Box sx={{ p: 2 }}><Empty title="The queue is empty." hint="Approve a draft, then Add to queue" /></Box>}
        </Panel>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Panel title="Where the file lands" kicker="export destination" accent={C.primary}>
            <Facts rows={[
              ['file', test && checked?.state?.ready ? test.fileName : `<timestamp>_DATA_${checked?.batch?.slug ?? 'bl1_…'}.sql`],
              ['database', db?.checkout.dir || 'not set'],
              ['destination', 'db/migrations/'],
              ['site images', db?.site.img ?? 'not set'],
              ['statements', String(checked?.batch?.statements ?? 0)],
            ]} />
            {db && !db.checkout.ok && <Box sx={{ mt: 1.5, fontSize: 14, color: C.danger }}>{db.checkout.missing.join(' ')}</Box>}
          </Panel>
          <Panel title="Disposable container" kicker="test database" accent={C.signal} bodySx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <Box sx={{ fontFamily: MONO, fontSize: 14, lineHeight: 1.8 }}>
              {db?.test.image}<br />127.0.0.1:5433 · own volume · container {db?.test.container}<br />
              <Box component="span" sx={{ color: C.mutedFg }}>never the catalogue container on 5432</Box>
            </Box>
            {test ? (
              <>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Chip tone={test.ok ? 'signal' : 'danger'}>{test.ok ? 'passed' : 'failed'}</Chip>
                  <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{test.fileName} · {new Date(test.at).toLocaleString('en-GB')}</Box>
                </Box>
                <OutputBlock label="dbmate output" text={test.output} maxHeight={320} onCopy={() => report('success', 'Test output copied.')} />
              </>
            ) : (
              <Box sx={{ fontSize: 14, color: C.mutedFg }}>No test yet. Export stays off until a test of the exact file passes.</Box>
            )}
          </Panel>
          <Panel title="Exported" kicker="export history" accent={C.violet} dense>
            {(data?.exports ?? []).length === 0 && <Box sx={{ p: 2, fontSize: 14, color: C.mutedFg }}>Nothing exported yet.</Box>}
            {data?.exports.map((x) => (
              <Box key={x.file} sx={{ px: 2, py: 1.25, borderBottom: '1px solid rgba(35,41,52,0.4)' }}>
                <Box sx={{ fontFamily: MONO, fontSize: 13, color: x.exists ? C.foreground : C.mutedFg, textDecoration: x.exists ? 'none' : 'line-through' }}>{x.file}</Box>
                <Box sx={{ mt: 0.25, fontSize: 13.5, color: C.mutedFg }}>{x.entries.map((e) => `${e.name} (rev ${e.revision})`).join(', ')} · {new Date(x.at).toLocaleString('en-GB')}{x.exists ? '' : ' · file no longer in db/migrations'}</Box>
              </Box>
            ))}
          </Panel>
        </Box>
      </Box>
    </Box>
  )
}
