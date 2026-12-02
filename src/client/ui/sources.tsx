import { useState, type ReactNode } from 'react'
import { Box, Dialog } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Download, ExternalLink, X } from 'lucide-react'
import { get, post } from '../api.ts'
import { openSource } from '../extension.ts'
import { useAction, useWork } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Chip, CopyAction, Kicker, MonoButton, TextAction, type Tone } from './kit.tsx'
import { ImageZoom } from './image-zoom.tsx'

export type CaptureSummary = {
  method: 'fetch' | 'extension'
  capturedAt: string
  chars: number
  signal: { kind: 'wiki'; revid: number; timestamp: string } | { kind: 'http'; etag: string | null; lastModified: string | null; factsHash: string } | null
  needsRecapture: boolean
  recaptureReason: string | null
  checkedAt: string | null
  title: string | null
  card?: CardSummary | null
} | null

export type CardReading = {
  level: number | null
  title: string | null
  manufacturer: string | null
  damage: number | null
  projectiles: number | null
  accuracy: number | null
  fire_rate: number | null
  magazine: number | null
  capacity: number | null
  recharge_rate: number | null
  element: string | null
  multiplier: number | null
  lines: string[]
}

export type CardSummary = { image: string; src: string; reading: CardReading | null; model: string | null }

/** The item card image the app saved from a page, and what the agent read off it. */
export function CardView({ card }: { card: CardSummary }) {
  const [zoom, setZoom] = useState(false)
  const r = card.reading
  const stats: [string, string | number | null][] = r
    ? [
        ['level', r.level],
        ['damage', r.damage === null ? null : `${r.damage}${r.projectiles ? ` x${r.projectiles}` : ''}`],
        ['accuracy', r.accuracy],
        ['fire rate', r.fire_rate],
        ['magazine', r.magazine],
        ['capacity', r.capacity],
        ['recharge', r.recharge_rate],
        ['element', r.element ? `${r.element}${r.multiplier ? ` x${r.multiplier}` : ''}` : null],
      ]
    : []
  return (
    <Box sx={{ mt: 1, display: 'flex', gap: 1.5, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <Box component="button" type="button" onClick={() => setZoom(true)} sx={{ flex: '0 0 auto', lineHeight: 0, p: 0, bgcolor: 'transparent', border: '1px solid rgba(35,41,52,0.7)', cursor: 'zoom-in' }} title="The item card image the roll is read from. Click to enlarge">
        <Box component="img" src={card.image} alt="Item card" sx={{ display: 'block', width: 220, maxWidth: '100%', height: 'auto' }} />
      </Box>
      {zoom && <ImageZoom src={card.image} alt="Item card" caption={`Item card · ${card.src}`} onClose={() => setZoom(false)} />}
      <Box sx={{ minWidth: 140, flex: 1 }}>
        <Kicker>item card · {r ? 'read' : 'not read yet'}</Kicker>
        {r ? (
          <Box sx={{ mt: 0.75, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.25, fontFamily: MONO, fontSize: 12 }}>
            {stats.filter(([, v]) => v !== null).map(([k, v]) => (
              <Box key={k} sx={{ display: 'contents' }}>
                <Box sx={{ color: 'rgba(159,171,188,0.7)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{k}</Box>
                <Box sx={{ color: C.foreground }}>{v}</Box>
              </Box>
            ))}
            {card.model && <Box sx={{ gridColumn: '1 / -1', mt: 0.5, color: 'rgba(159,171,188,0.6)' }}>read by {card.model}</Box>}
          </Box>
        ) : (
          <Box sx={{ mt: 0.75, fontFamily: MONO, fontSize: 12, lineHeight: 1.6, color: 'rgba(159,171,188,0.7)' }}>The agent reads it when the draft is written. The roll comes from this card.</Box>
        )}
      </Box>
    </Box>
  )
}

export function siteLabel(url: string): string {
  try {
    const host = new URL(url).hostname
    if (host === 'borderlands.fandom.com') return 'Wiki'
    if (host.endsWith('lootlemon.com')) return 'LootLemon'
    return host.replace(/^www\./, '')
  } catch {
    return 'Web'
  }
}

export function pageLabel(url: string): string {
  try {
    const u = new URL(url)
    if (u.hostname === 'borderlands.fandom.com') return decodeURIComponent(u.pathname.replace(/^\/wiki\//, '')).replace(/_/g, ' ')
    return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? u.hostname)
  } catch {
    return url
  }
}

export function signalText(c: CaptureSummary): string {
  if (!c) return 'no capture yet'
  const s = c.signal
  const sig = !s ? 'no change signal' : s.kind === 'wiki' ? `revision ${s.revid}` : [s.etag ? `ETag ${s.etag.slice(0, 12)}` : null, s.lastModified ? `modified ${new Date(s.lastModified).toLocaleDateString('en-GB')}` : null, `fact hash ${s.factsHash.slice(0, 8)}`].filter(Boolean).join(' · ')
  return `${sig} · ${c.chars.toLocaleString('en-GB')} chars · ${new Date(c.capturedAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}`
}

function statusOf(c: CaptureSummary): { label: string; tone: Tone } {
  if (!c) return { label: 'not captured', tone: 'muted' }
  if (c.needsRecapture) return { label: 'recapture', tone: 'warn' }
  return { label: c.method === 'extension' ? 'extension' : 'fetched', tone: 'signal' }
}

/** The capture modal: the exact text that was stored, and Copy. No editor. */
export function CaptureDialog({ url, onClose }: { url: string | null; onClose: () => void }) {
  const { report } = useWork()
  const { data } = useQuery({
    queryKey: ['capture', url],
    queryFn: () => get<{ url: string; text: string; title: string | null; method: string; capturedAt: string; needsRecapture: boolean; recaptureReason: string | null }>(`/api/captures?url=${encodeURIComponent(url!)}`),
    enabled: !!url,
  })
  return (
    <Dialog open={!!url} onClose={onClose} maxWidth="md" fullWidth>
      {url && (
        <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Kicker color={C.primary}>Stored capture</Kicker>
              <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 20, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{data?.title || pageLabel(url)}</Box>
              <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: C.mutedFg, wordBreak: 'break-all' }}>{url}</Box>
            </Box>
            <TextAction onClick={onClose}><X /> Close</TextAction>
          </Box>
          {data && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
              <Chip tone="signal">{data.method === 'extension' ? 'extension' : 'fetched'}</Chip>
              <Chip>{new Date(data.capturedAt).toLocaleString('en-GB')}</Chip>
              <Chip>{data.text.length.toLocaleString('en-GB')} chars</Chip>
              {data.needsRecapture && <Chip tone="warn">needs a new capture</Chip>}
              <Box sx={{ ml: 'auto' }}>
                <CopyAction text={data.text} onCopied={() => report('success', `${data.title || pageLabel(url)} capture copied.`)} />
              </Box>
            </Box>
          )}
          <Box sx={{ maxHeight: '56vh', overflowY: 'auto', borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(0,0,0,0.45)', p: 2 }}>
            <Box component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: MONO, fontSize: 13, lineHeight: 1.85, color: 'rgba(236,240,244,0.85)' }}>{data?.text ?? 'Loading…'}</Box>
          </Box>
          <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: 1.6, color: C.mutedFg }}>
            The capture is evidence, not prose. There is no editor: run Fetch again, or send a new capture from the extension, to replace the stored text.
          </Box>
        </Box>
      )}
    </Dialog>
  )
}

