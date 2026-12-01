import { useEffect, useState, type ReactNode } from 'react'
import { usePersisted } from '../persist.ts'
import { Box, Button, Checkbox, Dialog, InputBase, MenuItem, Select } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Ban, Check, Download, Image as ImageIcon, ListPlus, PenLine, Play, Plus, RotateCcw, Search, Share2, Undo2, X, Telescope } from 'lucide-react'
import { Link } from 'react-router'
import { KEYS, get, post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, ELEMENT, MONO, RARITY } from '../theme.ts'
import { Chip, DataChip, Empty, Kicker, MonoButton, Panel, TextAction } from '../ui/kit.tsx'
import { CardView, SourceRow, siteLabel, type CaptureSummary } from '../ui/sources.tsx'
import { SourceImageStrip, type SourceImage } from '../ui/source-images.tsx'
import { WebSearch } from '../ui/web-search.tsx'
import type { CandidateDetail } from '../../shared/types.ts'
import type { Draft, DraftRecord, ItemDraft } from '../../shared/draft.ts'

type SourcesData = {
  own: { url: string; site: string; state: string; addedBy: string; note: string | null; capture: CaptureSummary }[]
  rejected: { url: string; site: string; state: string; addedBy: string; note: string | null; capture: CaptureSummary }[]
  shared: { id: number; url: string; site: string; scope: { kind: string; value: string }; scopeLabel: string; capture: CaptureSummary }[]
  images: SourceImage[]
  scopes: { kind: string; value: string }[]
}

const enc = encodeURIComponent

export function useDraft(id: string) {
  return useQuery({ queryKey: [...KEYS.draft, id], queryFn: () => get<DraftRecord | null>(`/api/candidates/${enc(id)}/draft`) })
}

function useSources(id: string) {
  return useQuery({ queryKey: [...KEYS.sources, id], queryFn: () => get<SourcesData>(`/api/candidates/${enc(id)}/sources`) })
}

const RESEARCHABLE = new Set(['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact', 'enemy', 'location', 'mission', 'character', 'skill', 'manufacturer', 'base'])

/* ------------------------------------------------------------------ */
/* Header actions                                                      */
/* ------------------------------------------------------------------ */

function Actions({ item }: { item: CandidateDetail }) {
  const act = useAction()
  const { data: draft } = useDraft(item.id)
  if (!RESEARCHABLE.has(item.group)) return null
  const approved = draft?.status === 'approved'
  return (
    <>
      <Button variant="outlined" startIcon={<Search />} onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/find`))}>Find pages</Button>
      <Button variant="outlined" startIcon={<PenLine />} disabled={approved} onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/draft/write`))}>Write draft</Button>
      {approved ? (
        <Button variant="text" startIcon={<Undo2 />} onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/draft/unapprove`))}>Unapprove</Button>
      ) : (
        <Button variant="contained" startIcon={<Check />} disabled={!draft} onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/draft/approve`))}>Approve</Button>
      )}
      {approved && <Button variant="outlined" startIcon={<ListPlus />} onClick={() => void act(() => post('/api/queue/add', { candidateId: item.id }))}>Add to queue</Button>}
      <Button variant="outlined" startIcon={<Play />} sx={{ bgcolor: C.secondary }} onClick={() => void act(() => post('/api/runs/start', { job: 'full', scope: { kind: 'item', id: item.id } }))}>Run {item.name}</Button>
      <Button variant="text" startIcon={<Telescope />} onClick={() => void act(() => post('/api/runs/start', { job: 'full', scope: { kind: 'from', group: null, from: item.id } }))}>Start from here</Button>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Draft                                                               */
/* ------------------------------------------------------------------ */

function TextField({ label, value, onChange, rows = 3, published, mono, disabled }: { label: string; value: string | null; onChange: (v: string | null) => void; rows?: number; published?: unknown; mono?: boolean; disabled?: boolean }) {
  const differs = published !== undefined && (published ?? null) !== (value ?? null)
  return (
    <Box component="label" sx={{ display: 'block' }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
        <Kicker>{label}</Kicker>
        {published !== undefined && published !== null && <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, color: differs ? C.amber : 'rgba(159,171,188,0.6)' }}>{differs ? 'differs from published' : 'same as published'}</Box>}
      </Box>
      <InputBase
        multiline
        minRows={rows}
        disabled={disabled}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
        sx={{ mt: 0.75, width: '100%', px: 1.5, py: 1, alignItems: 'flex-start', fontSize: 15, lineHeight: 1.6, fontFamily: mono ? MONO : undefined, border: '1px solid rgba(35,41,52,0.6)', bgcolor: 'rgba(0,0,0,0.25)', '&.Mui-focused': { borderColor: C.primary } }}
      />
      {differs && typeof published === 'string' && (
        <Box sx={{ mt: 0.75, borderLeft: `2px solid ${C.amber}55`, pl: 1.25, fontSize: 13.5, lineHeight: 1.6, color: C.mutedFg }}>
          <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', mr: 1 }}>published</Box>
          {published}
        </Box>
      )}
    </Box>
  )
}

