import { useState } from 'react'
import { Box, Dialog } from '@mui/material'
import { ExternalLink, ImageOff, RotateCcw, Trash2, X } from 'lucide-react'
import { post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { CopyAction, Kicker, MonoButton, TextAction } from './kit.tsx'

/** A picture the agent kept from a page: saved under src/data/img/_workshop-sources, or picked but not downloaded. */
export type DeletedImage = { id: number; pageUrl: string; src: string; alt: string | null; why: string | null }
export type SourceImage = { id: number; pageUrl: string; src: string; alt: string | null; why: string | null; model: string | null; url: string | null; file: string | null; width: number | null; height: number | null; error: string | null }

const CHECKER = 'repeating-conic-gradient(rgba(255,255,255,0.05) 0% 25%, transparent 0% 50%) 50% / 12px 12px'

function Thumb({ image, onOpen }: { image: SourceImage; onOpen: () => void }) {
  const act = useAction()
  return (
    <Box sx={{ position: 'relative', width: 76, height: 76, flexShrink: 0, borderRadius: '3.6px', border: `1px ${image.url ? 'solid' : 'dashed'} rgba(35,41,52,0.9)`, background: CHECKER, bgcolor: 'rgba(0,0,0,0.35)', '&:hover .trash': { opacity: 1 } }}>
      <Box component="button" type="button" onClick={onOpen} title={image.why ?? image.alt ?? ''} sx={{ display: 'grid', placeItems: 'center', width: '100%', height: '100%', p: 0.5, border: 0, bgcolor: 'transparent', cursor: 'zoom-in' }}>
        {image.url ? (
          <Box component="img" src={image.url} alt={image.alt ?? ''} loading="lazy" sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        ) : (
          <Box sx={{ display: 'grid', placeItems: 'center', gap: 0.25, color: C.amber, fontFamily: MONO, fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.1em', textAlign: 'center' }}>
            <ImageOff size={14} />
            not saved
          </Box>
        )}
      </Box>
      <Box
        component="button"
        type="button"
        className="trash"
        title="Delete this image: the file goes from disk and a later fetch will not bring it back. Show deleted under the strip restores it."
        onClick={() => void act(() => post(`/api/source-images/${image.id}/delete`))}
        sx={{ position: 'absolute', top: 3, right: 3, display: 'grid', placeItems: 'center', width: 22, height: 22, p: 0, borderRadius: '3px', border: '1px solid rgba(255,0,85,0.5)', bgcolor: 'rgba(10,12,16,0.85)', color: C.danger, cursor: 'pointer', opacity: { xs: 1, md: 0 }, transition: 'opacity .15s', '&:hover': { bgcolor: 'rgba(255,0,85,0.2)' } }}
      >
        <Trash2 size={12} />
      </Box>
    </Box>
  )
}

function Viewer({ image, onClose }: { image: SourceImage; onClose: () => void }) {
  const act = useAction()
  return (
    <Dialog open onClose={onClose} maxWidth="md" slotProps={{ paper: { sx: { bgcolor: C.popover, border: `1px solid ${C.border}`, borderRadius: '4px' } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 1.25, borderBottom: '1px solid rgba(35,41,52,0.7)' }}>
        <Kicker>Source image</Kicker>
        <Box sx={{ flex: 1 }} />
        <Box component="button" type="button" onClick={onClose} sx={{ display: 'grid', placeItems: 'center', border: 0, bgcolor: 'transparent', color: C.mutedFg, cursor: 'pointer' }}><X size={16} /></Box>
      </Box>
      <Box sx={{ display: 'grid', placeItems: 'center', p: 2, background: CHECKER, minWidth: { md: 480 } }}>
        {image.url ? (
          <Box component="img" src={image.url} alt={image.alt ?? ''} sx={{ width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '78vh', objectFit: 'contain' }} />
        ) : (
          <Box sx={{ p: 4, textAlign: 'center', color: C.amber, fontSize: 14 }}>{image.error ?? 'Not downloaded.'}</Box>
        )}
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.75, px: 2, py: 1.5, fontSize: 13, borderTop: '1px solid rgba(35,41,52,0.7)' }}>
        {image.file && (
          <>
            <Kicker>file</Kicker>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, fontFamily: MONO, fontSize: 12 }}>
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>src/data/img/{image.file}</Box>
              <CopyAction text={`src/data/img/${image.file}`} />
            </Box>
          </>
        )}
        {image.width && (
          <>
            <Kicker>size</Kicker>
            <Box sx={{ fontFamily: MONO, fontSize: 12 }}>{image.width} × {image.height}</Box>
          </>
        )}
        {image.why && (
          <>
            <Kicker>why</Kicker>
            <Box sx={{ color: 'rgba(236,240,244,0.85)' }}>{image.why}{image.model ? <Box component="span" sx={{ color: C.mutedFg }}> · {image.model}</Box> : null}</Box>
          </>
        )}
        <Kicker>from</Kicker>
        <Box sx={{ display: 'flex', gap: 1.5, minWidth: 0, fontFamily: MONO, fontSize: 12 }}>
          <Box component="a" href={image.src} target="_blank" rel="noreferrer" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: C.primary }}>original <ExternalLink size={11} /></Box>
          <Box component="a" href={image.pageUrl} target="_blank" rel="noreferrer" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: C.primary }}>page <ExternalLink size={11} /></Box>
        </Box>
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', px: 2, pb: 1.5 }}>
        <Box
          component="button"
          type="button"
          onClick={() => void act(() => post(`/api/source-images/${image.id}/delete`)).then(onClose)}
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, borderRadius: '3.6px', border: '1px solid rgba(255,0,85,0.45)', bgcolor: 'transparent', px: 1.25, py: 0.5, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.danger, cursor: 'pointer', '&:hover': { bgcolor: 'rgba(255,0,85,0.12)' } }}
        >
          <Trash2 size={12} /> Delete image
        </Box>
      </Box>
    </Dialog>
  )
}

