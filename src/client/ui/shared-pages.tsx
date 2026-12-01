import { useMemo, useState, type ReactNode } from 'react'
import { Box, Button, Dialog, InputBase } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, CornerLeftUp, Layers, Search, Share2, Trash2 } from 'lucide-react'
import { get, post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Kicker, MonoButton } from './kit.tsx'
import { SourceRow, type CaptureSummary } from './sources.tsx'

/**
 * Shared pages: one page on a place in the Library tree (Everything, Weapons, Weapons → SMG),
 * or on an element or a brand, used by every row under it. Rows show it inline, marked with
 * where it comes from, with ↑ / ↓ to move it and Share with to put it on another place too.
 */

export type Scope = { kind: string; value: string }
export type SharedPage = { id: number; url: string; site: string; scope: Scope; scopeLabel: string; capture: CaptureSummary; up: string | null; down: string | null; also: string[]; covers: number }

const SHARED = C.violet

type ScopeOption = { id: string; name: string; depth?: number; total?: number }
type ScopeOptions = { game: ScopeOption[]; group: ScopeOption[]; element: ScopeOption[]; manufacturer: ScopeOption[] }

/** The place a move goes to, short enough for a button: Up to Weapons → SMG is SMG. */
export function shortPlace(label: string): string {
  return label.replace(/^(Up to|Down to|Back to) /, '').split(' → ').pop() ?? label
}

/** "↑ from Weapons → SMG", and the other places that share the same page. */
export function SharedBadge({ page }: { page: Pick<SharedPage, 'scopeLabel' | 'also'> }) {
  return (
    <Box sx={{ mt: 0.5, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75 }}>
      <Box
        component="span"
        title="This page is shared from higher up. The draft uses it, once."
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, borderRadius: '3px', border: `1px solid ${SHARED}66`, bgcolor: `${SHARED}1a`, color: C.violetSoft, px: 0.75, py: 0.25, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', '& svg': { width: 11, height: 11 } }}
      >
        <CornerLeftUp /> shared from {page.scopeLabel}
      </Box>
      {page.also.length > 0 && (
        <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, color: 'rgba(196,181,253,0.65)' }}>
          also on {page.also.join(', ')}
        </Box>
      )}
    </Box>
  )
}

function Option({ option, selected, onSelect, full }: { option: ScopeOption; selected: boolean; onSelect: () => void; full?: boolean }) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onSelect}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        width: '100%',
        border: 0,
        borderLeft: `2px solid ${selected ? C.primary : 'transparent'}`,
        bgcolor: selected ? 'rgba(0,240,255,0.08)' : 'transparent',
        color: selected ? C.primary : C.foreground,
        pl: 1.25 + (full ? 0 : (option.depth ?? 0) * 2.5),
        pr: 1.25,
        py: 0.75,
        textAlign: 'left',
        fontSize: option.depth ? 14 : 15,
        fontWeight: option.depth ? 400 : 600,
        cursor: 'pointer',
        '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' },
      }}
    >
      <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {option.depth && !full ? option.name.split(' → ').pop() : option.name}
      </Box>
      {option.total !== undefined && <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{option.total} rows</Box>}
    </Box>
  )
}

