import { useMemo, useState, type ReactNode } from 'react'
import { Box, Button, Dialog, InputBase } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { BookDown, Check, Library, Plus, Search, Trash2, Unlink, X } from 'lucide-react'
import { KEYS, get, post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Kicker, MonoButton } from './kit.tsx'
import { SourceRow, pageLabel, siteLabel, type CaptureSummary } from './sources.tsx'

/**
 * The page library: one global list of pages. Each page is used by any number of places
 * (Everything, Weapons, Weapons → SMG, an element, a brand) or single items. A row gets every
 * page linked to it or to a place it sits in, each page once, marked with where it comes from.
 */

export type Scope = { kind: string; value: string }
export type PageUse = { id: number; scope: Scope; label: string; covers: number }
export type LibraryPage = { id: number; url: string; site: string; capture: CaptureSummary; addedFrom: string | null; uses: PageUse[]; covers: number }
export type LibraryHit = LibraryPage & { via: PageUse; direct: boolean }

export const LIBRARY = C.violet
const sameScope = (a: Scope, b: Scope) => a.kind === b.kind && a.value === b.value
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const short = (label: string) => label.split(' → ').pop() ?? label

export function useLibrary() {
  return useQuery({ queryKey: KEYS.library, queryFn: () => get<LibraryPage[]>('/api/library') })
}

const tag = { display: 'inline-flex', alignItems: 'center', gap: 0.5, borderRadius: '3px', px: 0.75, py: 0.25, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', '& svg': { width: 11, height: 11 } } as const

/** Where a row's library page comes from, and who else uses it. */
export function LibraryBadge({ hit }: { hit: LibraryHit }) {
  const others = hit.uses.filter((u) => u.id !== hit.via.id).map((u) => u.label)
  return (
    <Box sx={{ mt: 0.5, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75 }}>
      <Box component="span" title={hit.direct ? 'Linked to this row from the page library' : `Every row under ${hit.via.label} uses this page from the library`} sx={{ ...tag, border: `1px solid ${LIBRARY}66`, bgcolor: `${LIBRARY}1a`, color: C.violetSoft }}>
        <Library /> {hit.direct ? 'from the library' : `library · via ${hit.via.label}`}
      </Box>
      {others.length > 0 && (
        <Box component="span" title={others.join('\n')} sx={{ fontFamily: MONO, fontSize: 11, color: 'rgba(196,181,253,0.65)' }}>
          also used by {others.slice(0, 3).join(', ')}{others.length > 3 ? ` and ${others.length - 3} more` : ''}
        </Box>
      )}
    </Box>
  )
}

/** Who uses a library page, each with × to stop that one. */
function UsesList({ page, highlight }: { page: LibraryPage; highlight?: Scope }) {
  const act = useAction()
  if (!page.uses.length) return <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 11, color: C.amber }}>nothing uses it yet</Box>
  return (
    <Box sx={{ mt: 0.5, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5 }}>
      <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(159,171,188,0.6)', mr: 0.25 }}>used by</Box>
      {page.uses.map((u) => (
        <Box key={u.id} component="span" sx={{ ...tag, textTransform: 'none', letterSpacing: 0, fontSize: 12, border: `1px solid ${highlight && sameScope(highlight, u.scope) ? LIBRARY : 'rgba(35,41,52,0.9)'}`, bgcolor: 'rgba(0,0,0,0.25)', color: C.foreground, pr: 0.25 }}>
          {u.label}
          {u.scope.kind !== 'item' && <Box component="span" sx={{ color: C.mutedFg }}>· {plural(u.covers, 'row')}</Box>}
          <Box component="button" type="button" title={`${u.label} stops using it`} onClick={() => void act(() => post(`/api/library/links/${u.id}/unlink`))} sx={{ display: 'inline-flex', border: 0, bgcolor: 'transparent', color: C.mutedFg, cursor: 'pointer', p: 0.25, '&:hover': { color: C.danger } }}>
            <X />
          </Box>
        </Box>
      ))}
    </Box>
  )
}

/* ------------------------------------------------------------------ */
/* Pickers                                                             */
/* ------------------------------------------------------------------ */

type ScopeOption = { id: string; name: string; depth?: number; total?: number }
type ScopeOptions = { game: ScopeOption[]; group: ScopeOption[]; element: ScopeOption[]; manufacturer: ScopeOption[] }

