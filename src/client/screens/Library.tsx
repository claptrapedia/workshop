import { useEffect, useMemo, useRef, useState } from 'react'
import { usePersisted } from '../persist.ts'
import { Box, Button, InputBase, Switch, Tooltip } from '@mui/material'
import { PhaseGroup, PhaseToolbar, REDO, RedoHelp, redoTip, type Phase } from '../ui/phases.tsx'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { TriangleAlert, CheckCircle2, ChevronRight, ChevronsDownUp, CornerDownRight, FileArchive, ImageOff, Pencil, RefreshCw, RotateCcw, Search, Trash2, X, Check } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { KEYS, get, post } from '../api.ts'
import { useAction, useWork } from '../work.tsx'
import { C, GROUP_HUE, MONO, STATUS, STATUS_LABEL } from '../theme.ts'
import { Chip, DataChip, Kicker, MonoButton, PageHeader, Panel, TextAction } from '../ui/kit.tsx'
import { groupKey, groupKeyLabel, topGroup } from '../../shared/groups.ts'
import { STATUS_FILTERS, originLabel } from '../../shared/vocab.ts'
import type { GroupNode, ListRow } from '../../shared/types.ts'
import { anyOpen, collapseStep } from '../ui/tree-collapse.ts'
import { PlaceLibraryButton, useLibrary, type LibraryPage } from '../ui/library-pages.tsx'
import { AddRowButton } from '../ui/add-row.tsx'

function useRows(q: string, status: string | null) {
  const params = new URLSearchParams()
  if (q.trim()) params.set('q', q.trim())
  if (status) params.set('status', status)
  return useQuery({ queryKey: [...KEYS.list, 'working', q.trim(), status], queryFn: () => get<ListRow[]>(`/api/list?${params}`), placeholderData: (prev) => prev })
}

export function Thumb({ row, size = 36 }: { row: Pick<ListRow, 'image' | 'name'>; size?: number }) {
  return (
    <Box sx={{ display: 'grid', placeItems: 'center', width: size, height: size, flexShrink: 0, overflow: 'hidden', borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.6)', bgcolor: 'rgba(0,0,0,0.4)' }}>
      {row.image ? (
        <Box component="img" src={`/img/${row.image}`} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      ) : (
        <Box component="span" sx={{ fontFamily: MONO, fontSize: 14, lineHeight: 1, color: 'rgba(159,171,188,0.4)' }}>–</Box>
      )}
    </Box>
  )
}

/** A group's rows that need attention: apart from the counts, in the row's needs-attention colour. */
function AttentionPill({ count }: { count: number }) {
  const hue = STATUS.needs_attention!
  return (
    <Box component="span" title={`${count} ${count === 1 ? 'row needs' : 'rows need'} attention`} sx={{ ml: 1.5, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 0.6, borderRadius: 999, border: `1px solid ${hue}55`, bgcolor: `${hue}14`, color: hue, px: 1, py: 0.35, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', whiteSpace: 'nowrap', '& svg': { width: 12, height: 12 } }}>
      <TriangleAlert /> {count} need{count === 1 ? 's' : ''} attention
    </Box>
  )
}

export function StatusTag({ status }: { status: string }) {
  const hue = STATUS[status] ?? STATUS.not_started!
  return (
    <Box component="span" sx={{ flexShrink: 0, borderRadius: '3.6px', border: `1px solid ${hue}55`, bgcolor: `${hue}14`, color: hue, px: 1, py: 0.5, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.14em', whiteSpace: 'nowrap' }}>
      {STATUS_LABEL[status] ?? status}
    </Box>
  )
}

function RenameInline({ row, onDone }: { row: ListRow; onDone: () => void }) {
  const [value, setValue] = useState(row.name)
  const act = useAction()
  const qc = useQueryClient()
  const save = async () => {
    if (value.trim() && value.trim() !== row.name) {
      await act(() => post(`/api/candidates/${encodeURIComponent(row.id)}/rename`, { name: value }))
      await qc.invalidateQueries({ queryKey: KEYS.list })
    }
    onDone()
  }
  return (
    <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); void save() }} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, flex: 1 }} onClick={(e: React.MouseEvent) => e.stopPropagation()}>
      <InputBase autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onDone()} sx={{ flex: 1, maxWidth: 320, height: 32, px: 1, fontSize: 15, border: '1px solid rgba(0,240,255,0.5)' }} />
      <MonoButton type="submit" hover={C.signal}><Check /> Save</MonoButton>
      <MonoButton onClick={onDone}><X /> Cancel</MonoButton>
    </Box>
  )
}