/** Pictures deleted from this page, with Restore: it is kept again and downloaded straight away. */
function DeletedList({ images }: { images: DeletedImage[] }) {
  const act = useAction()
  const [open, setOpen] = useState(false)
  return (
    <Box sx={{ mt: 0.5 }}>
      <TextAction onClick={() => setOpen((v) => !v)} sx={{ fontSize: 11 }}>{open ? 'hide' : 'show'} {images.length} deleted</TextAction>
      {open && (
        <Box sx={{ mt: 0.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          {images.map((img) => (
            <Box key={img.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 12.5, color: C.mutedFg }}>
              <Box sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={img.why ?? img.alt ?? img.src}>
                {img.why ?? img.alt ?? decodeURIComponent(img.src.split('/').filter((p) => !/^(revision|latest|scale-to-width-down|\d+)$/.test(p)).pop()?.split('?')[0] ?? img.src)}
              </Box>
              <Box component="a" href={img.src} target="_blank" rel="noreferrer" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontFamily: MONO, fontSize: 11, color: C.primary, flexShrink: 0 }}>original <ExternalLink size={10} /></Box>
              <MonoButton hover={C.signal} onClick={() => void act(() => post(`/api/source-images/${img.id}/restore`))} title="Keep this picture again and download it now"><RotateCcw /> Restore</MonoButton>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}

/** The kept pictures from one page, as a slim strip of thumbnails. Nothing shows when there are none. */
export function SourceImageStrip({ images, deleted = [] }: { images: SourceImage[]; deleted?: DeletedImage[] }) {
  const [open, setOpen] = useState<SourceImage | null>(null)
  if (!images.length && !deleted.length) return null
  const shown = open ? images.find((i) => i.id === open.id) ?? null : null
  return (
    <Box sx={{ mt: 1 }}>
      <Box sx={{ mb: 0.5, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.7)' }}>
        source images · {images.length}
      </Box>
      {images.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {images.map((img) => (
            <Thumb key={img.id} image={img} onOpen={() => setOpen(img)} />
          ))}
        </Box>
      )}
      {deleted.length > 0 && <DeletedList images={deleted} />}
      {shown && <Viewer image={shown} onClose={() => setOpen(null)} />}
    </Box>
  )
}