function DialogShell({ kicker, title, sub, children, onClose, width = 'sm' }: { kicker: string; title: ReactNode; sub?: ReactNode; children: ReactNode; onClose: () => void; width?: 'sm' | 'md' }) {
  return (
    <Dialog open onClose={onClose} maxWidth={width} fullWidth slotProps={{ paper: { sx: { bgcolor: C.popover, border: `1px solid ${C.border}`, borderRadius: '4px' } } }}>
      <Box sx={{ p: 3, pb: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box>
          <Kicker color={LIBRARY} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, '& svg': { width: 12, height: 12 } }}><Library /> {kicker}</Kicker>
          <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 20, fontWeight: 700, textTransform: 'uppercase' }}>{title}</Box>
          {sub && <Box sx={{ mt: 0.5, fontSize: 14, lineHeight: 1.6, color: C.mutedFg }}>{sub}</Box>}
        </Box>
        {children}
      </Box>
    </Dialog>
  )
}

function Filter({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, height: 36, px: 1.25, border: '1px solid rgba(35,41,52,0.8)', borderRadius: '3px', '&:focus-within': { borderColor: C.primary } }}>
      <Search size={14} color={C.mutedFg} />
      <InputBase autoFocus value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} sx={{ flex: 1, fontSize: 14 }} />
    </Box>
  )
}

const listBox = { maxHeight: '48vh', overflowY: 'auto', border: '1px solid rgba(35,41,52,0.6)', borderRadius: '3px', bgcolor: 'rgba(0,0,0,0.25)' } as const
const sectionHead = { px: 1.25, pt: 1, pb: 0.5, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.6)' } as const

function pickRow(selected: boolean, disabled = false) {
  return {
    display: 'flex', alignItems: 'center', gap: 1, width: '100%', border: 0,
    borderLeft: `2px solid ${selected ? LIBRARY : 'transparent'}`,
    bgcolor: selected ? `${LIBRARY}1f` : 'transparent',
    color: disabled ? C.mutedFg : C.foreground,
    px: 1.25, py: 0.75, textAlign: 'left', cursor: disabled ? 'default' : 'pointer',
    '&:hover': disabled ? {} : { bgcolor: 'rgba(255,255,255,0.04)' },
  } as const
}

/**
 * Add from library: choose a page from the library for an item or a place. Typing a URL that is
 * not in the library offers to add it and use it in one go.
 */
export function LibraryPicker({ forLabel, taken, onPick, onClose }: { forLabel: string; taken: (p: LibraryPage) => boolean; onPick: (pageId: number) => Promise<unknown>; onClose: () => void }) {
  const { data: pages } = useLibrary()
  const act = useAction()
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const needle = q.trim().toLowerCase()
  const shown = (pages ?? []).filter((p) => !needle || `${p.url} ${p.capture?.title ?? ''} ${p.uses.map((u) => u.label).join(' ')}`.toLowerCase().includes(needle))
  const isUrl = /^https?:\/\/\S+$/i.test(q.trim())
  const addNew = isUrl && !(pages ?? []).some((p) => p.url === q.trim())
  const submit = async () => {
    if (picked === null) return
    await onPick(picked)
    onClose()
  }
  const addAndUse = async () => {
    const out = await act(() => post<{ pageId: number }>('/api/library', { url: q.trim() }))
    if (out) {
      await onPick(out.pageId)
      onClose()
    }
  }
  return (
    <DialogShell kicker="add from library" title={`Use a page for ${forLabel}`} sub="Pick a page from the library. It stays in one place in the library; this just links to it, and the draft reads it once." onClose={onClose}>
      <Filter value={q} onChange={(v) => { setQ(v); setPicked(null) }} placeholder="Filter, or paste a new URL to add it" />
      <Box sx={listBox}>
        {!pages && <Box sx={{ p: 2, color: C.mutedFg }}>Loading the library…</Box>}
        {addNew && (
          <Box component="button" type="button" onClick={() => void addAndUse()} sx={{ ...pickRow(false), color: C.violetSoft, borderBottom: '1px solid rgba(35,41,52,0.6)' }}>
            <Plus size={14} />
            <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Add <b>{pageLabel(q.trim())}</b> to the library and use it for {forLabel}</Box>
          </Box>
        )}
        {pages && !shown.length && !addNew && <Box sx={{ p: 2, color: C.mutedFg, fontSize: 14 }}>{pages.length ? 'No page matches. Paste a URL to add a new one.' : 'The library is empty. Paste a URL to add the first page, or use To library on a page of an item.'}</Box>}
        {shown.map((p) => {
          const used = taken(p)
          return (
            <Box key={p.id} component="button" type="button" disabled={used} onClick={() => setPicked(p.id)} onDoubleClick={() => { if (!used) void onPick(p.id).then(onClose) }} sx={pickRow(picked === p.id, used)}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, fontWeight: 500 }}>{siteLabel(p.url)} · {pageLabel(p.url)}</Box>
                <Box sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 11, color: C.mutedFg }}>
                  {p.uses.length ? `used by ${p.uses.map((u) => u.label).join(', ')}` : 'not used yet'}
                </Box>
              </Box>
              {used ? <Box component="span" sx={{ ...tag, color: C.signal }}><Check /> already here</Box> : <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg, flexShrink: 0 }}>{p.capture ? 'fetched' : 'not fetched'}</Box>}
            </Box>
          )
        })}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
        <Box sx={{ flex: 1, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{picked !== null ? `→ ${pageLabel(pages?.find((p) => p.id === picked)?.url ?? '')}` : 'Pick a page'}</Box>
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button variant="contained" startIcon={<Library size={14} />} disabled={picked === null} onClick={() => void submit()}>Use it</Button>
      </Box>
    </DialogShell>
  )
}

