import { useRef, useState } from 'react'
import { Box, Button, Checkbox, Dialog, InputBase } from '@mui/material'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Download, History, Plus, RotateCcw, Trash2, Upload } from 'lucide-react'
import { useNavigate } from 'react-router'
import { KEYS, get, post, upload } from '../api.ts'
import { clearPersisted } from '../persist.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Chip, Kicker, MonoButton } from '../ui/kit.tsx'

/**
 * Snapshots kept by the app: create one with a name and a description, see them newest first,
 * export one as a zip, add a zip from disk, and reinstate one.
 */

export type SnapshotMeta = {
  id: string
  name: string
  description: string
  created: string
  origin: 'created' | 'auto' | 'imported'
  size: number
  extract: string | null
  counts: { working: number | null; candidates: number; drafts: number; approved: number; exported: number; queued: number; pages: number; library: number; captures: number }
  app: { version: string | null; commit: string | null }
}

export function useSnapshots() {
  return useQuery({ queryKey: KEYS.snapshots, queryFn: () => get<SnapshotMeta[]>('/api/snapshots') })
}

const paper = { paper: { sx: { bgcolor: C.popover, border: `1px solid ${C.border}`, borderRadius: '4px' } } }
const field = { width: '100%', px: 1.25, py: 0.75, fontSize: 15, border: '1px solid rgba(35,41,52,0.8)', borderRadius: '3px', '&.Mui-focused': { borderColor: C.primary } }

function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 90) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} days ago`
}

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`

/** Name and describe a snapshot of the store as it is now. */
export function CreateSnapshotDialog({ onClose }: { onClose: () => void }) {
  const act = useAction()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!name.trim()) return
    setBusy(true)
    const out = await act(() => post<SnapshotMeta>('/api/snapshots', { name: name.trim(), description: description.trim() }))
    setBusy(false)
    if (out) onClose()
  }
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth slotProps={paper}>
      <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); void submit() }} sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box>
          <Kicker color={C.signal}>Create snapshot</Kicker>
          <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 22, fontWeight: 800, textTransform: 'uppercase' }}>Snapshot the store</Box>
          <Box sx={{ mt: 0.5, fontSize: 14, lineHeight: 1.6, color: C.mutedFg }}>The whole store as it is now: the extract, the working set, drafts, pages, the library, captures, the queue and the log. The app keeps it, with the time and what it holds.</Box>
        </Box>
        <Box>
          <Kicker>Name</Kicker>
          <InputBase autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Before drafting the SMGs" sx={{ ...field, mt: 0.5 }} inputProps={{ maxLength: 80 }} />
        </Box>
        <Box>
          <Kicker>Description</Kicker>
          <InputBase value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is in it, and why you took it" multiline minRows={3} sx={{ ...field, mt: 0.5 }} />
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
          <Button variant="text" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<Plus size={14} />} disabled={!name.trim() || busy}>{busy ? 'Creating…' : 'Create snapshot'}</Button>
        </Box>
      </Box>
    </Dialog>
  )
}

function Stat({ label, value }: { label: string; value: number | null }) {
  if (value === null) return null
  return (
    <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
      <Box component="span" className="tnum" sx={{ color: C.foreground }}>{value.toLocaleString('en-GB')}</Box> {label}
    </Box>
  )
}