function Row({ row, current, onDuplicate, onPhase, redo }: { row: ListRow; current: boolean; onDuplicate: (dup: ListRow['duplicates'][number]) => void; onPhase: (job: Phase) => void; redo: boolean }) {
  const [renaming, setRenaming] = useState(false)
  const act = useAction()
  const meta = [row.extractName !== row.name ? `extract · ${row.extractName}` : null, row.slug, row.origin ? originLabel(row.origin) : null].filter(Boolean).join(' · ')
  return (
    <Box id={`row-${row.id}`} className={current ? 'row-current' : undefined} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.3)', px: 1.5, py: 1, transition: 'background-color .15s', '&:hover': { bgcolor: 'rgba(255,255,255,0.03)' }, '&:hover .row-actions': { opacity: 1 } }}>
      <Thumb row={row} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        {renaming ? (
          <RenameInline row={row} onDone={() => setRenaming(false)} />
        ) : (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
            <Box component={Link} to={`/items/${encodeURIComponent(row.id)}`} sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 16, fontWeight: 600, color: C.foreground, '&:hover': { color: C.primary } }}>
              {row.name}
            </Box>
            {row.named && <DataChip small color={C.danger}>Named</DataChip>}
            {row.origin && <DataChip small color={C.violet}>{originLabel(row.origin)}</DataChip>}
            {row.renamed && <DataChip small color={C.mutedFg}>renamed</DataChip>}
            {row.duplicates.map((dup) => (
              <Box key={dup.id} component="button" onClick={() => onDuplicate(dup)} title={`Another row with this name and class: ${dup.name} in ${dup.groupLabel}`} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, borderRadius: '3.6px', border: '1px solid rgba(255,0,85,0.4)', bgcolor: 'rgba(255,0,85,0.1)', px: '6px', py: '1px', fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.14em', color: C.danger, cursor: 'pointer', '&:hover': { bgcolor: 'rgba(255,0,85,0.2)' } }}>
                <CornerDownRight size={10} /> Duplicate · {dup.groupLabel}
              </Box>
            ))}
          </Box>
        )}
        {!renaming && <Box sx={{ mt: 0.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 13, color: C.mutedFg }}>{meta}</Box>}
      </Box>
      {!renaming && (
        <Box className="row-actions" sx={{ display: 'flex', gap: 0.5, opacity: { xs: 1, md: 0.35 }, transition: 'opacity .15s' }}>
          <PhaseGroup scope={row.name} redo={redo} onStart={onPhase} />
          <MonoButton onClick={() => setRenaming(true)} title="Rename this row"><Pencil /> Rename</MonoButton>
          <MonoButton hover={C.danger} title="Take this candidate out of the working set" onClick={() => void act(() => post(`/api/candidates/${encodeURIComponent(row.id)}/delete`, {}))}><Trash2 /> Delete</MonoButton>
        </Box>
      )}
      <StatusTag status={row.status} />
    </Box>
  )
}

const SCROLL_KEY = 'library.scroll'

/** Find pages has finished: blue, the first step. */
const FOUND = '#2E9BFF'
const APPROVED = C.pink