/** Use for…: choose a place for a library page. The Library tree, then elements and brands. */
export function PlacePicker({ url, onPick, onClose }: { url: string; onPick: (scope: Scope) => Promise<unknown>; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ['scopes'], queryFn: () => get<ScopeOptions>('/api/scopes') })
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Scope | null>(null)
  const needle = q.trim().toLowerCase()
  const match = (o: ScopeOption) => !needle || o.name.toLowerCase().includes(needle)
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
  const all = [...(data?.game ?? []), ...(data?.group ?? []), ...(data?.element ?? []), ...(data?.manufacturer ?? [])]
  const submit = async () => {
    if (!picked) return
    await onPick(picked)
    onClose()
  }
  return (
    <DialogShell kicker="use for" title="Who should use this page?" sub={<>Every row under the place you pick gets it. <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, wordBreak: 'break-all' }}>{url}</Box></>} onClose={onClose}>
      <Filter value={q} onChange={setQ} placeholder="Filter: smg, roland, bandits, fire…" />
      <Box sx={listBox}>
        {!data && <Box sx={{ p: 2, color: C.mutedFg }}>Loading the Library tree…</Box>}
        {sections.map(([label, list]) =>
          list.length ? (
            <Box key={label} sx={{ '& + &': { borderTop: '1px solid rgba(35,41,52,0.6)' } }}>
              <Box sx={sectionHead}>{label}</Box>
              {list.map(({ o, kind }) => {
                const selected = picked?.kind === kind && picked.value === o.id
                return (
                  <Box key={`${kind}:${o.id}`} component="button" type="button" onClick={() => setPicked({ kind, value: o.id })} sx={{ ...pickRow(selected), pl: 1.25 + (needle ? 0 : (o.depth ?? 0) * 2.5), fontSize: o.depth ? 14 : 15, fontWeight: o.depth ? 400 : 600 }}>
                    <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.depth && !needle ? short(o.name) : o.name}</Box>
                    {o.total !== undefined && <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{o.total} rows</Box>}
                  </Box>
                )
              })}
            </Box>
          ) : null,
        )}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
        <Box sx={{ flex: 1, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{picked ? `→ ${all.find((o) => o.id === picked.value)?.name ?? picked.value}` : 'Pick a place'}</Box>
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button variant="contained" startIcon={<Library size={14} />} disabled={!picked} onClick={() => void submit()}>Use it</Button>
      </Box>
    </DialogShell>
  )
}

/* ------------------------------------------------------------------ */
/* Rows                                                                */
/* ------------------------------------------------------------------ */

const tinted = { position: 'relative', pl: 1.5, '&::before': { content: '""', position: 'absolute', left: 0, top: 10, bottom: 10, width: 2, borderRadius: 1, bgcolor: `${LIBRARY}88` } } as const

/** A two-click button for a step that changes many rows. */
function SureButton({ icon, label, title, onConfirm }: { icon: ReactNode; label: string; title: string; onConfirm: () => void }) {
  const [sure, setSure] = useState(false)
  return (
    <MonoButton hover={C.danger} title={title} onClick={() => (sure ? onConfirm() : (setSure(true), setTimeout(() => setSure(false), 3000)))} sx={sure ? { color: C.danger, borderColor: `${C.danger}88` } : undefined}>
      {icon} {sure ? 'Sure? Click again' : label}
    </MonoButton>
  )
}

/** A library page in an item's References: tinted, marked with where it comes from. */
export function LibraryHitRow({ hit, owner, ownerName, slug }: { hit: LibraryHit; owner: string; ownerName: string; slug?: string | null }) {
  const act = useAction()
  const unlink = () => void act(() => post(`/api/library/links/${hit.via.id}/unlink`))
  return (
    <Box sx={tinted}>
      <SourceRow
        url={hit.url}
        owner={owner}
        ownerName={ownerName}
        candidateId={null}
        capture={hit.capture}
        badge={<LibraryBadge hit={hit} />}
        slug={slug}
        extra={
          <>
          <SureButton
            icon={<BookDown />}
            label="Out of library"
            title={`Take this page out of the library. ${ownerName} keeps it as its own page${hit.covers > 1 ? `; the ${hit.covers - 1} other row${hit.covers === 2 ? '' : 's'} that use it lose it, except rows linked to it directly, which keep it as their own page too` : ''}.`}
            onConfirm={() => void act(() => post(`/api/library/${hit.id}/take-out`, { candidateId: owner }))}
          />
          {hit.direct ? (
            <MonoButton hover={C.danger} onClick={unlink} title={`${ownerName} stops using this page. It stays in the library; Add from library brings it back.`}><Unlink /> Unlink</MonoButton>
          ) : (
            <SureButton icon={<Unlink />} label={`Unlink ${short(hit.via.label)}`} title={`Every row under ${hit.via.label} stops using this page, not just ${ownerName}. It stays in the library.`} onConfirm={unlink} />
          )}
          </>
        }
      />
    </Box>
  )
}

