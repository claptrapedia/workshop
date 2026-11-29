import { useRef, useState } from 'react'
import { Box } from '@mui/material'
import { FileArchive } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { upload } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { EXTRACT_ID } from '../../shared/vocab.ts'

/** The only screen before the extract is uploaded. */
export default function Splash() {
  const input = useRef<HTMLInputElement>(null)
  const act = useAction()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    await act(() => upload(`/api/upload?name=${encodeURIComponent(file.name)}`, file), 'The upload did not finish.')
    setBusy(false)
    if (input.current) input.current.value = ''
    await qc.invalidateQueries()
  }

  return (
    <Box sx={{ mx: 'auto', display: 'flex', maxWidth: 576, flexDirection: 'column', alignItems: 'center', py: { xs: 5, md: 8 }, textAlign: 'center' }}>
      <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.2em', color: C.mutedFg }}>
        {EXTRACT_ID}
      </Box>
      <Box component="h1" sx={{ m: 0, mt: 2, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1, letterSpacing: '-0.01em', fontSize: { xs: 32, md: 44 }, color: C.foreground }}>
        Claptrapedia Workshop
      </Box>
      <Box component="p" sx={{ m: 0, mt: 2, fontSize: 17, color: C.mutedFg }}>Upload the Borderlands 1 Enhanced extract.</Box>
      <Box
        component="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e: React.DragEvent) => e.preventDefault()}
        onDrop={(e: React.DragEvent) => {
          e.preventDefault()
          void onFile(e.dataTransfer.files[0])
        }}
        sx={{ mt: 4, display: 'flex', width: '100%', flexDirection: 'column', alignItems: 'center', gap: 1.5, borderRadius: '5.6px', border: '1px dashed rgba(0,240,255,0.4)', bgcolor: 'rgba(0,240,255,0.05)', px: 3, py: 5, cursor: busy ? 'progress' : 'pointer', transition: 'border-color .15s, background-color .15s', '&:hover:not(:disabled)': { borderColor: 'rgba(0,240,255,0.7)', bgcolor: 'rgba(0,240,255,0.09)' } }}
      >
        <Box component="span" className="ion-glow" sx={{ display: 'grid', placeItems: 'center', width: 48, height: 48, borderRadius: '3.6px', border: '1px solid rgba(0,240,255,0.45)', bgcolor: 'rgba(0,240,255,0.1)', color: C.primary }}>
          <FileArchive size={20} />
        </Box>
        <Box component="span" sx={{ fontSize: 17, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: C.foreground }}>
          {busy ? 'Reading the zip' : 'Choose the zip'}
        </Box>
        <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.14em', color: C.mutedFg }}>
          one file · unzipped into the workshop store
        </Box>
      </Box>
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      <Box component="p" sx={{ m: 0, mt: 3, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(159,171,188,0.6)' }}>
        expected · {EXTRACT_ID}.zip
      </Box>
      <Box component="p" sx={{ m: 0, mt: 1, maxWidth: 384, fontSize: 14, lineHeight: 1.6, color: 'rgba(159,171,188,0.7)' }}>
        Extractor 0.3.2, format 1, status complete, created on 10 November 2026. A different file is refused and the reason appears under the work bar.
      </Box>
    </Box>
  )
}
