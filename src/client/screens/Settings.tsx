import { useRef, useState } from 'react'
import { clearPersisted } from '../persist.ts'
import { Box, Button, Dialog, InputBase } from '@mui/material'
import { useQueryClient } from '@tanstack/react-query'
import { Download, Eraser, TriangleAlert, Upload } from 'lucide-react'
import { useNavigate } from 'react-router'
import { post, upload } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Chip, Kicker, PageHeader, Panel } from '../ui/kit.tsx'
import { DatabasePanel } from './DatabasePanel.tsx'
import { AgentsPanel } from './AgentsPanel.tsx'

function SettingRow({ index, title, copy, hue, children }: { index: string; title: string; copy: string; hue: string; children: React.ReactNode }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 1.5, alignItems: { md: 'center' }, justifyContent: { md: 'space-between' }, borderBottom: '1px solid rgba(35,41,52,0.4)', px: 2, py: 2, '&:last-of-type': { borderBottom: 0 } }}>
      <Box sx={{ minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box component="span" className="tnum" sx={{ fontFamily: MONO, fontSize: 12, color: hue }}>{index}</Box>
          <Box component="h3" sx={{ m: 0, fontSize: 16, fontWeight: 600, color: C.foreground }}>{title}</Box>
        </Box>
        <Box component="p" sx={{ m: 0, mt: 0.5, maxWidth: 640, fontSize: 14.5, lineHeight: 1.6, color: C.mutedFg }}>{copy}</Box>
      </Box>
      <Box sx={{ display: 'flex', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>{children}</Box>
    </Box>
  )
}

export default function Settings() {
  const act = useAction()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const [staged, setStaged] = useState<{ token: string; created: string } | null>(null)
  const [confirmText, setConfirmText] = useState('')

  const importFile = async (f: File | undefined) => {
    if (!f) return
    const result = await act(() => upload<{ token: string; created: string }>('/api/snapshot/stage', f))
    if (file.current) file.current.value = ''
    if (result) setStaged(result)
  }

  const confirm = async () => {
    if (!staged) return
    const token = staged.token
    setStaged(null)
    await act(() => post('/api/snapshot/confirm', { token }))
    await qc.invalidateQueries()
    navigate('/')
  }

  const cancel = async () => {
    if (!staged) return
    const token = staged.token
    setStaged(null)
    await act(() => post('/api/snapshot/cancel', { token }))
  }

  const reset = async () => {
    const out = await act(() => post<{ ok: boolean }>('/api/reset', { text: confirmText }))
    setConfirmText('')
    if (out?.ok) {
      clearPersisted()
      await qc.invalidateQueries()
      navigate('/')
    }
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader
        step="Settings"
        title="Workshop store"
        description="A snapshot is the whole store as a zip: the extract, the working set, removals, drafts, sources, shared sources, captures, change signals, the queue, export history, manual names and the activity log. It is not the app, the card images or the catalogue database."
        meta={
          <>
            <Chip tone="signal">local</Chip>
            <Chip>127.0.0.1:7914</Chip>
            <Chip>single operator</Chip>
          </>
        }
      />
      <Panel title="Controls" kicker="the store" accent={C.violet} dense>
        <SettingRow index="01" hue={C.signal} title="Export snapshot" copy="Downloads the store as a zip immediately. There is no confirmation.">
          <Button variant="outlined" startIcon={<Download />} component="a" href="/api/snapshot/export" download>Export snapshot</Button>
        </SettingRow>
        <SettingRow index="02" hue={C.primary} title="Import snapshot" copy="The zip is checked before anything changes. A file that is not a snapshot from this workshop, or that is missing a part, is refused and the store stays. A valid one asks first.">
          <Button variant="outlined" startIcon={<Upload />} onClick={() => file.current?.click()}>Import snapshot</Button>
          <input ref={file} type="file" accept=".zip" hidden onChange={(e) => void importFile(e.target.files?.[0])} />
        </SettingRow>
        <SettingRow index="03" hue={C.warn} title="Clear generated work" copy="Stops a run, then deletes drafts, the queue, agent caches and export history. The extract, the working set, removals, sources, captures, rejected URLs, corrections, image choices, manual names and the log stay.">
          <Button variant="outlined" startIcon={<Eraser />} onClick={() => void act(() => post('/api/clear-generated'))}>Clear generated work</Button>
        </SettingRow>
      </Panel>

      <AgentsPanel />

      <DatabasePanel />

      <Box sx={{ borderRadius: '5.6px', border: '1px solid rgba(255,0,85,0.5)', borderTop: `2px solid ${C.danger}`, bgcolor: 'rgba(255,0,85,0.07)', p: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <TriangleAlert size={20} color={C.danger} />
          <Box component="h3" sx={{ m: 0, fontSize: 20, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: C.danger }}>Reset app</Box>
        </Box>
        <Box component="p" sx={{ m: 0, mt: 1, maxWidth: 720, fontSize: 15, lineHeight: 1.6, color: C.mutedFg }}>
          Deletes the workshop store: the extract, the working set, removals, drafts, sources, shared sources, captures, the queue, export history, the log, the previous-store copy and the remembered agent. The next screen is the upload splash. The database repo, the site repo, the extractions repo, the card images and any snapshot you saved stay.
        </Box>
        <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); void reset() }} sx={{ mt: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <InputBase value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="Type CONFIRM" sx={{ width: 220, height: 44, px: 1.5, fontFamily: MONO, fontSize: 15, border: '1px solid rgba(255,0,85,0.4)', bgcolor: 'rgba(0,0,0,0.3)' }} />
          <Button type="submit" disabled={confirmText !== 'CONFIRM'} sx={{ height: 44, px: 3, fontSize: 16, fontWeight: 700, bgcolor: C.danger, color: '#fff', '&:hover': { bgcolor: 'rgba(255,0,85,0.9)' }, '&.Mui-disabled': { bgcolor: 'rgba(255,0,85,0.35)', color: 'rgba(255,255,255,0.6)' } }}>
            Reset app
          </Button>
          <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.7)' }}>any other text does nothing</Box>
        </Box>
      </Box>

      <Dialog open={!!staged} onClose={() => void cancel()} maxWidth="sm" fullWidth>
        <Box sx={{ p: 3 }}>
          <Kicker color={C.warn}>Import snapshot</Kicker>
          <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 22, fontWeight: 800, textTransform: 'uppercase' }}>Replace the store?</Box>
          <Box component="p" sx={{ fontSize: 15, lineHeight: 1.6, color: C.mutedFg }}>
            This puts the workshop back to the snapshot taken {staged?.created ? new Date(staged.created).toLocaleString('en-GB') : ''}. Every change made after it will be discarded. The store you have now is kept as the previous copy until the next successful import. PostgreSQL is not migrated.
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            <Button variant="text" onClick={() => void cancel()}>Cancel</Button>
            <Button variant="contained" onClick={() => void confirm()}>Replace the store</Button>
          </Box>
        </Box>
      </Dialog>
    </Box>
  )
}