/** Choose a place: the Library tree, then elements and brands. */
export function SharePicker({ url, title, note, onShare, onClose }: { url: string; title: string; note: ReactNode; onShare: (scope: Scope) => Promise<unknown>; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ['scopes'], queryFn: () => get<ScopeOptions>('/api/scopes') })
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Scope | null>(null)
  const match = (o: ScopeOption) => !q.trim() || o.name.toLowerCase().includes(q.trim().toLowerCase())
  const sections = useMemo(
    () =>
      data
        ? ([
            ['The Library', [...data.game.map((o) => ({ o, kind: 'game' })), ...data.group.map((o) => ({ o, kind: 'group' }))].filter(({ o }) => match(o))],
            ['Element', data.element.filter(match).map((o) => ({ o, kind: 'element' }))],
            ['Manufacturer', data.manufacturer.filter(match).map((o) => ({ o, kind: 'manufacturer' }))],
          ] as const)
        : [],
    [data, q],
  )
  const submit = async () => {
    if (!picked) return
    await onShare(picked)
    onClose()
  }
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth slotProps={{ paper: { sx: { bgcolor: C.popover, border: `1px solid ${C.border}`, borderRadius: '4px' } } }}>
      <Box sx={{ p: 3, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box>
          <Kicker color={C.primary}>Share with</Kicker>
          <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 20, fontWeight: 700, textTransform: 'uppercase' }}>{title}</Box>
          <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: C.mutedFg, wordBreak: 'break-all' }}>{url}</Box>
        </Box>
        <Box sx={{ fontSize: 14, lineHeight: 1.6, color: C.mutedFg }}>{note}</Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, height: 36, px: 1.25, border: '1px solid rgba(35,41,52,0.8)', borderRadius: '3px', '&:focus-within': { borderColor: C.primary } }}>
          <Search size={14} color={C.mutedFg} />
          <InputBase autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter: smg, roland, bandits, fire…" sx={{ flex: 1, fontSize: 14 }} />
        </Box>
        <Box sx={{ maxHeight: '48vh', overflowY: 'auto', border: '1px solid rgba(35,41,52,0.6)', borderRadius: '3px', bgcolor: 'rgba(0,0,0,0.25)' }}>
          {!data && <Box sx={{ p: 2, color: C.mutedFg }}>Loading the Library tree…</Box>}
          {sections.map(([label, list]) =>
            list.length ? (
              <Box key={label} sx={{ '& + &': { borderTop: '1px solid rgba(35,41,52,0.6)' } }}>
                <Box sx={{ px: 1.25, pt: 1, pb: 0.5, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.6)' }}>{label}</Box>
                {list.map(({ o, kind }) => (
                  <Option key={`${kind}:${o.id}`} option={o} full={!!q.trim()} selected={picked?.kind === kind && picked.value === o.id} onSelect={() => setPicked({ kind, value: o.id })} />
                ))}
              </Box>
            ) : null,
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
          <Box sx={{ flex: 1, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{picked ? `→ ${[...(data?.game ?? []), ...(data?.group ?? []), ...(data?.element ?? []), ...(data?.manufacturer ?? [])].find((o) => o.id === picked.value)?.name ?? picked.value}` : 'Pick a place'}</Box>
          <Button variant="text" onClick={onClose}>Cancel</Button>
          <Button variant="contained" startIcon={<Share2 size={14} />} disabled={!picked} onClick={() => void submit()}>Share</Button>
        </Box>
      </Box>
    </Dialog>
  )
}

/** ↑ Up, ↓ Back down, Share with, Remove, for a shared page. */
export function SharedActions({ page }: { page: SharedPage }) {
  const act = useAction()
  const [picking, setPicking] = useState(false)
  const [sure, setSure] = useState(false)
  return (
    <>
      {page.up && (
        <MonoButton hover={SHARED} onClick={() => void act(() => post(`/api/shared/${page.id}/up`))} title={`${page.up}: every row there gets it, and any row there that has it as its own page loses that copy.`}>
          <ArrowUp /> {shortPlace(page.up)}
        </MonoButton>
      )}
      {page.down && (
        <MonoButton onClick={() => void act(() => post(`/api/shared/${page.id}/down`))} title={`${page.down}: undoes the last move. It goes back where it came from, and rows that lost their own copy get it back.`}>
          <ArrowDown /> {page.down === 'Undo share' ? 'Undo' : shortPlace(page.down)}
        </MonoButton>
      )}
      <MonoButton onClick={() => setPicking(true)} title="Share the same page with another place too">
        <Share2 /> Share with
      </MonoButton>
      <MonoButton
        hover={C.danger}
        onClick={() => (sure ? void act(() => post(`/api/shared/${page.id}/remove`)) : (setSure(true), setTimeout(() => setSure(false), 3000)))}
        title={`Stop sharing it with ${page.scopeLabel}. Rows there do not get it back as their own page.`}
        sx={sure ? { color: C.danger, borderColor: `${C.danger}88` } : undefined}
      >
        <Trash2 /> {sure ? 'Sure? Click again' : 'Remove'}
      </MonoButton>
      {picking && (
        <SharePicker
          url={page.url}
          title="Another place for this page"
          note={<>It stays on {page.scopeLabel}. Pick a higher place and it replaces this one; a row under both still gets the page once.</>}
          onShare={(scope) => act(() => post(`/api/shared/${page.id}/also`, { scope }))}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  )
}

/** A shared page as a row of the References list: tinted, with its badge and actions. */
export function SharedPageRow({ page, owner, ownerName, showCovers }: { page: SharedPage; owner: string; ownerName: string; showCovers?: boolean }) {
  return (
    <Box sx={{ position: 'relative', pl: 1.5, '&::before': { content: '""', position: 'absolute', left: 0, top: 10, bottom: 10, width: 2, borderRadius: 1, bgcolor: `${SHARED}88` } }}>
      <SourceRow
        url={page.url}
        owner={owner}
        ownerName={ownerName}
        candidateId={null}
        capture={page.capture}
        badge={
          <>
            <SharedBadge page={page} />
            {showCovers && <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 11, color: C.mutedFg }}>used by {page.covers} row{page.covers === 1 ? '' : 's'}</Box>}
          </>
        }
        extra={<SharedActions page={page} />}
      />
    </Box>
  )
}

/** The pages shared at one place, for a Library group or the Sources tab. */
export function SharedAtDialog({ label, pages, onClose }: { label: string; pages: SharedPage[]; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth slotProps={{ paper: { sx: { bgcolor: C.popover, border: `1px solid ${C.border}`, borderRadius: '4px' } } }}>
      <Box sx={{ p: 3 }}>
        <Kicker color={SHARED} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, '& svg': { width: 12, height: 12 } }}><Layers /> shared pages</Kicker>
        <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 20, fontWeight: 700, textTransform: 'uppercase' }}>{label}</Box>
        <Box sx={{ mt: 0.5, fontSize: 14, color: C.mutedFg }}>Every row under {label} uses these. Each page reaches a draft once.</Box>
        <Box sx={{ mt: 2 }}>
          {pages.length ? pages.map((p) => <SharedPageRow key={p.id} page={p} owner={`shared:${p.id}`} ownerName={`Shared · ${p.scopeLabel}`} showCovers />) : <Box sx={{ color: C.mutedFg }}>Nothing is shared here.</Box>}
        </Box>
        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="text" onClick={onClose}>Close</Button>
        </Box>
      </Box>
    </Dialog>
  )
}