function GroupHeader({ node, depth, open, onToggle, onPhase, redo, library }: { node: GroupNode; depth: number; open: boolean; onToggle: () => void; onPhase: (job: Phase) => void; redo: boolean; library: LibraryPage[] }) {
  return (
    <Box id={`group-${node.key}`} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.5)', px: 1.5, py: 1.25, pl: depth ? 3 : 1.5, bgcolor: depth === 0 ? 'rgba(255,255,255,0.025)' : 'transparent' }}>
      <Box component="button" onClick={onToggle} sx={{ display: 'flex', minWidth: 0, flex: 1, alignItems: 'center', gap: 1.25, border: 0, bgcolor: 'transparent', p: 0, textAlign: 'left', cursor: 'pointer' }}>
        <ChevronRight size={14} color={C.mutedFg} style={{ flexShrink: 0, transition: 'transform .2s', transform: open ? 'rotate(90deg)' : 'none' }} />
        {depth === 0 && <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: GROUP_HUE[node.group] ?? C.primary }} />}
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: depth === 0 ? C.foreground : 'rgba(236,240,244,0.85)', fontSize: depth === 0 ? 16 : 15 }}>
          {node.label}
        </Box>
        <Box component="span" className="tnum" sx={{ flexShrink: 0, fontFamily: MONO, fontSize: 13 }}>
          <Box component="span" sx={{ color: FOUND }} title="Find pages has finished for these">{node.found}</Box>
          <Box component="span" sx={{ color: 'rgba(159,171,188,0.4)' }}> / </Box>
          <Box component="span" sx={{ color: C.violet }} title="Rows with a card image">{node.images}</Box>
          <Box component="span" sx={{ color: 'rgba(159,171,188,0.4)' }}> / </Box>
          <Box component="span" sx={{ color: APPROVED }} title="Approved drafts (exported ones included)">{node.approved}</Box>
          <Box component="span" sx={{ color: 'rgba(159,171,188,0.4)' }}> / </Box>
          <Box component="span" sx={{ color: C.signal }} title="Exported">{node.done}</Box>
          <Box component="span" sx={{ color: 'rgba(159,171,188,0.4)' }}> / </Box>
          <Box component="span" sx={{ color: C.primary, fontWeight: 700 }} title="Total">{node.total}</Box>
        </Box>
        {node.attention > 0 && <AttentionPill count={node.attention} />}
      </Box>
      <PlaceLibraryButton scope={{ kind: 'group', value: node.key }} label={groupKeyLabel(node.key)} pages={library} />
      <PhaseGroup scope={`every row in ${node.label}`} redo={redo} onStart={onPhase} />
    </Box>
  )
}

function ExtractStrip() {
  const { state } = useWork()
  const x = state?.extract
  if (!x) return null
  const created = x.created ? new Date(x.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
  const facts: [string, string][] = [
    ['Created', created],
    ['Extractor', `v${x.extractor}`],
    ['Format', `v${x.format}`],
    ['Game', 'Borderlands 1 · Enhanced'],
    ['Candidates', x.candidates.toLocaleString('en-GB')],
    ['Working set', x.working.toLocaleString('en-GB')],
    ['Removed', x.removed.toLocaleString('en-GB')],
  ]
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 3.5, rowGap: 1.5, borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(17,21,29,0.4)', px: 2, py: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box component="span" sx={{ display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: '3.6px', border: '1px solid rgba(165,255,0,0.4)', bgcolor: 'rgba(165,255,0,0.1)', color: C.signal }}>
          <FileArchive size={16} />
        </Box>
        <Box>
          <Kicker>Extract</Kicker>
          <Box sx={{ fontFamily: MONO, fontSize: 13, color: C.foreground }}>{x.name}</Box>
        </Box>
      </Box>
      {facts.map(([label, value]) => (
        <Box key={label} sx={{ display: { xs: 'none', sm: 'block' } }}>
          <Kicker>{label}</Kicker>
          <Box className="tnum" sx={{ mt: 0.5, fontFamily: MONO, fontSize: 13, color: 'rgba(236,240,244,0.9)' }}>{value}</Box>
        </Box>
      ))}
      <Box component="span" sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 0.75, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.signal }}>
        <CheckCircle2 size={14} /> {x.status}
      </Box>
    </Box>
  )
}