function JsonSection({ label, value, onChange, hint }: { label: string; value: unknown; onChange: (v: unknown) => void; hint?: string }) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 1))
  const [bad, setBad] = useState<string | null>(null)
  useEffect(() => setText(JSON.stringify(value, null, 1)), [JSON.stringify(value)])
  const empty = Array.isArray(value) ? value.length === 0 : value === null
  // The operator's show/hide for this section is kept across items; until then it opens when it has data.
  const [override, setOverride] = usePersisted<boolean | null>(`draft.section.${label}`, null)
  const open = override ?? !empty
  const setOpen = (f: (v: boolean) => boolean) => setOverride(f(open))
  return (
    <Box>
      <Box component="button" onClick={() => setOpen((v) => !v)} sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, bgcolor: 'transparent', p: 0, cursor: 'pointer' }}>
        <Kicker>{label}</Kicker>
        <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, color: 'rgba(159,171,188,0.6)' }}>{Array.isArray(value) ? `${value.length} rows` : value === null ? 'none' : ''}</Box>
        <Box sx={{ flex: 1 }} />
        <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, color: C.mutedFg }}>{open ? 'hide' : 'show'}</Box>
      </Box>
      {open && (
        <>
          <InputBase
            multiline
            minRows={3}
            maxRows={18}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              try {
                onChange(JSON.parse(e.target.value))
                setBad(null)
              } catch (err) {
                setBad((err as Error).message)
              }
            }}
            sx={{ mt: 0.75, width: '100%', px: 1.5, py: 1, alignItems: 'flex-start', fontFamily: MONO, fontSize: 12.5, lineHeight: 1.6, border: `1px solid ${bad ? C.danger : 'rgba(35,41,52,0.6)'}`, bgcolor: 'rgba(0,0,0,0.3)' }}
          />
          {hint && <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 11.5, color: 'rgba(159,171,188,0.6)' }}>{hint}</Box>}
          {bad && <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: C.danger }}>{bad}</Box>}
        </>
      )}
    </Box>
  )
}

function IdChips({ ids, palette }: { ids: string[]; palette?: Record<string, string> }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
      {ids.map((id) => (palette?.[id] ? <DataChip key={id} color={palette[id]!}>{id}</DataChip> : <Chip key={id}>{id}</Chip>))}
      {!ids.length && <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.6)' }}>none</Box>}
    </Box>
  )
}

