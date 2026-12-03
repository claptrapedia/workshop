import { useState } from 'react'
import { ImageZoom } from '../ui/image-zoom.tsx'
import { Box, Button, Dialog, InputBase, MenuItem, Select } from '@mui/material'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, Copy, Sparkles, ImagePlus, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { KEYS, get, post } from '../api.ts'
import { useAction, useWork } from '../work.tsx'
import { C, GROUP_HUE, MONO, RARITY } from '../theme.ts'
import { Chip, DataChip, Facts, Kicker, MonoButton, OutputBlock, Panel, TextAction } from '../ui/kit.tsx'
import { StatusTag } from './Library.tsx'
import { CHARACTERS, ITEM_TYPES, characterLabel, groupLabel, itemType, originLabel, subtypeLabel, takesCardImage } from '../../shared/vocab.ts'
import type { CandidateDetail, RawRecord } from '../../shared/types.ts'
import { ItemWork } from './ItemWork.tsx'
import { ItemSearches, WebSearch } from '../ui/web-search.tsx'
import { useCopySlug } from '../ui/sources.tsx'

function useCandidate(id: string) {
  return useQuery({ queryKey: [...KEYS.candidate, id], queryFn: () => get<CandidateDetail>(`/api/candidates/${encodeURIComponent(id)}`) })
}

function RenameField({ item }: { item: CandidateDetail }) {
  const [value, setValue] = useState(item.name)
  const act = useAction()
  const qc = useQueryClient()
  const { report } = useWork()
  const dirty = value.trim() !== item.name
  return (
    <Box component="form" sx={{ maxWidth: 520 }} onSubmit={(e: React.FormEvent) => {
      e.preventDefault()
      void act(() => post(`/api/candidates/${encodeURIComponent(item.id)}/rename`, { name: value })).then(() => qc.invalidateQueries({ queryKey: KEYS.candidate }))
    }}>
      <Kicker>Name</Kicker>
      <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
        <InputBase value={value} onChange={(e) => setValue(e.target.value)} sx={{ height: 36, width: '100%', maxWidth: 256, px: 1.5, fontSize: 15, border: '1px solid rgba(35,41,52,0.7)', '&.Mui-focused': { borderColor: C.primary } }} />
        <Button type="submit" variant="contained" disabled={!dirty}>Save</Button>
        <Button variant="text" onClick={() => setValue(item.name)} disabled={!dirty}>Cancel</Button>
      </Box>
      <Box component="p" sx={{ m: 0, mt: 0.75, fontFamily: MONO, fontSize: 12, lineHeight: 1.6, color: 'rgba(159,171,188,0.7)' }}>
        Slug {item.slug}
        <Box
          component="button"
          type="button"
          title="Copy the slug"
          aria-label="Copy the slug"
          onClick={() => void navigator.clipboard?.writeText(item.slug).then(() => report('success', `Slug copied: ${item.slug}`))}
          sx={{ display: 'inline-flex', verticalAlign: 'middle', mx: 0.5, p: '2px', border: 0, borderRadius: '3px', bgcolor: 'transparent', color: 'rgba(159,171,188,0.7)', cursor: 'pointer', '&:hover': { color: C.primary, bgcolor: 'rgba(0,240,255,0.08)' } }}
        >
          <Copy size={12} />
        </Box>
        . The candidate id stays {item.id}. The extract name stays searchable. A later run will not put it back.
      </Box>
    </Box>
  )
}

/** Only these get the badge beside the name. Common to epic do not. */
const TOP_RARITIES = ['legendary', 'pearlescent']

function TopRarity({ rarity, from }: { rarity: string; from: string }) {
  const color = RARITY[rarity]!
  return (
    <Box component="span" title={`${rarity[0]!.toUpperCase()}${rarity.slice(1)}, from ${from}`} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, borderRadius: '3.6px', border: `1px solid ${color}`, bgcolor: `${color}1f`, px: 1.25, py: 0.6, fontFamily: MONO, fontSize: 14, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.18em', color, boxShadow: `0 0 14px -2px ${color}88, inset 0 0 10px -4px ${color}66`, '& svg': { width: 15, height: 15 } }}>
      <Sparkles /> {rarity}
    </Box>
  )
}

