import { useState } from 'react'
import { Box, Dialog } from '@mui/material'
import { ExternalLink, X } from 'lucide-react'
import { C, MONO } from '../theme.ts'

/**
 * A large view of one image, centred, using most of the screen. The image shows at its own
 * size when it fits and shrinks to fit when it does not; it is never stretched past its size.
 */
export function ImageZoom({ src, alt, caption, onClose }: { src: string; alt: string; caption?: string; onClose: () => void }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth={false}
      slotProps={{
        paper: { sx: { m: 0, maxWidth: '94vw', maxHeight: '94vh', bgcolor: C.popover, border: `1px solid ${C.border}`, borderRadius: '4px', overflow: 'hidden', display: 'flex', flexDirection: 'column' } },
        backdrop: { sx: { bgcolor: 'rgba(3,5,9,0.86)', backdropFilter: 'blur(3px)' } },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1, borderBottom: '1px solid rgba(35,41,52,0.6)', fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>
        <Box component="span" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{caption ?? alt}</Box>
        {size && <Box component="span" className="tnum" sx={{ flexShrink: 0 }}>{size.w} × {size.h}</Box>}
        <Box component="a" href={src} target="_blank" rel="noreferrer" title="Open the file in a new tab" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: C.primary, flexShrink: 0 }}>open <ExternalLink size={12} /></Box>
        <Box component="button" type="button" onClick={onClose} title="Close (Esc)" sx={{ display: 'inline-flex', border: 0, bgcolor: 'transparent', color: C.mutedFg, cursor: 'pointer', p: 0.25, '&:hover': { color: C.foreground } }}><X size={16} /></Box>
      </Box>
      <Box
        onClick={onClose}
        sx={{
          minHeight: 0,
          flex: 1,
          display: 'grid',
          placeItems: 'center',
          p: 2,
          overflow: 'auto',
          cursor: 'zoom-out',
          // A checkerboard behind transparent card art.
          backgroundColor: '#0b0e14',
          backgroundImage: 'linear-gradient(45deg, rgba(255,255,255,0.03) 25%, transparent 25%, transparent 75%, rgba(255,255,255,0.03) 75%), linear-gradient(45deg, rgba(255,255,255,0.03) 25%, transparent 25%, transparent 75%, rgba(255,255,255,0.03) 75%)',
          backgroundSize: '24px 24px',
          backgroundPosition: '0 0, 12px 12px',
        }}
      >
        <Box
          component="img"
          src={src}
          alt={alt}
          onLoad={(e: React.SyntheticEvent<HTMLImageElement>) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          sx={{ display: 'block', width: 'auto', height: 'auto', maxWidth: 'calc(94vw - 32px)', maxHeight: 'calc(94vh - 32px - 41px)', objectFit: 'contain' }}
        />
      </Box>
    </Dialog>
  )
}