function ItemFields({ draft, set, published }: { draft: ItemDraft; set: (patch: Partial<ItemDraft>) => void; published: Record<string, unknown> | null }) {
  return (
    <>
      <TextField label="summary" rows={2} value={draft.summary} onChange={(v) => set({ summary: v ?? '' })} published={published ? published.summary : undefined} />
      <TextField label="description" rows={8} value={draft.description} onChange={(v) => set({ description: v })} published={published ? published.description : undefined} />
      <TextField label="notes" rows={2} value={draft.notes} onChange={(v) => set({ notes: v })} published={published ? published.notes : undefined} />
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: '1fr 1fr' }}>
        <Box><Kicker>id · slug</Kicker><Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 13 }}>{draft.id} · {draft.slug}</Box></Box>
        <Box><Kicker>bucket</Kicker><Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 13 }}>{draft.item_type_id}{draft.subtype_id ? ` / ${draft.subtype_id}` : ''}{draft.character_id ? ` · ${draft.character_id}` : ''}</Box></Box>
        <Box><Kicker>dlc</Kicker><Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 13 }}>{draft.dlc_id ?? 'base game'}</Box></Box>
        <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Checkbox size="small" checked={draft.plain} onChange={(e) => set({ plain: e.target.checked })} /><Kicker>plain (a spawn can have no element)</Kicker></Box>
      </Box>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: '1fr 1fr' }}>
        <Box><Kicker>manufacturers</Kicker><Box sx={{ mt: 0.75 }}><IdChips ids={draft.manufacturers} /></Box></Box>
        <Box><Kicker>rarities</Kicker><Box sx={{ mt: 0.75 }}><IdChips ids={draft.rarities} palette={RARITY} /></Box></Box>
        <Box sx={{ gridColumn: '1 / -1' }}><Kicker>elements</Kicker><Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{draft.elements.map((e) => <DataChip key={e.element_id} color={ELEMENT[e.element_id] ?? C.mutedFg}>{e.element_id}{e.multiplier_min ? ` x${e.multiplier_min}${e.multiplier_max !== e.multiplier_min ? `–x${e.multiplier_max}` : ''}` : ''}</DataChip>)}{!draft.elements.length && <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.6)' }}>none</Box>}</Box></Box>
      </Box>
      <JsonSection label="bucket, brands, tiers and elements" value={{ item_type_id: draft.item_type_id, subtype_id: draft.subtype_id, character_id: draft.character_id, dlc_id: draft.dlc_id, projectile_min: draft.projectile_min, projectile_max: draft.projectile_max, manufacturers: draft.manufacturers, rarities: draft.rarities, elements: draft.elements, action_skill_id: draft.action_skill_id }} onChange={(v) => set(v as Partial<ItemDraft>)} hint="Ids from the published catalogue. A class mod or an artifact needs a character and no subtype." />
      <JsonSection label="card roll (item_rolls)" value={draft.roll} onChange={(v) => set({ roll: v as ItemDraft['roll'] })} />
      <JsonSection label="stat ranges" value={draft.stat_ranges} onChange={(v) => set({ stat_ranges: v as ItemDraft['stat_ranges'] })} />
      <JsonSection label="skill points" value={draft.skills} onChange={(v) => set({ skills: v as ItemDraft['skills'] })} />
      <JsonSection label="card lines (item_abilities)" value={draft.abilities} onChange={(v) => set({ abilities: v as string[] })} />
      <JsonSection label="flavours" value={draft.flavours} onChange={(v) => set({ flavours: v as ItemDraft['flavours'] })} />
      <JsonSection label="prefixes" value={draft.prefixes} onChange={(v) => set({ prefixes: v as ItemDraft['prefixes'] })} />
      <JsonSection label="aliases" value={draft.aliases} onChange={(v) => set({ aliases: v as string[] })} />
      <JsonSection label="tags and keywords" value={{ tags: draft.tags, keywords: draft.keywords }} onChange={(v) => set(v as Partial<ItemDraft>)} />
      <JsonSection label="part slots" value={draft.part_slots} onChange={(v) => set({ part_slots: v as ItemDraft['part_slots'] })} />
      <JsonSection label="parts" value={draft.parts} onChange={(v) => set({ parts: v as ItemDraft['parts'] })} />
      <JsonSection label="references" value={draft.references} onChange={(v) => set({ references: v as string[] })} hint="Each captured page that belongs to this item. A shared URL is not a reference." />
    </>
  )
}

function SourcedBy({ draft, set }: { draft: ItemDraft; set: (patch: Partial<ItemDraft>) => void }) {
  const groups: [string, { name: string; candidate_id: string | null }[]][] = [
    ['enemies', draft.drops.enemies],
    ['locations', draft.drops.locations],
    ['missions', draft.drops.missions],
  ]
  return (
    <Box>
      <Kicker>sourced by</Kicker>
      <Box sx={{ mt: 0.75, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {groups.map(([label, refs]) =>
          refs.length ? (
            <Box key={label} sx={{ fontSize: 14 }}>
              <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg, mr: 1 }}>{label}</Box>
              {refs.map((r, i) => (
                <Box key={r.name} component="span">{i ? ', ' : ''}{r.candidate_id ? <Box component={Link} to={`/items/${enc(r.candidate_id)}`} sx={{ color: C.primary }}>{r.name}</Box> : r.name}</Box>
              ))}
            </Box>
          ) : null,
        )}
        {draft.drops.pools.length > 0 && <Box sx={{ fontSize: 14 }}><Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg, mr: 1 }}>world pools</Box>{draft.drops.pools.join(', ')}</Box>}
        {!draft.drops.enemies.length && !draft.drops.locations.length && !draft.drops.missions.length && !draft.drops.pools.length && <Box sx={{ fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.6)' }}>no source in the evidence</Box>}
      </Box>
      <JsonSection label="drops (edit)" value={draft.drops} onChange={(v) => set({ drops: v as ItemDraft['drops'] })} hint="By name; the id is the published row or the approved draft with that name. There is no drop chance." />
      <JsonSection label="drop sources to remove" value={draft.drops_removed ?? []} onChange={(v) => set({ drops_removed: v as ItemDraft['drops_removed'] })} hint={'An explicit removal of a published drop, such as [{"enemy_id": "bone-head"}] or [{"pool_id": "smg"}]. Other sources stay.'} />
    </Box>
  )
}

