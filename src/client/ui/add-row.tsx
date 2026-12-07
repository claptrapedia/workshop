import { useState } from 'react'
import { Box, Button, Dialog, InputBase } from '@mui/material'
import { Plus } from 'lucide-react'
import { post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Kicker } from './kit.tsx'

const KINDS = [
  { id: 'location', label: 'Location' },
  { id: 'enemy', label: 'Enemy' },
  { id: 'mission', label: 'Mission' },
] as const

/**
 * Add a row by hand: an enemy, location or mission the pages name but the extract has no record
 * of. It joins the Library like any other row; Find pages and Write draft work from its name.
 */
export function AddRowButton() {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('location')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const act = useAction()
  const close = () => {
    setOpen(false)
    setName('')
    setError(null)
  }
  const add = async () => {
    if (!name.trim()) return
    try {
      await post('/api/candidates/manual', { kind, name })
      close()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <>
      <Button variant="outlined" startIcon={<Plus />} onClick={() => setOpen(true)} title="Add an enemy, location or mission the pages name but the extract does not have">Add a row</Button>
      {open && (
        <Dialog open onClose={close} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { bgcolor: C.popover, border: `1px solid ${C.border}`, borderRadius: '4px' } } }}>
          <Box component="form" onSubmit={(e) => { e.preventDefault(); void act(add) }} sx={{ p: 3, pb: 2.5, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
            <Box>
              <Kicker color={C.primary}>add by hand</Kicker>
              <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 20, fontWeight: 700, textTransform: 'uppercase' }}>Add a row</Box>
              <Box sx={{ mt: 0.5, fontSize: 14, lineHeight: 1.6, color: C.mutedFg }}>For something the pages name that the extract has no record of. Use the name the game shows. Its DLC comes from its pages when the draft is written.</Box>
            </Box>
            <Box sx={{ display: 'flex', gap: 0.75 }}>
              {KINDS.map((k) => (
                <Box key={k.id} component="button" type="button" onClick={() => setKind(k.id)} sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', px: 1.25, py: 0.6, borderRadius: '3px', cursor: 'pointer', border: `1px solid ${kind === k.id ? C.primary : 'rgba(35,41,52,0.8)'}`, bgcolor: kind === k.id ? 'rgba(0,240,255,0.08)' : 'transparent', color: kind === k.id ? C.primary : C.mutedFg }}>
                  {k.label}
                </Box>
              ))}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', height: 38, px: 1.25, border: `1px solid ${error ? C.danger : 'rgba(35,41,52,0.8)'}`, borderRadius: '3px', '&:focus-within': { borderColor: error ? C.danger : C.primary } }}>
              <InputBase autoFocus fullWidth value={name} onChange={(e) => { setName(e.target.value); setError(null) }} placeholder={kind === 'location' ? "Craw's Lair" : kind === 'enemy' ? 'Mad Mel' : 'Circle of Duty: Corporal'} sx={{ fontSize: 15 }} />
            </Box>
            {error && <Box sx={{ fontSize: 13.5, color: C.danger }}>{error}</Box>}
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
              <Button variant="text" onClick={close}>Cancel</Button>
              <Button variant="contained" type="submit" disabled={!name.trim()}>Add</Button>
            </Box>
          </Box>
        </Dialog>
      )}
    </>
  )
}