function RemovedSection({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { data: rows = [] } = useQuery({ queryKey: [...KEYS.list, 'removed'], queryFn: () => get<ListRow[]>('/api/list?removed=1') })
  const act = useAction()
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? rows.filter((r) => `${r.name} ${r.extractName} ${r.removedReason}`.toLowerCase().includes(s)) : rows
  }, [rows, q])
  return (
    <Box id="removed" sx={{ borderTop: '1px solid rgba(35,41,52,0.6)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, bgcolor: 'rgba(255,255,255,0.02)', px: 1.5, py: 1.25 }}>
        <Box component="button" onClick={onToggle} sx={{ display: 'flex', minWidth: 0, flex: 1, alignItems: 'center', gap: 1.25, border: 0, bgcolor: 'transparent', p: 0, textAlign: 'left', cursor: 'pointer' }}>
          <ChevronRight size={14} color={C.mutedFg} style={{ transition: 'transform .2s', transform: open ? 'rotate(90deg)' : 'none' }} />
          <Box component="span" sx={{ fontSize: 16, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: C.foreground }}>Removed</Box>
          <Box component="span" className="tnum" sx={{ fontFamily: MONO, fontSize: 13, color: C.mutedFg }}>{rows.length.toLocaleString('en-GB')}</Box>
        </Box>
        {open && <InputBase value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter removed rows" sx={{ width: 240, height: 30, px: 1, fontSize: 14, border: '1px solid rgba(35,41,52,0.7)' }} />}
      </Box>
      {open && (
        <Box sx={{ maxHeight: 560, overflowY: 'auto' }}>
          {shown.slice(0, 400).map((row) => (
            <Box key={row.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.3)', px: 1.5, py: 1, pl: 4.5 }}>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Box component={Link} to={`/items/${encodeURIComponent(row.id)}`} sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 16, fontWeight: 600, color: C.mutedFg, '&:hover': { color: C.foreground } }}>
                  {row.name || '(no name)'} <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, fontWeight: 400, color: 'rgba(159,171,188,0.6)' }}>· {row.group}</Box>
                </Box>
                <Box sx={{ mt: 0.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 13, color: 'rgba(159,171,188,0.7)' }} title={row.removedReason ?? ''}>{row.removedReason}</Box>
              </Box>
              <MonoButton hover={C.signal} onClick={() => void act(() => post(`/api/candidates/${encodeURIComponent(row.id)}/restore`))}>
                <RotateCcw /> Restore
              </MonoButton>
            </Box>
          ))}
          {shown.length > 400 && <Box sx={{ px: 4.5, py: 1.5, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{shown.length - 400} more. Filter to narrow the list.</Box>}
        </Box>
      )}
    </Box>
  )
}

function NoImagePanel({ onClose }: { onClose: () => void }) {
  const { data: rows = [] } = useQuery({ queryKey: [...KEYS.list, 'noImage'], queryFn: () => get<ListRow[]>('/api/list?noImage=1') })
  return (
    <Panel title="Without a card image" kicker={`${rows.length} working items and enemies · src/data/img`} accent={C.warn} actions={<TextAction onClick={onClose}><X /> Close</TextAction>} dense>
      <Box sx={{ maxHeight: 360, overflowY: 'auto' }}>
        {rows.map((row) => (
          <Box key={row.id} component={Link} to={`/items/${encodeURIComponent(row.id)}`} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.3)', px: 2, py: 1, '&:hover': { bgcolor: 'rgba(255,255,255,0.03)' } }}>
            <Box sx={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{row.name}</Box>
            <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{groupKey(row)}</Box>
          </Box>
        ))}
      </Box>
    </Panel>
  )
}

export default function Library() {
  const { state, focus, setFocus, bar } = useWork()
  const act = useAction()
  const [params, setParams] = useSearchParams()
  const selected = params.get('group')
  const { data: library = [] } = useLibrary()
  const [q, setQ] = usePersisted('library.q', '')
  const [status, setStatus] = usePersisted<string | null>('library.status', null)
  const [open, setOpen] = usePersisted<Record<string, boolean>>('library.open', { weapon: true, 'weapon/smg': true })
  const [removedOpen, setRemovedOpen] = usePersisted('library.removedOpen', false)
  const [noImage, setNoImage] = usePersisted('library.noImage', false)
  const [flash, setFlash] = useState<string | null>(null)
  const { data: groups = [] } = useQuery({ queryKey: KEYS.groups, queryFn: () => get<GroupNode[]>('/api/groups') })
  const { data: rows = [] } = useRows(q, status)
  const pending = useRef<string | null>(null)
  const runCurrent = bar.run?.current?.id ?? null

  const byGroup = useMemo(() => {
    const map = new Map<string, ListRow[]>()
    for (const r of rows) {
      const k = groupKey(r)
      const list = map.get(k) ?? []
      list.push(r)
      map.set(k, list)
      if (!['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact', 'enemy'].includes(r.group)) {
        const top = map.get(r.group) ?? []
        if (k !== r.group) top.push(r)
        map.set(r.group, top)
      }
    }
    return map
  }, [rows])

  const filtering = !!q.trim() || !!status

  const reveal = (rowId: string, key: string) => {
    setOpen((m) => ({ ...m, [topGroup(key)]: true, [key]: true }))
    pending.current = rowId
    setFlash(rowId)
    setTimeout(() => setFlash((f) => (f === rowId ? null : f)), 2400)
  }

  // A group picked in the rail opens here and comes into view.
  useEffect(() => {
    if (!selected) return
    setOpen((m) => ({ ...m, [topGroup(selected)]: true, [selected]: true }))
    const frame = requestAnimationFrame(() => document.getElementById(`group-${selected}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [selected])

  // Back to where you were: the Library keeps its scroll position while you are on it, and a
  // return to it (← Library on an item, or the Library tab) puts it back. A group picked in the
  // rail and Current scroll to their own place instead.
  useEffect(() => {
    const main = document.getElementById('main-scroll')
    if (!main) return
    const save = () => {
      try {
        sessionStorage.setItem(SCROLL_KEY, String(Math.round(main.scrollTop)))
      } catch {
        /* storage blocked: the position is simply not kept */
      }
    }
    main.addEventListener('scroll', save, { passive: true })
    return () => main.removeEventListener('scroll', save)
  }, [])
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || !rows.length) return
    restored.current = true
    if (selected || focus) return
    let top = 0
    try {
      top = Number(sessionStorage.getItem(SCROLL_KEY)) || 0
    } catch {
      /* nothing kept */
    }
    // After the app's own scroll-to-top for a new page.
    if (top) requestAnimationFrame(() => document.getElementById('main-scroll')?.scrollTo({ top }))
  }, [rows, selected, focus])

  // Current: clear the search and the filter, then scroll to the row the run is on.
  useEffect(() => {
    if (!focus) return
    setQ('')
    setStatus(null)
    const row = rows.find((r) => r.id === focus)
    if (row) {
      reveal(row.id, groupKey(row))
      setFocus(null)
    }
  }, [focus, rows])

  useEffect(() => {
    if (!pending.current) return
    const el = document.getElementById(`row-${pending.current}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      pending.current = null
    }
  })

  // Redo: the phases do rows that are already done again. It switches itself off once a run starts.
  const [redo, setRedo] = usePersisted('redo', false)
  const start = (job: Phase | 'check', scope: Record<string, unknown>) =>
    void act(async () => {
      const out = await post('/api/runs/start', { job, scope, redo })
      setRedo(false)
      return out
    })
  const scopeOf = (key: string): Record<string, unknown> => {
    const [top, sub] = key.split('/')
    if (!sub && ['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact'].includes(top!)) return { kind: 'type', itemType: top }
    if (sub && sub !== '-' && ['weapon', 'shield', 'grenade-mod'].includes(top!)) return { kind: 'subtype', itemType: top, subtype: sub }
    return { kind: 'from', group: key, from: null }
  }

  const renderRows = (key: string) => (byGroup.get(key) ?? []).map((r) => <Row key={r.id} row={r} current={r.id === runCurrent || r.id === flash} onDuplicate={(dup) => reveal(dup.id, dup.group)} redo={redo} onPhase={(job) => start(job, { kind: 'item', id: r.id })} />)

  const openAt = (m: Record<string, boolean>, key: string) => (filtering ? m[key] !== false : !!m[key])
  const anyGroupOpen = anyOpen(groups, (k) => openAt(open, k))
  const visibleTop = groups.filter((g) => !filtering || (byGroup.get(g.key)?.length ?? 0) > 0 || g.children.some((c) => (byGroup.get(c.key)?.length ?? 0) > 0))

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader
        step="Library"
        title="Working set"
        description={state?.extract ? `${state.extract.working.toLocaleString('en-GB')} candidates in the working set from ${state.extract.name}. Search by display name or extract name; a row opens its raw records, its draft and its sources.` : undefined}
        meta={
          <>
            <Chip tone="signal">{state?.extract?.status ?? 'complete'}</Chip>
            <Chip tone="muted">extractor {state?.extract?.extractor}</Chip>
            <Chip tone="ion">Borderlands 1 Enhanced</Chip>
          </>
        }
        actions={
          <>
            <PlaceLibraryButton scope={{ kind: 'game', value: 'borderlands' }} label="Everything" pages={library} />
            <AddRowButton />
            <PhaseToolbar redo={redo} onStart={(job) => start(job, { kind: 'all' })} />
            <Tooltip title="Checks every saved page for a change (a new wiki revision, a changed LootLemon page) and fetches the changed ones. With Redo on, it fetches unchanged pages again too." placement="bottom" enterDelay={350}>
              <Button variant="outlined" startIcon={<RefreshCw />} onClick={() => start('check', { kind: 'all' })}>Check for updates</Button>
            </Tooltip>
            <Tooltip title={<RedoHelp />} placement="bottom-end" enterDelay={250} slotProps={redoTip}>
              <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer', '& .Mui-checked': { color: `${REDO} !important` }, '& .Mui-checked + .MuiSwitch-track': { bgcolor: `${REDO} !important` } }}>
                <Switch size="small" checked={redo} onChange={() => setRedo((v) => !v)} />
                <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: redo ? REDO : C.mutedFg }}>Redo</Box>
              </Box>
            </Tooltip>
          </>
        }
      />

      <ExtractStrip />

      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 1.5, alignItems: { md: 'center' }, justifyContent: { md: 'space-between' } }}>
        <Box sx={{ position: 'relative', width: '100%', maxWidth: { md: 384 } }}>
          <Search size={14} color={C.mutedFg} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', zIndex: 1 }} />
          <InputBase value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name or an extract name" sx={{ width: '100%', height: 36, pl: 4, pr: 1, fontSize: 15, border: '1px solid rgba(35,41,52,0.7)', '&.Mui-focused': { borderColor: C.primary } }} />
        </Box>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          {STATUS_FILTERS.map((chip) => {
            const on = status === chip.id
            const hue = STATUS[chip.id]!
            return (
              <Box key={chip.id} component="button" onClick={() => setStatus(on ? null : chip.id)} sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, borderRadius: '3.6px', border: '1px solid', borderColor: on ? `${hue}88` : 'rgba(35,41,52,0.7)', bgcolor: on ? `${hue}18` : 'transparent', px: 1.25, py: 0.75, fontSize: 14, fontWeight: 500, color: on ? C.foreground : C.mutedFg, cursor: 'pointer', '&:hover': { borderColor: C.border, color: C.foreground } }}>
                <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: hue }} />
                {chip.label}
              </Box>
            )
          })}
        </Box>
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <MonoButton onClick={() => void act(() => post('/api/images/refresh'))}><RefreshCw /> Refresh images</MonoButton>
        <MonoButton active={noImage} hover={C.warn} onClick={() => setNoImage((v) => !v)}><ImageOff /> Without an image</MonoButton>
        <MonoButton onClick={() => { setRemovedOpen(true); requestAnimationFrame(() => document.getElementById('removed')?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }}><RotateCcw /> Removed</MonoButton>
        {selected && <MonoButton active onClick={() => setParams({})}><X /> {selected}</MonoButton>}
      </Box>

      {noImage && <NoImagePanel onClose={() => setNoImage(false)} />}

      <Panel title="Groups" kicker={<><Box component="span" sx={{ color: FOUND }}>pages found</Box> / <Box component="span" sx={{ color: C.violet }}>images</Box> / <Box component="span" sx={{ color: APPROVED }}>approvals</Box> / <Box component="span" sx={{ color: C.signal }}>done</Box> / <Box component="span" sx={{ color: C.primary, fontWeight: 700 }}>total</Box></>} accent={C.primary} dense actions={<><Box component="span" sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.mutedFg }}>{rows.length.toLocaleString('en-GB')} shown</Box><MonoButton sx={{ fontSize: 11, py: '4px' }} disabled={!anyGroupOpen} onClick={() => setOpen((m) => collapseStep(m, groups, (k) => openAt(m, k)))} title={anyGroupOpen ? 'Closes the deepest open level; click again for the next level up' : 'Everything is collapsed'}><ChevronsDownUp />Collapse</MonoButton></>}>
        {visibleTop.map((node) => {
          const isOpen = openAt(open, node.key)
          return (
            <Box key={node.key} sx={{ borderBottom: '1px solid rgba(35,41,52,0.6)', bgcolor: selected === node.key ? 'rgba(0,240,255,0.06)' : undefined }}>
              <GroupHeader node={node} depth={0} open={isOpen} onToggle={() => setOpen((m) => ({ ...m, [node.key]: !isOpen }))} redo={redo} onPhase={(job) => start(job, scopeOf(node.key))} library={library} />
              {isOpen && node.children.length === 0 && renderRows(node.key)}
              {isOpen &&
                node.children
                  .filter((child) => !filtering || (byGroup.get(child.key)?.length ?? 0) > 0)
                  .map((child) => {
                    const childOpen = openAt(open, child.key)
                    return (
                      <Box key={child.key} sx={{ bgcolor: selected === child.key ? 'rgba(0,240,255,0.06)' : undefined }}>
                        <GroupHeader node={child} depth={1} open={childOpen} onToggle={() => setOpen((m) => ({ ...m, [child.key]: !childOpen }))} redo={redo} onPhase={(job) => start(job, scopeOf(child.key))} library={library} />
                        {childOpen && <Box sx={{ pl: 1.5 }}>{renderRows(child.key)}</Box>}
                      </Box>
                    )
                  })}
            </Box>
          )
        })}
        {visibleTop.length === 0 && <Box sx={{ p: 3, fontSize: 15, color: C.mutedFg }}>Nothing matches that search and filter.</Box>}
        <RemovedSection open={removedOpen} onToggle={() => setRemovedOpen((v) => !v)} />
      </Panel>
    </Box>
  )
}
