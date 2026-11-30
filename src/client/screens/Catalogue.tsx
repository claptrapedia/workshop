import { usePersisted } from '../persist.ts'
import { Box, Button } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Play, Telescope } from 'lucide-react'
import { Link } from 'react-router'
import { get, post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Chip, PageHeader, Panel } from '../ui/kit.tsx'
import { StatusTag } from './Library.tsx'

type BaseRow = { key: string; table: string; id: string; parent: string | null; name: string; summary: string | null; description: string | null; cardLine: string | null; needs: string[]; status: string }

/** The rows the base migration published: what still needs its long text. */
export default function Catalogue() {
  const { data, error } = useQuery({ queryKey: ['base'], queryFn: () => get<{ tables: { table: string; label: string }[]; rows: BaseRow[] }>('/api/base') })
  const act = useAction()
  const [open, setOpen] = usePersisted<Record<string, boolean>>('catalogue.open', { characters: true })
  const rows = data?.rows ?? []
  const needing = rows.filter((r) => r.needs.length)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader
        step="Catalogue"
        title="The long text"
        description="The rows the base migration published already have their ids, names and one-line summaries. This pass writes the description that is still null, from the wiki and LootLemon, and an element's card line when it has none. A published summary or number is never replaced."
        meta={
          <>
            <Chip tone="warn">{needing.length} need text</Chip>
            <Chip>{rows.length} published rows</Chip>
          </>
        }
        actions={
          <>
            <Button variant="outlined" startIcon={<Telescope />} onClick={() => void act(() => post('/api/runs/start', { job: 'find', scope: { kind: 'base' } }))}>Find pages · all</Button>
            <Button variant="outlined" startIcon={<Play />} onClick={() => void act(() => post('/api/runs/start', { job: 'full', scope: { kind: 'base' } }))}>Write the long text</Button>
          </>
        }
      />
      {error && <Box sx={{ color: C.danger }}>{(error as Error).message}</Box>}
      <Panel title="Published rows" kicker="needs text / total" accent={C.violet} dense>
        {data?.tables.map((t) => {
          const list = rows.filter((r) => r.table === t.table)
          const need = list.filter((r) => r.needs.length).length
          const isOpen = !!open[t.table]
          return (
            <Box key={t.table} sx={{ borderBottom: '1px solid rgba(35,41,52,0.6)' }}>
              <Box component="button" onClick={() => setOpen((m) => ({ ...m, [t.table]: !isOpen }))} sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1.25, border: 0, bgcolor: 'rgba(255,255,255,0.025)', px: 1.5, py: 1.25, cursor: 'pointer', textAlign: 'left' }}>
                <ChevronRight size={14} color={C.mutedFg} style={{ transition: 'transform .2s', transform: isOpen ? 'rotate(90deg)' : 'none' }} />
                <Box component="span" sx={{ fontSize: 16, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: C.foreground }}>{t.label}</Box>
                <Box component="span" className="tnum" sx={{ fontFamily: MONO, fontSize: 13 }}>
                  <Box component="span" sx={{ color: C.amber }}>{need}</Box>
                  <Box component="span" sx={{ color: 'rgba(159,171,188,0.4)' }}> / </Box>
                  <Box component="span" sx={{ color: C.mutedFg }}>{list.length}</Box>
                </Box>
                <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.6)' }}>catalogue.{t.table}</Box>
              </Box>
              {isOpen && list.map((r) => (
                <Box key={r.key} component={Link} to={`/items/${encodeURIComponent(r.key)}`} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, pl: 5, borderBottom: '1px solid rgba(35,41,52,0.3)', '&:hover': { bgcolor: 'rgba(255,255,255,0.03)' } }}>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box sx={{ fontSize: 16, fontWeight: 600 }}>{r.name}{r.parent && <Box component="span" sx={{ ml: 1, fontFamily: MONO, fontSize: 12, fontWeight: 400, color: C.mutedFg }}>{r.parent}</Box>}</Box>
                    <Box sx={{ mt: 0.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, color: C.mutedFg }}>{r.summary}</Box>
                  </Box>
                  {r.needs.map((n) => <Chip key={n} tone="warn">{n.replace('_', ' ')} null</Chip>)}
                  <StatusTag status={r.status} />
                </Box>
              ))}
            </Box>
          )
        })}
      </Panel>
    </Box>
  )
}