/** A page as the library shows it: who uses it, Use for…, and Take out. */
export function LibraryPageRow({ page, highlight }: { page: LibraryPage; highlight?: Scope }) {
  const act = useAction()
  const [picking, setPicking] = useState(false)
  return (
    <Box sx={tinted}>
      <SourceRow
        url={page.url}
        owner={`library:${page.id}`}
        ownerName={`Library · ${pageLabel(page.url)}`}
        candidateId={null}
        capture={page.capture}
        badge={
          <>
            <UsesList page={page} highlight={highlight} />
            <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 11, color: C.mutedFg }}>
              reaches {plural(page.covers, 'row')}{page.addedFrom ? ` · moved here from ${page.addedFrom}` : ''}
            </Box>
          </>
        }
        extra={
          <>
            <MonoButton hover={LIBRARY} onClick={() => setPicking(true)} title="Use this page for a type, a subtype, everything, an element or a brand"><Plus /> Use for…</MonoButton>
            <SureButton icon={<Trash2 />} label="Take out" title="Take it out of the library. Items linked to it get it back as their own page; types and other places stop using it." onConfirm={() => void act(() => post(`/api/library/${page.id}/take-out`))} />
          </>
        }
      />
      {picking && <PlacePicker url={page.url} onPick={(scope) => act(() => post(`/api/library/${page.id}/link`, { scope }))} onClose={() => setPicking(false)} />}
    </Box>
  )
}

/* ------------------------------------------------------------------ */
/* A place in the Library tree                                         */
/* ------------------------------------------------------------------ */

/** The library pages one place uses, with Add from library. */
function PlaceDialog({ scope, label, onClose }: { scope: Scope; label: string; onClose: () => void }) {
  const { data: pages = [] } = useLibrary()
  const act = useAction()
  const [adding, setAdding] = useState(false)
  const here = pages.filter((p) => p.uses.some((u) => sameScope(u.scope, scope)))
  return (
    <DialogShell width="md" kicker="library pages" title={label} sub={`Every row under ${label} uses these, and the draft reads each page once.`} onClose={onClose}>
      <Box>
        {here.length ? here.map((p) => <LibraryPageRow key={p.id} page={p} highlight={scope} />) : <Box sx={{ py: 1, color: C.mutedFg, fontSize: 14 }}>{label} uses no library pages yet.</Box>}
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
        <MonoButton hover={LIBRARY} onClick={() => setAdding(true)}><Library /> Add from library</MonoButton>
        <Button variant="text" onClick={onClose}>Close</Button>
      </Box>
      {adding && <LibraryPicker forLabel={label} taken={(p) => p.uses.some((u) => sameScope(u.scope, scope))} onPick={(pageId) => act(() => post(`/api/library/${pageId}/link`, { scope }))} onClose={() => setAdding(false)} />}
    </DialogShell>
  )
}

/**
 * The library button on a Library group row or the toolbar: the number of pages the place uses,
 * or a faint + when it uses none. Opens the place's pages and Add from library.
 */
export function PlaceLibraryButton({ scope, label, pages }: { scope: Scope; label: string; pages: LibraryPage[] }) {
  const [open, setOpen] = useState(false)
  const n = pages.filter((p) => p.uses.some((u) => sameScope(u.scope, scope))).length
  return (
    <>
      <Box
        component="button"
        type="button"
        onClick={() => setOpen(true)}
        title={n ? `${plural(n, 'library page')} used by every row under ${label}` : `Add a page from the library for every row under ${label}`}
        sx={{
          ...tag,
          flexShrink: 0,
          cursor: 'pointer',
          border: `1px solid ${n ? `${LIBRARY}55` : 'rgba(159,171,188,0.3)'}`,
          bgcolor: n ? `${LIBRARY}14` : 'transparent',
          color: n ? C.violetSoft : C.mutedFg,
          '&:hover': { borderColor: LIBRARY, color: C.violetSoft },
        }}
      >
        <Library /> {n ? n : <Plus />}
      </Box>
      {open && <PlaceDialog scope={scope} label={label} onClose={() => setOpen(false)} />}
    </>
  )
}