function ImagePicker({ item, onClose }: { item: CandidateDetail; onClose: () => void }) {
  const { data: files = [] } = useQuery({ queryKey: KEYS.images, queryFn: () => get<string[]>('/api/images') })
  const [q, setQ] = useState(item.slug)
  const act = useAction()
  const folder = item.group === 'enemy' ? 'enemies' : itemType(item.itemType)?.folder
  const shown = files.filter((f) => f.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(!folder || !b.includes(`/${folder}/`)) - Number(!folder || !a.includes(`/${folder}/`)))
  const choose = async (rel: string | null) => {
    await act(() => post(`/api/candidates/${encodeURIComponent(item.id)}/image`, { path: rel }))
    onClose()
  }
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <Box sx={{ p: 3 }}>
        <Kicker color={C.primary}>Card image · src/data/img</Kicker>
        <Box component="h2" sx={{ m: 0, mt: 0.5, fontSize: 20, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{item.name}</Box>
        <Box sx={{ mt: 2, display: 'flex', gap: 1, alignItems: 'center' }}>
          <InputBase autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter files" sx={{ flex: 1, height: 36, px: 1.5, fontSize: 15, border: '1px solid rgba(35,41,52,0.7)' }} />
          {item.imageChosen && <Button variant="outlined" onClick={() => void choose(null)}>Use the matching file</Button>}
        </Box>
        <Box sx={{ mt: 2, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 1, maxHeight: '56vh', overflowY: 'auto' }}>
          {shown.slice(0, 120).map((rel) => (
            <Box key={rel} component="button" onClick={() => void choose(rel)} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.75, p: 1, borderRadius: '3.6px', border: `1px solid ${rel === item.image ? C.primary : 'rgba(35,41,52,0.7)'}`, bgcolor: 'rgba(0,0,0,0.3)', cursor: 'pointer', '&:hover': { borderColor: 'rgba(0,240,255,0.5)' } }}>
              <Box component="img" src={`/img/${rel}`} loading="lazy" alt="" sx={{ width: '100%', height: 96, objectFit: 'contain' }} />
              <Box sx={{ width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 11, color: C.mutedFg }} title={rel}>{rel.replace(/^[^/]+\//, '')}</Box>
            </Box>
          ))}
        </Box>
        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="text" onClick={onClose}>Close</Button>
        </Box>
      </Box>
    </Dialog>
  )
}

function CardImage({ item }: { item: CandidateDetail }) {
  const [picking, setPicking] = useState(false)
  const [zoom, setZoom] = useState(false)
  const act = useAction()
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box sx={{ position: 'relative', display: 'grid', placeItems: 'center', width: 168, height: 168, overflow: 'hidden', borderRadius: '5.6px', border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(0,0,0,0.4)' }}>
        {item.image ? <Box component="img" src={`/img/${item.image}`} alt={item.name} title="Click to enlarge" onClick={() => setZoom(true)} sx={{ width: '100%', height: '100%', objectFit: 'contain', p: 1, cursor: 'zoom-in' }} /> : <Box component="span" sx={{ fontFamily: MONO, fontSize: 28, lineHeight: 1, color: 'rgba(159,171,188,0.3)' }}>–</Box>}
        <Box component="span" sx={{ position: 'absolute', left: 8, right: 8, bottom: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center', fontFamily: MONO, fontSize: 11, color: 'rgba(159,171,188,0.6)' }}>
          {item.image ?? 'no file'}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', width: 168, flexDirection: 'column', gap: 0.75 }}>
        <Button variant="outlined" size="small" startIcon={<ImagePlus />} onClick={() => setPicking(true)} sx={{ fontSize: 13 }}>Change image</Button>
        <Button variant="text" size="small" startIcon={<RefreshCw />} onClick={() => void act(() => post('/api/images/refresh'))} sx={{ fontSize: 13 }}>Refresh images</Button>
      </Box>
      <ItemSearches row={item} />
      {picking && <ImagePicker item={item} onClose={() => setPicking(false)} />}
      {zoom && item.image && <ImageZoom src={`/img/${item.image}`} alt={item.name} caption={`${item.name} · ${item.image}`} onClose={() => setZoom(false)} />}
    </Box>
  )
}

function TypeCorrection({ item }: { item: CandidateDetail }) {
  const act = useAction()
  const type = itemType(item.itemType)
  const set = (patch: { itemType?: string; subtype?: string | null; characterId?: string | null }) => {
    const nextType = patch.itemType ?? item.itemType ?? 'weapon'
    const t = itemType(nextType)
    const subtype = patch.itemType ? null : (patch.subtype !== undefined ? patch.subtype : item.subtype)
    const characterId = patch.characterId !== undefined ? patch.characterId : t && (t.id === 'class-mod' || t.id === 'artifact') ? item.characterId : null
    void act(() => post(`/api/candidates/${encodeURIComponent(item.id)}/type`, { itemType: nextType, subtype, characterId }))
  }
  const selectSx = { height: 34, minWidth: 170, fontSize: 14, '& .MuiSelect-select': { py: '6px' } }
  return (
    <Box>
      <Kicker>Bucket</Kicker>
      <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
        <Select size="small" value={type?.id ?? ''} displayEmpty onChange={(e) => set({ itemType: String(e.target.value) })} sx={selectSx}>
          <MenuItem value="" disabled>{groupLabel(item.group)}</MenuItem>
          {ITEM_TYPES.map((t) => <MenuItem key={t.id} value={t.id}>{t.label}</MenuItem>)}
        </Select>
        {type && type.subtypes.length > 0 && (
          <Select size="small" value={item.subtype ?? ''} displayEmpty onChange={(e) => set({ subtype: String(e.target.value) || null })} sx={selectSx}>
            <MenuItem value="">No subtype</MenuItem>
            {type.subtypes.map((s) => <MenuItem key={s.id} value={s.id}>{s.label}</MenuItem>)}
          </Select>
        )}
        {type && (type.id === 'class-mod' || type.id === 'artifact') && (
          <Select size="small" value={item.characterId ?? ''} displayEmpty onChange={(e) => set({ characterId: String(e.target.value) || null })} sx={selectSx}>
            <MenuItem value="">No character</MenuItem>
            {CHARACTERS.map((c) => <MenuItem key={c.id} value={c.id}>{c.label}</MenuItem>)}
          </Select>
        )}
        {item.typeCorrected && <TextAction onClick={() => void act(() => post(`/api/candidates/${encodeURIComponent(item.id)}/type`, { clear: true }))}><X /> Back to the extract's bucket</TextAction>}
      </Box>
      <Box component="p" sx={{ m: 0, mt: 0.75, fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.7)' }}>
        {item.typeCorrected ? 'Corrected by the operator. It survives a run and another upload.' : 'The bucket the extract supports.'}
      </Box>
    </Box>
  )
}

function RawRecordView({ record }: { record: RawRecord }) {
  const [open, setOpen] = useState(false)
  const text = JSON.stringify(record.body, null, 2) ?? 'null'
  const { report } = useWork()
  return (
    <Box sx={{ borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.6)', bgcolor: 'rgba(0,0,0,0.3)' }}>
      <Box component="button" onClick={() => setOpen((v) => !v)} sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, bgcolor: 'transparent', px: 1.25, py: 0.75, cursor: 'pointer', textAlign: 'left' }}>
        <Box component="span" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 12, color: 'rgba(236,240,244,0.85)' }} title={record.recordId}>{record.recordId}</Box>
        <Chip tone={record.role === 'object' ? 'violet' : record.role === 'identity' ? 'ion' : 'muted'}>{record.role === 'identity' ? record.recordType.replace('catalogue_', '') : record.role}</Chip>
        <ChevronDown size={12} color={C.mutedFg} style={{ transition: 'transform .2s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </Box>
      {open && <OutputBlock label={`${record.file} · ${record.recordType}`} text={text} maxHeight={420} onCopy={() => report('success', `Copied ${record.recordId}.`)} sx={{ m: 1, mt: 0 }} />}
    </Box>
  )
}

function GameData({ item }: { item: CandidateDetail }) {
  const { data: raw = [] } = useQuery({ queryKey: [...KEYS.candidate, item.id, 'raw'], queryFn: () => get<RawRecord[]>(`/api/candidates/${encodeURIComponent(item.id)}/raw`) })
  const [limit, setLimit] = useState(30)
  const roles = raw.reduce<Record<string, number>>((m, r) => ({ ...m, [r.role]: (m[r.role] ?? 0) + 1 }), {})
  return (
    <Panel title="Game data" kicker="read-only · from the extract" accent={C.violet} actions={<Chip>{raw.length} records</Chip>} bodySx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Facts
        rows={[
          ['asset path', item.pathOriginal],
          ['class', item.className || '—'],
          ['category', item.category || '—'],
          ['bucket', groupLabel(item.group)],
          ...(item.itemType ? ([['subtype', subtypeLabel(item.itemType, item.subtype)]] as [string, string][]) : []),
          ...(item.characterId || item.group === 'class-mod' || item.group === 'artifact' ? ([['character', characterLabel(item.characterId)]] as [string, string][]) : []),
          ...(item.family ? ([['family label', item.family]] as [string, string][]) : []),
          ['origin', originLabel(item.origin)],
          ['game object', item.hasObject ? 'yes' : 'no'],
          ['candidate id', item.id],
          ['behind it', Object.entries(roles).map(([k, v]) => `${v} ${k}`).join(' · ') || '—'],
        ]}
      />
      <Kicker sx={{ mt: 1 }}>Raw records</Kicker>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        {raw.slice(0, limit).map((r) => <RawRecordView key={`${r.recordId}-${r.role}`} record={r} />)}
      </Box>
      {raw.length > limit && <TextAction onClick={() => setLimit((l) => l + 50)}>Show {Math.min(50, raw.length - limit)} more of {raw.length - limit}</TextAction>}
    </Panel>
  )
}

function PublishedRow({ item }: { item: CandidateDetail }) {
  const { data: rows } = useQuery({ queryKey: ['base'], queryFn: () => get<{ rows: { key: string; table: string; id: string; parent: string | null; name: string; summary: string | null; description: string | null; cardLine: string | null; needs: string[] }[] }>('/api/base') })
  const b = rows?.rows.find((r) => r.key === item.id)
  return (
    <Panel title="Published row" kicker="read-only · from the catalogue" accent={C.violet} actions={<Chip>{b?.needs.length ? `${b.needs.join(', ')} null` : 'complete'}</Chip>} bodySx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {b ? (
        <>
          <Facts rows={[['table', `catalogue.${b.table}`], ['id', b.id], ...(b.parent ? ([['parent', b.parent]] as [string, string][]) : []), ['name', b.name]]} />
          <Box><Kicker>summary</Kicker><Box sx={{ mt: 0.5, fontSize: 15, lineHeight: 1.6 }}>{b.summary ?? '—'}</Box></Box>
          <Box><Kicker>description</Kicker><Box sx={{ mt: 0.5, fontSize: 15, lineHeight: 1.6, color: b.description ? C.foreground : C.mutedFg }}>{b.description ?? 'null: this pass writes it'}</Box></Box>
          {b.table === 'elements' && <Box><Kicker>card_line</Kicker><Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 14, color: b.cardLine ? C.foreground : C.mutedFg }}>{b.cardLine ?? 'null'}</Box></Box>}
        </>
      ) : (
        <Box sx={{ color: C.mutedFg }}>Reading the catalogue…</Box>
      )}
    </Panel>
  )
}

/** The pages Find pages left out, each with its reason, under the heading it came with. */
function LeftOut({ text, slug }: { text: string; slug: string }) {
  const copySlug = useCopySlug(slug)
  const groups = text.split(/\n\s*\n/).map((block) => {
    const [head, ...lines] = block.split('\n')
    return { head: head!.replace(/:$/, ''), items: lines.map((l) => /^\s*(https?:\/\/\S+) · (.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ url: m[1]!, why: m[2]! })) }
  })
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      {groups.filter((g) => g.items.length).map((g) => (
        <Box key={g.head}>
          <Kicker color={C.amber}>{g.head} · {g.items.length}</Kicker>
          <Box sx={{ mt: 0.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {g.items.map((d) => (
              <Box key={d.url} sx={{ borderLeft: '2px solid rgba(251,191,36,0.45)', pl: 1.25 }}>
                <Box component="a" href={d.url} target="_blank" rel="noreferrer" onClick={copySlug} sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: MONO, fontSize: 12.5, color: C.foreground, '&:hover': { color: C.primary } }}>{d.url}</Box>
                <Box sx={{ fontSize: 13, color: C.mutedFg }}>{d.why}</Box>
              </Box>
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

export function AttentionPanel({ item }: { item: CandidateDetail }) {
  const { report } = useWork()
  const act = useAction()
  if (!item.attention) return null
  return (
    <Panel title="Needs attention" kicker="the full error, not a summary" accent={C.danger} actions={<><Chip tone="danger">failed</Chip><MonoButton onClick={() => void act(() => post(`/api/candidates/${encodeURIComponent(item.id)}/attention/clear`))}><X /> Clear</MonoButton></>} bodySx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { sm: '1fr 1fr' } }}>
        <Box sx={{ borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.6)', bgcolor: 'rgba(0,0,0,0.25)', px: 1.5, py: 1 }}>
          <Kicker>step</Kicker>
          <Box sx={{ mt: 0.5, fontSize: 15 }}>{item.attention.step}</Box>
        </Box>
        <Box sx={{ borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.6)', bgcolor: 'rgba(0,0,0,0.25)', px: 1.5, py: 1 }}>
          <Kicker>when</Kicker>
          <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 14, color: C.mutedFg }}>{new Date(item.attention.at).toLocaleString('en-GB')}</Box>
        </Box>
      </Box>
      {item.attention.step === 'find' && <WebSearch row={item} />}
      <Box sx={{ fontSize: 15, color: C.foreground }}>{item.attention.message}</Box>
      {item.attention.step === 'find' && item.attention.detail && /^\s+https?:\/\/\S+ · /m.test(item.attention.detail) ? (
        <LeftOut text={item.attention.detail} slug={item.slug} />
      ) : (
        item.attention.detail && <OutputBlock label={`${item.name} · full output`} text={item.attention.detail} maxHeight={420} onCopy={() => report('success', `${item.name} error output copied.`)} />
      )}
    </Panel>
  )
}

export default function Item() {
  const { id = '' } = useParams()
  const { data: item, error } = useCandidate(id)
  const act = useAction()
  if (error) return <Box sx={{ color: C.danger }}>{(error as Error).message}</Box>
  if (!item) return null
  const hue = GROUP_HUE[item.group] ?? C.primary
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Box component={Link} to={item.group === 'base' ? '/catalogue' : '/'} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, fontFamily: MONO, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.14em', color: C.mutedFg, '&:hover': { color: C.primary } }}>
          <ArrowLeft size={12} /> {item.group === 'base' ? 'Catalogue' : 'Library'}
        </Box>
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', lg: 'row' }, gap: 2, alignItems: { lg: 'flex-end' }, justifyContent: { lg: 'space-between' } }}>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2, rowGap: 1 }}>
              <Box component="h1" sx={{ m: 0, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1, letterSpacing: '-0.01em', fontSize: { xs: 30, md: 40 }, color: item.removed ? C.mutedFg : C.foreground }}>
                {item.name || '(no name)'}
              </Box>
              {TOP_RARITIES.filter((r) => item.rarities.includes(r) || item.extractRarity === r).map((r) => <TopRarity key={r} rarity={r} from={item.extractRarity === r ? (item.rarities.includes(r) ? 'the game files and the draft' : 'the game files') : 'the draft'} />)}
            </Box>
            <Box sx={{ mt: 1, fontFamily: MONO, fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.14em', color: C.mutedFg }}>
              {item.group === 'base' ? item.pathOriginal : `extract name · ${item.extractName || '—'}`}
            </Box>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
            {item.removed ? (
              <Button variant="outlined" startIcon={<RotateCcw />} onClick={() => void act(() => post(`/api/candidates/${encodeURIComponent(item.id)}/restore`))}>Restore</Button>
            ) : (
              <>
                <ItemWork.Actions item={item} />
                {item.group !== 'base' && <Button variant="text" startIcon={<Trash2 />} onClick={() => void act(() => post(`/api/candidates/${encodeURIComponent(item.id)}/delete`, {}))} sx={{ '&:hover': { color: C.danger, bgcolor: 'rgba(255,0,85,0.08)' } }}>Delete</Button>}
              </>
            )}
          </Box>
        </Box>
        {item.removed && (
          <Box sx={{ borderRadius: '3.6px', border: '1px solid rgba(255,0,85,0.4)', bgcolor: 'rgba(255,0,85,0.07)', px: 2, py: 1.25, fontSize: 15, color: C.foreground }}>
            <Kicker color={C.danger}>Removed</Kicker>
            <Box sx={{ mt: 0.5 }}>{item.removedReason}</Box>
          </Box>
        )}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { md: '168px 1fr' } }}>
          {item.itemType || takesCardImage(item.group) ? <CardImage item={item} /> : <ItemSearches row={item} />}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              <DataChip color={hue}>{groupLabel(item.group)}</DataChip>
              {item.subtype && <Chip>{subtypeLabel(item.itemType, item.subtype)}</Chip>}
              {item.characterId && <Chip>{characterLabel(item.characterId)}</Chip>}
              {item.family && <Chip>{item.family}</Chip>}
              {item.named && <DataChip color={C.danger}>Named</DataChip>}
              <Chip tone={item.origin ? 'violet' : 'muted'}>{originLabel(item.origin)}</Chip>
              <StatusTag status={item.status} />
            </Box>
            {!item.removed && item.group !== 'base' && <RenameField key={item.name} item={item} />}
            {!item.removed && (item.itemType || item.group === 'other') && <TypeCorrection item={item} />}
            {item.duplicates.length > 0 && (
              <Box sx={{ fontSize: 14, color: C.mutedFg }}>
                Same name and class as {item.duplicates.map((d, i) => (
                  <Box key={d.id} component="span">{i ? ', ' : ''}<Box component={Link} to={`/items/${encodeURIComponent(d.id)}`} sx={{ color: C.danger }}>{d.name} · {d.groupLabel}</Box></Box>
                ))}. Delete one, or leave both.
              </Box>
            )}
          </Box>
        </Box>
      </Box>
      <AttentionPanel item={item} />
      <ItemWork.Panels item={item} gameData={item.group === 'base' ? <PublishedRow item={item} /> : <GameData item={item} />} />
    </Box>
  )
}