function GenericFields({ draft, set, published }: { draft: Exclude<Draft, ItemDraft>; set: (patch: Record<string, unknown>) => void; published: Record<string, unknown> | null }) {
  const rest = Object.fromEntries(Object.entries(draft).filter(([k]) => !['kind', 'summary', 'description', 'notes', 'card_line', 'conflicts'].includes(k)))
  return (
    <>
      <TextField label="summary" rows={2} value={draft.summary ?? null} onChange={(v) => set({ summary: v })} published={published ? published.summary : undefined} disabled={draft.kind === 'base'} />
      {draft.kind === 'base' && <Box sx={{ mt: -1, fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.6)' }}>The published summary stays. Only the description that is still null is written.</Box>}
      <TextField label="description" rows={8} value={draft.description} onChange={(v) => set({ description: v })} published={published ? published.description : undefined} />
      {draft.kind === 'base' && <TextField label="card_line" rows={1} value={draft.card_line} onChange={(v) => set({ card_line: v })} published={published ? published.card_line : undefined} />}
      <JsonSection label="facts" value={rest} onChange={(v) => set(v as Record<string, unknown>)} />
    </>
  )
}

function DraftPanel({ item }: { item: CandidateDetail }) {
  const { data: record } = useDraft(item.id)
  const act = useAction()
  const [local, setLocal] = useState<Draft | null>(null)
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    if (!dirty) setLocal(record?.data ?? null)
  }, [record, dirty])
  const set = (patch: Record<string, unknown>) => {
    setLocal((d) => (d ? ({ ...d, ...patch } as Draft) : d))
    setDirty(true)
  }
  const save = async () => {
    if (!local) return
    await act(() => post(`/api/candidates/${enc(item.id)}/draft`, { data: local }))
    setDirty(false)
  }
  const status = record?.status
  return (
    <Panel
      title="Draft"
      kicker="written by the selected agent"
      accent="#3EC8FF"
      actions={record ? <Chip tone={status === 'approved' ? 'ion' : status === 'exported' ? 'signal' : 'muted'}>{status === 'approved' ? `approved · rev ${record.revision}` : status === 'exported' ? `exported · rev ${record.exportedRevision}` : 'editable'}</Chip> : <Chip>no draft</Chip>}
      bodySx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
    >
      {local && record ? (
        <>
          <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg, lineHeight: 1.6 }}>
            {record.model ? `facts by ${record.agent} · ${record.model}` : 'written by hand'}
            {record.proseModel ? ` · prose by ${record.proseModel}` : ''}
            {record.writtenAt ? ` · ${new Date(record.writtenAt).toLocaleString('en-GB')}` : ''}
            {record.published ? ' · a published row exists' : ' · new row'}
          </Box>
          {local.kind === 'item' ? (
            <>
              <ItemFields draft={local} set={set} published={record.published} />
              <SourcedBy draft={local} set={set} />
            </>
          ) : (
            <GenericFields draft={local} set={set} published={record.published} />
          )}
          {local.conflicts?.length > 0 && (
            <Box sx={{ borderRadius: '3.6px', border: '1px solid rgba(251,191,36,0.35)', bgcolor: 'rgba(251,191,36,0.06)', p: 1.5 }}>
              <Kicker color={C.amber}>conflicts, uncertain matches and unknowns</Kicker>
              <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5, fontSize: 14, lineHeight: 1.6, color: C.foreground }}>
                {local.conflicts.map((c, i) => <li key={i}>{c}</li>)}
              </Box>
            </Box>
          )}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, borderTop: '1px solid rgba(35,41,52,0.4)', pt: 1.5 }}>
            <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.6)' }}>{dirty ? 'unsaved edits' : status === 'approved' ? 'unapprove drops edits saved since approval' : 'edit, then approve'}</Box>
            <Box sx={{ display: 'flex', gap: 1 }}>
              {dirty && <Button variant="text" onClick={() => { setDirty(false); setLocal(record.data) }}>Discard</Button>}
              <Button variant="contained" disabled={!dirty} onClick={() => void save()}>Save draft</Button>
            </Box>
          </Box>
        </>
      ) : (
        <>
          <Empty title="No draft yet." hint="Write draft reads the captures" />
          <Button variant="text" onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/draft`, { data: blankDraft(item) }))}>Start a draft by hand</Button>
        </>
      )}
    </Panel>
  )
}

function blankDraft(item: CandidateDetail): Draft {
  const slug = item.slug
  if (['weapon', 'shield', 'grenade-mod', 'class-mod', 'artifact'].includes(item.group)) {
    return { kind: 'item', id: slug, slug, name: item.name, item_type_id: item.itemType ?? item.group, subtype_id: item.subtype, character_id: item.characterId, dlc_id: null, plain: false, projectile_min: null, projectile_max: null, summary: '', description: null, notes: null, manufacturers: [], rarities: [], elements: [], action_skill_id: null, roll: null, stat_ranges: [], skills: [], abilities: [], flavours: [], prefixes: [], aliases: item.extractName !== item.name ? [item.extractName] : [], tags: [], keywords: [], part_slots: [], parts: [], drops: { enemies: [], locations: [], missions: [], pools: [] }, references: [], conflicts: [] }
  }
  if (item.group === 'enemy') return { kind: 'enemy', id: slug, slug, name: item.name, dlc_id: null, enemy_kind: item.named ? 'named' : 'mob', family_id: null, rank_id: null, summary: '', description: null, locations: [], missions: [], conflicts: [] }
  if (item.group === 'location') return { kind: 'location', id: slug, slug, name: item.name, dlc_id: null, summary: '', description: null, conflicts: [] }
  return { kind: 'mission', id: slug, slug, name: item.name, dlc_id: null, story: false, summary: '', description: null, enemies: [], conflicts: [] }
}

/* ------------------------------------------------------------------ */
/* References                                                          */
/* ------------------------------------------------------------------ */

function SharePicker({ url, item, onClose }: { url: string; item: CandidateDetail; onClose: () => void }) {
  const { data: options } = useQuery({ queryKey: ['scopes'], queryFn: () => get<Record<string, { id: string; name: string }[]>>('/api/scopes') })
  const act = useAction()
  const [kind, setKind] = useState('element')
  const [value, setValue] = useState('')
  const kinds: [string, string][] = [['game', 'Game'], ['item_type', 'Item type'], ['subtype', 'Subtype'], ['character', 'Character'], ['element', 'Element'], ['manufacturer', 'Manufacturer']]
  const choices = options?.[kind] ?? []
  const share = async () => {
    await act(() => post(`/api/candidates/${enc(item.id)}/sources/share`, { url, scope: { kind, value } }))
    onClose()
  }
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Box>
          <Kicker color={C.primary}>Share with</Kicker>
          <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 20, fontWeight: 700, textTransform: 'uppercase' }}>One scope for this page</Box>
          <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: C.mutedFg, wordBreak: 'break-all' }}>{url}</Box>
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 14.5, lineHeight: 1.6, color: C.mutedFg }}>The page moves off {item.name} onto the scope you choose. Its capture stays. Every item that matches the scope gets this capture as shared evidence; it is captured once.</Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Select size="small" value={kind} onChange={(e) => { setKind(String(e.target.value)); setValue('') }} sx={{ minWidth: 160 }}>
            {kinds.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
          </Select>
          <Select size="small" value={value} displayEmpty onChange={(e) => setValue(String(e.target.value))} sx={{ flex: 1 }}>
            <MenuItem value="" disabled>Choose</MenuItem>
            {choices.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
          </Select>
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
          <Button variant="text" onClick={onClose}>Cancel</Button>
          <Button variant="contained" disabled={!value} onClick={() => void share()}>Share</Button>
        </Box>
      </Box>
    </Dialog>
  )
}

function SourcesPanel({ item }: { item: CandidateDetail }) {
  const { data } = useSources(item.id)
  const act = useAction()
  const [adding, setAdding] = useState('')
  const [sharing, setSharing] = useState<string | null>(null)
  const [showRejected, setShowRejected] = usePersisted('item.showRejected', false)
  const own = data?.own ?? []
  const images = data?.images ?? []
  const fetched = own.filter((s) => s.capture).length
  return (
    <Panel title="References" kicker="pages behind the draft" accent="#FFD400" actions={<><Chip>{own.length} pages</Chip><MonoButton hover={C.signal} disabled={!own.length} onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/fetch-all`))}><Download /> Fetch all</MonoButton><MonoButton disabled={!fetched} title="Choose source images again from the pages already fetched, without fetching. Pictures already judged or deleted are not asked about again." onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/images/pick`))}><ImageIcon /></MonoButton></>} bodySx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {own.length ? (
        <Box>
          {own.map((s) => (
            <SourceRow
              key={s.url}
              url={s.url}
              owner={item.id}
              ownerName={item.name}
              candidateId={item.id}
              capture={s.capture}
              extra={
                <>
                  <MonoButton onClick={() => setSharing(s.url)} title="Move this page onto a scope"><Share2 /> Share with</MonoButton>
                  <MonoButton hover={C.danger} onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/sources/reject`, { url: s.url }))} title="The wrong page. A later run will not add it again."><Ban /> Reject</MonoButton>
                </>
              }
              below={
                s.note || s.capture?.card || images.some((i) => i.pageUrl === s.url) ? (
                  <>
                    {s.note && <Box sx={{ mt: 0.5, fontSize: 13, color: 'rgba(159,171,188,0.7)' }}>{s.addedBy === 'agent' ? 'Agent: ' : ''}{s.note}</Box>}
                    {s.capture?.card && <CardView card={s.capture.card} />}
                    <SourceImageStrip images={images.filter((i) => i.pageUrl === s.url)} />
                  </>
                ) : undefined
              }
            />
          ))}
        </Box>
      ) : (
        <>
          <Empty title="No pages found yet." hint="Find pages stores the URLs" />
          <WebSearch row={item} hint="Search by hand, then paste a page that is about it below to add it." />
        </>
      )}
      <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); if (adding.trim()) void act(() => post(`/api/candidates/${enc(item.id)}/sources`, { url: adding.trim() })).then(() => setAdding('')) }} sx={{ display: 'flex', gap: 1 }}>
        <InputBase value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add a page by URL" sx={{ flex: 1, height: 32, px: 1, fontSize: 14, border: '1px solid rgba(35,41,52,0.7)' }} />
        <MonoButton type="submit"><Plus /> Add</MonoButton>
      </Box>
      {(data?.rejected.length ?? 0) > 0 && (
        <Box>
          <TextAction onClick={() => setShowRejected((v) => !v)}>{showRejected ? 'hide' : 'show'} {data!.rejected.length} rejected</TextAction>
          {showRejected && data!.rejected.map((s) => (
            <Box key={s.url} sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 12, color: C.mutedFg, textDecoration: 'line-through' }}>{s.url}</Box>
              <MonoButton hover={C.signal} onClick={() => void act(() => post(`/api/candidates/${enc(item.id)}/sources/restore`, { url: s.url }))}><RotateCcw /> Restore</MonoButton>
            </Box>
          ))}
        </Box>
      )}
      <Box sx={{ borderTop: '1px solid rgba(35,41,52,0.4)', pt: 1.5 }}>
        <Kicker>Shared captures that apply</Kicker>
        {(data?.shared.length ?? 0) === 0 && <Box sx={{ mt: 0.75, fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.6)' }}>none for this item's scopes</Box>}
        {data?.shared.map((s) => (
          <Box key={s.id} sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Box sx={{ fontSize: 14 }}>{siteLabel(s.url)} · {decodeURIComponent(s.url.split('/').pop() ?? '')}</Box>
              <Box component={Link} to="/sources" sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.7)', '&:hover': { color: C.primary } }}>scope · {s.scopeLabel}</Box>
            </Box>
            <Chip tone={s.capture ? 'signal' : 'muted'}>{s.capture ? (s.capture.method === 'extension' ? 'extension' : 'fetched') : 'not captured'}</Chip>
          </Box>
        ))}
      </Box>
      <Box component="p" sx={{ m: 0, borderTop: '1px solid rgba(35,41,52,0.4)', pt: 1.5, fontFamily: MONO, fontSize: 12, lineHeight: 1.6, color: 'rgba(159,171,188,0.7)' }}>
        A shared capture applies to every item that matches its scope. There is no include or exclude switch. It does not stand in for this item's own page.
      </Box>
      {sharing && <SharePicker url={sharing} item={item} onClose={() => setSharing(null)} />}
    </Panel>
  )
}

function Panels({ item, gameData }: { item: CandidateDetail; gameData: ReactNode }) {
  if (!RESEARCHABLE.has(item.group) || item.removed) return <>{gameData}</>
  return (
    <Box sx={{ display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: { xl: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.15fr)', lg: '1fr 1fr' } }}>
      {gameData}
      <SourcesPanel item={item} />
      <DraftPanel item={item} />
    </Box>
  )
}

export const ItemWork = { Actions, Panels }