function SnapshotCard({ snap, reinstating, onReinstate }: { snap: SnapshotMeta; reinstating: boolean; onReinstate: () => void }) {
  const act = useAction()
  const [sure, setSure] = useState(false)
  const c = snap.counts
  return (
    <Box sx={{ borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(0,0,0,0.22)', p: 1.75, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Box component="span" sx={{ fontSize: 16, fontWeight: 600, color: C.foreground }}>{snap.name}</Box>
            {snap.origin === 'auto' && <Chip tone="muted" title="Made automatically before a reinstate">automatic</Chip>}
            {snap.origin === 'imported' && <Chip tone="ion" title="Added from a zip on disk">from a zip</Chip>}
          </Box>
          <Box sx={{ mt: 0.25, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>
            {new Date(snap.created).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · {ago(snap.created)} · {mb(snap.size)}
          </Box>
        </Box>
        <Box sx={{ display: 'flex', gap: 0.75, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <MonoButton onClick={() => window.location.assign(`/api/snapshots/${encodeURIComponent(snap.id)}/zip`)} title="Save this snapshot as a zip on your disk"><Download /> Export zip</MonoButton>
          <MonoButton hover={C.danger} title="Delete this kept snapshot. The store is not changed." onClick={() => (sure ? void act(() => post(`/api/snapshots/${encodeURIComponent(snap.id)}/delete`)) : (setSure(true), setTimeout(() => setSure(false), 3000)))} sx={sure ? { color: C.danger, borderColor: `${C.danger}88` } : undefined}>
            <Trash2 /> {sure ? 'Sure? Click again' : 'Delete'}
          </MonoButton>
          {reinstating ? (
            <Button variant="contained" size="small" startIcon={<RotateCcw size={14} />} onClick={onReinstate}>Reinstate</Button>
          ) : (
            <MonoButton hover={C.warn} onClick={onReinstate} title="Put the workshop back to this snapshot"><RotateCcw /> Reinstate</MonoButton>
          )}
        </Box>
      </Box>
      {snap.description && <Box sx={{ fontSize: 14, lineHeight: 1.55, color: 'rgba(236,240,244,0.85)', whiteSpace: 'pre-wrap' }}>{snap.description}</Box>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.75, rowGap: 0.25, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>
        <Stat label="rows" value={c.working} />
        <Stat label="drafts" value={c.drafts} />
        <Stat label="approved" value={c.approved} />
        <Stat label="exported" value={c.exported} />
        <Stat label="queued" value={c.queued} />
        <Stat label="pages" value={c.pages} />
        <Stat label="library" value={c.library} />
        <Stat label="captures" value={c.captures} />
      </Box>
      <Box sx={{ fontFamily: MONO, fontSize: 11, color: 'rgba(159,171,188,0.55)' }}>
        {snap.extract ?? 'extract unknown'}{snap.app.commit ? ` · app ${snap.app.version ?? ''} @ ${snap.app.commit}` : ''}
      </Box>
    </Box>
  )
}

/** Confirm a reinstate, with the choice to snapshot the store as it is first. */
function ReinstateConfirm({ snap, onClose }: { snap: SnapshotMeta; onClose: (done: boolean) => void }) {
  const act = useAction()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const out = await act(() => post('/api/snapshots/' + encodeURIComponent(snap.id) + '/reinstate', { keepCurrent: keep }))
    setBusy(false)
    if (!out) return
    clearPersisted()
    await qc.invalidateQueries()
    onClose(true)
    navigate('/')
  }
  return (
    <Dialog open onClose={() => onClose(false)} maxWidth="sm" fullWidth slotProps={paper}>
      <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box>
          <Kicker color={C.warn}>Reinstate snapshot</Kicker>
          <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 22, fontWeight: 800, textTransform: 'uppercase' }}>Go back to “{snap.name}”?</Box>
        </Box>
        <Box sx={{ fontSize: 15, lineHeight: 1.6, color: C.mutedFg }}>
          The workshop goes back to {new Date(snap.created).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Every change made since is replaced. Any run stops first. PostgreSQL is not migrated, and the card images and the site are not touched.
        </Box>
        <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer', fontSize: 15 }}>
          <Checkbox checked={keep} onChange={(e) => setKeep(e.target.checked)} size="small" />
          Snapshot the store as it is now first, so I can come back to it
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
          <Button variant="text" onClick={() => onClose(false)}>Cancel</Button>
          <Button variant="contained" startIcon={<RotateCcw size={14} />} disabled={busy} onClick={() => void go()}>{busy ? 'Reinstating…' : 'Reinstate'}</Button>
        </Box>
      </Box>
    </Dialog>
  )
}

/** Every kept snapshot, newest first. In reinstate mode, Reinstate is the main action on each. */
export function SnapshotsDialog({ mode, onClose }: { mode: 'view' | 'reinstate'; onClose: () => void }) {
  const { data: snaps } = useSnapshots()
  const act = useAction()
  const file = useRef<HTMLInputElement>(null)
  const [confirming, setConfirming] = useState<SnapshotMeta | null>(null)
  const [wiping, setWiping] = useState(false)
  const [wipeText, setWipeText] = useState('')
  const wipe = async () => {
    const out = await act(() => post('/api/snapshots/delete-all', { confirm: wipeText }))
    if (out) {
      setWiping(false)
      setWipeText('')
    }
  }
  const addZip = async (f: File | undefined) => {
    if (!f) return
    await act(() => upload(`/api/snapshots/add?name=${encodeURIComponent(f.name)}`, f))
    if (file.current) file.current.value = ''
  }
  const total = (snaps ?? []).reduce((a, s) => a + s.size, 0)
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth slotProps={paper}>
      <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 1.5, maxHeight: '86vh' }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
          <Box sx={{ flex: 1 }}>
            <Kicker color={mode === 'reinstate' ? C.warn : C.primary} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, '& svg': { width: 12, height: 12 } }}>
              {mode === 'reinstate' ? <History /> : <Archive />} {mode === 'reinstate' ? 'reinstate snapshot' : 'snapshots'}
            </Kicker>
            <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 22, fontWeight: 800, textTransform: 'uppercase' }}>{mode === 'reinstate' ? 'Pick a snapshot to go back to' : 'Kept snapshots'}</Box>
          </Box>
          {snaps && <Chip>{snaps.length} · {mb(total)}</Chip>}
        </Box>
        <Box sx={{ minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 1, pr: 0.5 }}>
          {!snaps && <Box sx={{ color: C.mutedFg }}>Loading…</Box>}
          {snaps?.length === 0 && <Box sx={{ py: 3, textAlign: 'center', color: C.mutedFg, fontSize: 15 }}>No snapshots yet. Create one in Settings, or add a zip from disk below.</Box>}
          {snaps?.map((s) => <SnapshotCard key={s.id} snap={s} reinstating={mode === 'reinstate'} onReinstate={() => setConfirming(s)} />)}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, borderTop: '1px solid rgba(35,41,52,0.5)', pt: 1.5 }}>
          <MonoButton onClick={() => file.current?.click()} title="Check a snapshot zip from disk and add it to this list"><Upload /> Add a zip from disk</MonoButton>
          <input ref={file} type="file" accept=".zip" hidden onChange={(e) => void addZip(e.target.files?.[0])} />
          <Box sx={{ display: 'flex', gap: 1 }}>
            {(snaps?.length ?? 0) > 0 && <MonoButton hover={C.danger} onClick={() => setWiping((v) => !v)} title="Delete every kept snapshot. This is the only place snapshots are deleted."><Trash2 /> Delete all</MonoButton>}
            <Button variant="text" onClick={onClose}>Close</Button>
          </Box>
        </Box>
        {wiping && (
          <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); void wipe() }} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, borderRadius: '3.6px', border: '1px solid rgba(255,0,85,0.45)', bgcolor: 'rgba(255,0,85,0.07)', p: 1.5 }}>
            <Box sx={{ flex: '1 1 260px', fontSize: 14, lineHeight: 1.5, color: C.mutedFg }}>Deletes all {snaps?.length} kept snapshots ({mb(total)}). Export any you want first. The store is not changed.</Box>
            <InputBase autoFocus value={wipeText} onChange={(e) => setWipeText(e.target.value)} placeholder="Type DELETE ALL" sx={{ width: 180, height: 36, px: 1.25, fontFamily: MONO, fontSize: 14, border: '1px solid rgba(255,0,85,0.4)', bgcolor: 'rgba(0,0,0,0.3)' }} />
            <Button type="submit" disabled={wipeText !== 'DELETE ALL'} sx={{ height: 36, px: 2, fontWeight: 700, bgcolor: C.danger, color: '#fff', '&:hover': { bgcolor: 'rgba(255,0,85,0.9)' }, '&.Mui-disabled': { bgcolor: 'rgba(255,0,85,0.35)', color: 'rgba(255,255,255,0.6)' } }}>Delete all snapshots</Button>
          </Box>
        )}
      </Box>
      {confirming && <ReinstateConfirm snap={confirming} onClose={(done) => { setConfirming(null); if (done) onClose() }} />}
    </Dialog>
  )
}