/**
 * Copies a row's slug before one of its pages opens, so the file name for an image saved from
 * that page is already on the clipboard. Called inside the click, so the browser allows it.
 */
export function useCopySlug(slug?: string | null): () => void {
  const { report } = useWork()
  return () => {
    if (!slug) return
    void navigator.clipboard?.writeText(slug).then(() => report('success', `Slug copied: ${slug}`)).catch(() => {})
  }
}

/**
 * One saved URL: Open, Fetch, and the capture status, which opens the stored text.
 * Used for an item's sources, the shared sources and the proofs.
 */
export function SourceRow({ url, owner, ownerName, candidateId, capture, extra, below, muted, badge, slug }: { url: string; owner: string; ownerName: string; candidateId?: string | null; capture: CaptureSummary; extra?: ReactNode; below?: ReactNode; muted?: boolean; badge?: ReactNode; /** Copied to the clipboard whenever the page is opened. */ slug?: string | null }) {
  const act = useAction()
  const copySlug = useCopySlug(slug)
  const [open, setOpen] = useState(false)
  const status = statusOf(capture)
  return (
    <Box data-url={url} sx={{ py: 1.25, borderBottom: '1px solid rgba(35,41,52,0.3)', '&:last-of-type': { borderBottom: 0 }, opacity: muted ? 0.55 : 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15, fontWeight: 500, color: C.foreground }}>
            {siteLabel(url)} · {pageLabel(url)}
          </Box>
          {badge}
          <Box sx={{ mt: 0.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{signalText(capture)}</Box>
        </Box>
        <Chip tone={status.tone} onClick={capture ? () => setOpen(true) : undefined} title={capture ? 'Show the exact stored text' : 'Nothing stored yet'}>
          {status.label}
        </Chip>
      </Box>
      {capture?.needsRecapture && capture.recaptureReason && <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: C.amber }}>{capture.recaptureReason}</Box>}
      <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
        <Box component="a" href={url} target="_blank" rel="noreferrer" onClick={copySlug} sx={{ minWidth: 0, flex: '1 1 220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.7)', '&:hover': { color: C.primary } }}>
          {url}
        </Box>
        <MonoButton
          onClick={() => {
            copySlug()
            void openSource(url, owner, ownerName)
          }}
          title={slug ? `Copy the slug ${slug}, then launch the page in your browser for the extension` : 'Launch the page in your browser for the extension'}
        >
          <ExternalLink /> Open
        </MonoButton>
        <MonoButton hover={C.signal} onClick={() => void act(() => post('/api/captures/fetch', { url, candidateId: candidateId ?? null, name: ownerName }))} title="Capture the rendered article automatically"><Download /> Fetch</MonoButton>
        {extra}
      </Box>
      {below}
      <CaptureDialog url={open ? url : null} onClose={() => setOpen(false)} />
    </Box>
  )
}
