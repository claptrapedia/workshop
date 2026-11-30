import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { usePersisted } from '../persist.ts'
import { Box, Collapse, InputBase } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Database, ExternalLink, Search } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import { KEYS, get } from '../api.ts'
import { C, EASE, ELEMENT, GROUP_HUE, MONO, RARITY } from '../theme.ts'
import { Chip, DataChip, Empty, Facts, Kicker, PageHeader, Panel } from '../ui/kit.tsx'

/**
 * Preview: every row the catalogue database on 127.0.0.1:5432 holds for each item, laid out to
 * read, not to edit. Read only. It is a look at the data, not the Claptrapedia site design.
 */

type R = Record<string, unknown>
type TreeItem = { id: string; name: string; item_type_id: string; type_name: string; subtype_id: string | null; subtype_name: string | null; character_id: string | null; character_name: string | null; rarity_id: string | null }
type Detail = {
  item: R
  manufacturers: R[]
  rarities: R[]
  elements: R[]
  roll: R | null
  statRanges: R[]
  skills: R[]
  abilities: R[]
  flavours: R[]
  prefixes: R[]
  aliases: R[]
  tags: R[]
  keywords: R[]
  slots: R[]
  parts: R[]
  drops: R[]
  images: R[]
  references: R[]
  raw: Record<string, R[]>
}

const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v))
const enc = encodeURIComponent

/* ------------------------------------------------------------------ */
/* The item list                                                       */
/* ------------------------------------------------------------------ */

type Branch = { key: string; label: string; items: TreeItem[] }
type Trunk = { key: string; label: string; type: string; branches: Branch[]; total: number }

function buildTree(items: TreeItem[], filter: string): Trunk[] {
  const f = filter.trim().toLowerCase()
  const list = f ? items.filter((i) => i.name.toLowerCase().includes(f) || i.id.includes(f)) : items
  const trunks = new Map<string, Trunk>()
  for (const it of list) {
    let t = trunks.get(it.item_type_id)
    if (!t) trunks.set(it.item_type_id, (t = { key: it.item_type_id, label: it.type_name, type: it.item_type_id, branches: [], total: 0 }))
    const bKey = `${it.item_type_id}/${it.subtype_id ?? it.character_id ?? '-'}`
    let b = t.branches.find((x) => x.key === bKey)
    if (!b) t.branches.push((b = { key: bKey, label: it.subtype_name ?? it.character_name ?? 'Other', items: [] }))
    b.items.push(it)
    t.total++
  }
  return [...trunks.values()]
}

function ItemTree({ items, current }: { items: TreeItem[]; current: string | null }) {
  const [filter, setFilter] = usePersisted('preview.filter', '')
  const [closed, setClosed] = usePersisted<Record<string, boolean>>('preview.closed', {})
  const navigate = useNavigate()
  const tree = useMemo(() => buildTree(items, filter), [items, filter])
  const toggle = (k: string) => setClosed((m) => ({ ...m, [k]: !m[k] }))
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, height: 36, px: 1.25, border: '1px solid rgba(35,41,52,0.8)', bgcolor: 'rgba(0,0,0,0.25)', borderRadius: '3.6px' }}>
        <Search size={14} color={C.mutedFg} />
        <InputBase value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter items" sx={{ flex: 1, fontSize: 14 }} />
      </Box>
      {tree.length === 0 && <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg, px: 1 }}>no items match</Box>}
      {tree.map((t) => {
        const hue = GROUP_HUE[t.type] ?? C.primary
        const tOpen = !closed[t.key] || !!filter
        return (
          <Box key={t.key}>
            <Box component="button" onClick={() => toggle(t.key)} sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, bgcolor: 'transparent', cursor: 'pointer', px: 1, py: 0.75, textAlign: 'left' }}>
              <ChevronRight size={14} color={C.mutedFg} style={{ transition: 'transform .2s', transform: tOpen ? 'rotate(90deg)' : 'none' }} />
              <Box component="span" sx={{ flex: 1, fontSize: 15, fontWeight: 700, color: C.foreground }}>{t.label}</Box>
              <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{t.total}</Box>
            </Box>
            <Collapse in={tOpen} timeout={200} easing={EASE}>
              <Box sx={{ ml: '15px', borderLeft: '1px solid rgba(35,41,52,0.6)', pl: 1 }}>
                {t.branches.map((b) => {
                  const bOpen = !closed[b.key] || !!filter
                  return (
                    <Box key={b.key}>
                      <Box component="button" onClick={() => toggle(b.key)} sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, bgcolor: 'transparent', cursor: 'pointer', px: 1, py: 0.5, textAlign: 'left' }}>
                        <Box component="span" sx={{ width: 4, height: 4, borderRadius: '50%', bgcolor: hue }} />
                        <Box component="span" sx={{ flex: 1, fontSize: 14, color: C.mutedFg }}>{b.label}</Box>
                        <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{b.items.length}</Box>
                        <ChevronRight size={12} color={C.mutedFg} style={{ transition: 'transform .2s', transform: bOpen ? 'rotate(90deg)' : 'none' }} />
                      </Box>
                      <Collapse in={bOpen} timeout={180} easing={EASE}>
                        <Box sx={{ ml: '6px', borderLeft: '1px solid rgba(35,41,52,0.5)', pl: 0.75, pb: 0.5 }}>
                          {b.items.map((it) => {
                            const on = current === it.id
                            return (
                              <Box
                                key={it.id}
                                component="button"
                                onClick={() => navigate(`/preview/${enc(it.id)}`)}
                                sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, borderRadius: '3.6px', px: 1, py: '5px', textAlign: 'left', cursor: 'pointer', bgcolor: on ? 'rgba(255,255,255,0.06)' : 'transparent', boxShadow: on ? `inset 2px 0 0 ${hue}` : 'none', '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' } }}
                              >
                                <Box component="span" sx={{ width: 6, height: 6, flexShrink: 0, borderRadius: '50%', bgcolor: RARITY[it.rarity_id ?? ''] ?? C.mutedFg }} />
                                <Box component="span" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, color: on ? C.foreground : 'rgba(236,240,244,0.8)' }}>{it.name}</Box>
                              </Box>
                            )
                          })}
                        </Box>
                      </Collapse>
                    </Box>
                  )
                })}
              </Box>
            </Collapse>
          </Box>
        )
      })}
    </Box>
  )
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function Prose({ label, text, tone }: { label: string; text: unknown; tone?: 'note' }) {
  const t = s(text)
  return (
    <Box sx={{ ...(tone === 'note' ? { borderLeft: `2px solid ${C.warn}`, bgcolor: 'rgba(255,212,0,0.04)', pl: 1.75, py: 1 } : {}) }}>
      <Kicker color={tone === 'note' ? C.warn : undefined}>{label}</Kicker>
      {t ? (
        t.split(/\n\s*\n/).map((para, i) => (
          <Box key={i} component="p" sx={{ m: 0, mt: 0.75, fontSize: 16, lineHeight: 1.65, color: 'rgba(236,240,244,0.92)', whiteSpace: 'pre-line' }}>{para}</Box>
        ))
      ) : (
        <Box sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.55)' }}>null</Box>
      )}
    </Box>
  )
}

function None() {
  return <Box sx={{ fontFamily: MONO, fontSize: 12, color: 'rgba(159,171,188,0.55)' }}>no rows</Box>
}

function Stat({ label, value, hue }: { label: string; value: ReactNode; hue?: string }) {
  return (
    <Box sx={{ border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(0,0,0,0.22)', borderRadius: '3.6px', px: 1.5, py: 1.25, minWidth: 0 }}>
      <Kicker>{label}</Kicker>
      <Box className="tnum" sx={{ mt: 0.5, fontFamily: MONO, fontSize: 22, fontWeight: 600, color: hue ?? C.foreground }}>{value}</Box>
    </Box>
  )
}

function Range({ label, min, max }: { label: string; min: unknown; max: unknown }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, py: 1, borderBottom: '1px solid rgba(35,41,52,0.3)', '&:last-of-type': { borderBottom: 0 } }}>
      <Box sx={{ fontSize: 15 }}>{label}</Box>
      <Box className="tnum" sx={{ fontFamily: MONO, fontSize: 14 }}>
        {s(min)} <Box component="span" sx={{ color: C.mutedFg }}>to</Box> {s(max)}
      </Box>
    </Box>
  )
}

function RawTable({ name, rows }: { name: string; rows: R[] }) {
  const [open, setOpen] = useState(false)
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return (
    <Box sx={{ borderBottom: '1px solid rgba(35,41,52,0.4)' }}>
      <Box component="button" onClick={() => setOpen((v) => !v)} sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, bgcolor: 'transparent', cursor: 'pointer', py: 1, textAlign: 'left' }}>
        <ChevronRight size={14} color={C.mutedFg} style={{ transition: 'transform .2s', transform: open ? 'rotate(90deg)' : 'none' }} />
        <Box component="span" sx={{ flex: 1, fontFamily: MONO, fontSize: 13, color: rows.length ? C.foreground : 'rgba(159,171,188,0.55)' }}>catalogue.{name}</Box>
        <Chip tone={rows.length ? 'signal' : 'muted'}>{rows.length} {rows.length === 1 ? 'row' : 'rows'}</Chip>
      </Box>
      <Collapse in={open && rows.length > 0} timeout={200} easing={EASE} unmountOnExit>
        <Box sx={{ overflowX: 'auto', pb: 1.5 }}>
          <Box component="table" sx={{ borderCollapse: 'collapse', fontFamily: MONO, fontSize: 12, minWidth: '100%' }}>
            <thead>
              <tr>
                {cols.map((c) => (
                  <Box component="th" key={c} sx={{ textAlign: 'left', px: 1, py: 0.75, color: C.mutedFg, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.08em', borderBottom: '1px solid rgba(35,41,52,0.7)', whiteSpace: 'nowrap' }}>{c}</Box>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {cols.map((c) => (
                    <Box component="td" key={c} sx={{ px: 1, py: 0.6, verticalAlign: 'top', borderBottom: '1px solid rgba(35,41,52,0.3)', color: r[c] === null ? 'rgba(159,171,188,0.45)' : 'rgba(236,240,244,0.9)', maxWidth: 420, whiteSpace: s(r[c]).length > 40 ? 'pre-wrap' : 'nowrap', wordBreak: 'break-word' }}>
                      {r[c] === null ? 'null' : typeof r[c] === 'object' ? JSON.stringify(r[c]) : s(r[c])}
                    </Box>
                  ))}
                </tr>
              ))}
            </tbody>
          </Box>
        </Box>
      </Collapse>
    </Box>
  )
}

/* ------------------------------------------------------------------ */
/* One item                                                            */
/* ------------------------------------------------------------------ */

type Section = { id: string; label: string; count: number | null; body: ReactNode; accent?: string; kicker?: string }

function ItemView({ id }: { id: string }) {
  const { data: d, error, isLoading } = useQuery({ queryKey: [...KEYS.preview, 'item', id], queryFn: () => get<Detail>(`/api/preview/items/${enc(id)}`) })
  if (isLoading) return <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>reading {id} from the catalogue…</Box>
  if (error || !d) return <Empty title="This item could not be read." hint={(error as Error | null)?.message ?? 'not found'} />
  const it = d.item
  const type = s(it.item_type_id)
  const hue = GROUP_HUE[type] ?? C.primary
  const roll = d.roll
  const isWeapon = type === 'weapon'
  const isShield = type === 'shield'
  const slotParts = (slot: unknown) => d.parts.filter((p) => p.slot_id === slot)
  const loose = d.parts.filter((p) => !d.slots.some((sl) => sl.slot_id === p.slot_id))

  const sections: Section[] = [
    {
      id: 'overview',
      label: 'Overview',
      count: null,
      kicker: 'items',
      body: (
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { lg: 'minmax(0, 1.6fr) minmax(0, 1fr)' } }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
            <Prose label="summary" text={it.summary} />
            <Prose label="description" text={it.description} />
            <Prose label="notes" text={it.notes} tone="note" />
          </Box>
          <Facts
            rows={[
              ['id', s(it.id)],
              ['slug', s(it.slug)],
              ['game', s(it.game_name ?? it.game_id)],
              ['dlc', it.dlc_name ? s(it.dlc_name) : 'base game'],
              ['type', s(it.type_name)],
              ['subtype', s(it.subtype_name) || '—'],
              ['character', s(it.character_name) || '—'],
              ['plain (can spawn with no element)', it.plain ? 'yes' : 'no'],
              ['projectiles', it.projectile_min === null && it.projectile_max === null ? '—' : `${s(it.projectile_min)} to ${s(it.projectile_max)}`],
            ]}
          />
        </Box>
      ),
    },
    {
      id: 'card',
      label: 'Card roll',
      count: roll ? 1 : 0,
      kicker: 'item_rolls',
      body: roll ? (
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))' }}>
          <Stat label="level" value={s(roll.level)} />
          {roll.damage !== null && <Stat label="damage" value={`${s(roll.damage)}${roll.projectiles ? ` x${s(roll.projectiles)}` : ''}`} />}
          {isWeapon && <Stat label="accuracy" value={s(roll.accuracy)} />}
          {isWeapon && <Stat label="fire rate" value={s(roll.fire_rate)} />}
          {isWeapon && <Stat label="magazine" value={s(roll.magazine)} />}
          {isShield && <Stat label="capacity" value={s(roll.capacity)} />}
          {isShield && <Stat label="recharge rate" value={s(roll.recharge_rate)} />}
          {isShield && roll.recharge_delay !== null && <Stat label="recharge delay" value={s(roll.recharge_delay)} />}
          <Stat label="element" value={roll.element_id ? `${s(roll.element_name)}${roll.multiplier ? ` x${s(roll.multiplier)}` : ''}` : '—'} hue={ELEMENT[s(roll.element_id)]} />
          <Stat label="projectiles" value={roll.projectiles === null ? '—' : s(roll.projectiles)} />
        </Box>
      ) : (
        <None />
      ),
    },
    {
      id: 'stats',
      label: 'Stat ranges',
      count: d.statRanges.length,
      kicker: 'item_stat_ranges',
      body: d.statRanges.length ? <Box>{d.statRanges.map((r) => <Range key={s(r.card_stat_id)} label={s(r.name)} min={r.value_min} max={r.value_max} />)}</Box> : <None />,
    },
    {
      id: 'tiers',
      label: 'Brands, tiers, elements',
      count: d.manufacturers.length + d.rarities.length + d.elements.length,
      kicker: 'item_manufacturers · item_rarities · item_elements',
      body: (
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { md: 'repeat(3, minmax(0, 1fr))' } }}>
          <Box>
            <Kicker>manufacturers</Kicker>
            <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
              {d.manufacturers.length ? d.manufacturers.map((m) => (
                <Box key={s(m.id)}>
                  <Box sx={{ fontSize: 15, fontWeight: 600 }}>{s(m.name)}</Box>
                  {!!m.summary && <Box sx={{ fontSize: 13, color: C.mutedFg, lineHeight: 1.5 }}>{s(m.summary)}</Box>}
                </Box>
              )) : <None />}
            </Box>
          </Box>
          <Box>
            <Kicker>rarities</Kicker>
            <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{d.rarities.length ? d.rarities.map((r) => <DataChip key={s(r.id)} color={RARITY[s(r.id)] ?? C.mutedFg} dot>{s(r.name)}</DataChip>) : <None />}</Box>
          </Box>
          <Box>
            <Kicker>elements</Kicker>
            <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              {d.elements.length ? d.elements.map((e) => (
                <Box key={s(e.id)} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <DataChip color={ELEMENT[s(e.id)] ?? C.mutedFg} dot>{s(e.name)}</DataChip>
                  <Box sx={{ fontFamily: MONO, fontSize: 13, color: C.mutedFg }}>{e.multiplier_min === null ? 'no tech rating' : e.multiplier_min === e.multiplier_max ? `x${s(e.multiplier_min)}` : `x${s(e.multiplier_min)} to x${s(e.multiplier_max)}`}</Box>
                </Box>
              )) : <None />}
            </Box>
          </Box>
        </Box>
      ),
    },
    {
      id: 'abilities',
      label: 'Card lines',
      count: d.abilities.length,
      kicker: 'item_abilities',
      body: d.abilities.length ? (
        <Box component="ol" sx={{ m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          {d.abilities.map((a) => <Box component="li" key={s(a.position)} sx={{ fontSize: 15 }}>{s(a.name)}</Box>)}
        </Box>
      ) : <None />,
    },
    {
      id: 'flavour',
      label: 'Flavour text',
      count: d.flavours.length,
      kicker: 'item_flavours',
      body: d.flavours.length ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {d.flavours.map((f) => (
            <Box key={s(f.position)} sx={{ borderLeft: `2px solid ${f.kind === 'red' ? C.danger : C.foreground}`, pl: 1.75 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <DataChip color={f.kind === 'red' ? C.danger : C.foreground} small>{s(f.kind)}</DataChip>
                {!!f.self && <DataChip color={C.signal} small>affects the wielder</DataChip>}
              </Box>
              <Box sx={{ mt: 1, fontSize: 18, fontStyle: 'italic', color: f.kind === 'red' ? '#FF5C6C' : C.foreground }}>“{s(f.quote)}”</Box>
              <Box sx={{ mt: 1.25, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                <Prose label="summary" text={f.summary} />
                {!!f.description && <Prose label="description" text={f.description} />}
                {!!f.notes && <Prose label="notes" text={f.notes} tone="note" />}
              </Box>
            </Box>
          ))}
        </Box>
      ) : <None />,
    },
    {
      id: 'prefixes',
      label: 'Prefixes',
      count: d.prefixes.length,
      kicker: 'prefixes',
      body: d.prefixes.length ? (
        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
          {d.prefixes.map((p) => (
            <Box key={s(p.name)} sx={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: 2, py: 1, borderBottom: '1px solid rgba(35,41,52,0.3)', '&:last-of-type': { borderBottom: 0 } }}>
              <Box sx={{ fontWeight: 600 }}>{s(p.name)}</Box>
              <Box sx={{ fontSize: 15, color: p.summary ? 'rgba(236,240,244,0.9)' : 'rgba(159,171,188,0.55)' }}>{s(p.summary) || 'no summary'}</Box>
            </Box>
          ))}
        </Box>
      ) : <None />,
    },
    {
      id: 'parts',
      label: 'Parts',
      count: d.parts.length,
      kicker: 'item_part_slots · item_parts · parts · part_modifiers',
      body: d.slots.length || d.parts.length ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          {[...d.slots, ...(loose.length ? [{ slot_id: '__loose', name: 'Parts with no slot row', min_count: null, max_count: null }] : [])].map((sl) => {
            const parts = sl.slot_id === '__loose' ? loose : slotParts(sl.slot_id)
            return (
              <Box key={s(sl.slot_id)}>
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.6)', pb: 0.75 }}>
                  <Box sx={{ fontSize: 16, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s(sl.name ?? sl.slot_id)}</Box>
                  {sl.min_count !== null && <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{sl.min_count === sl.max_count ? `${s(sl.min_count)} per item` : `${s(sl.min_count)} to ${s(sl.max_count)} per item`}</Box>}
                  <Box sx={{ flex: 1 }} />
                  <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{parts.length} parts</Box>
                </Box>
                <Box sx={{ mt: 1.25, display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                  {parts.map((p) => (
                    <Box key={s(p.part_id)} sx={{ border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(0,0,0,0.2)', borderRadius: '3.6px', p: 1.25 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Box sx={{ fontFamily: MONO, fontSize: 14, fontWeight: 600 }}>{s(p.name ?? p.part_id)}</Box>
                        {!!p.required && <DataChip color={C.signal} small>required</DataChip>}
                      </Box>
                      {(!!p.manufacturer_name || !!p.subtype_name) && <Box sx={{ mt: 0.25, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: C.mutedFg }}>{[p.manufacturer_name, p.subtype_name].filter(Boolean).map(s).join(' · ')}</Box>}
                      {(p.modifiers as string[]).length > 0 && (
                        <Box component="ul" sx={{ m: 0, mt: 0.75, pl: 2, fontSize: 13, lineHeight: 1.55 }}>
                          {(p.modifiers as string[]).map((m, i) => <li key={i}>{m}</li>)}
                        </Box>
                      )}
                      {!!p.summary && <Box sx={{ mt: 0.75, fontSize: 13, color: C.mutedFg }}>{s(p.summary)}</Box>}
                    </Box>
                  ))}
                  {!parts.length && <None />}
                </Box>
              </Box>
            )
          })}
        </Box>
      ) : <None />,
    },
    {
      id: 'skills',
      label: 'Skill points',
      count: d.skills.length,
      kicker: 'item_skills',
      body: d.skills.length ? (
        <Box>
          {d.skills.map((k) => (
            <Box key={s(k.skill_id)} sx={{ display: 'flex', alignItems: 'baseline', gap: 2, py: 1, borderBottom: '1px solid rgba(35,41,52,0.3)', '&:last-of-type': { borderBottom: 0 } }}>
              <Box sx={{ flex: 1, fontSize: 15 }}>{s(k.name)} <Box component="span" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>· {s(k.tree_name)}</Box></Box>
              <Box className="tnum" sx={{ fontFamily: MONO, fontSize: 14, color: C.signal }}>+{s(k.points)}</Box>
            </Box>
          ))}
        </Box>
      ) : <None />,
    },
    {
      id: 'drops',
      label: 'Drops',
      count: d.drops.length,
      kicker: 'drops',
      body: d.drops.length ? (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { md: 'repeat(4, minmax(0, 1fr))' } }}>
          {([['enemies', 'enemy_name', C.danger], ['locations', 'location_name', C.primary], ['missions', 'mission_name', C.pink], ['world pools', 'pool_name', C.mutedFg]] as const).map(([label, key, color]) => {
            const names = d.drops.map((x) => x[key]).filter(Boolean).map(s)
            return (
              <Box key={label}>
                <Kicker>{label}</Kicker>
                <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{names.length ? names.map((n) => <DataChip key={n} color={color}>{n}</DataChip>) : <None />}</Box>
              </Box>
            )
          })}
        </Box>
      ) : <None />,
    },
    {
      id: 'search',
      label: 'Search words',
      count: d.aliases.length + d.tags.length + d.keywords.length,
      kicker: 'aliases · item_tags · keywords',
      body: (
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { md: 'repeat(3, minmax(0, 1fr))' } }}>
          <Box>
            <Kicker>aliases</Kicker>
            <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{d.aliases.length ? d.aliases.map((a) => <DataChip key={s(a.name)} color={C.foreground}>{s(a.name)}</DataChip>) : <None />}</Box>
          </Box>
          <Box>
            <Kicker>tags on this item</Kicker>
            <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{d.tags.length ? d.tags.map((t) => <DataChip key={s(t.keyword)} color={C.primary}>{s(t.keyword)}</DataChip>) : <None />}</Box>
          </Box>
          <Box>
            <Kicker>shared keywords that find it</Kicker>
            <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{d.keywords.length ? d.keywords.map((k) => <DataChip key={`${s(k.keyword)}-${s(k.target)}`} color={C.violetSoft}>{s(k.keyword)} → {s(k.target)}</DataChip>) : <None />}</Box>
          </Box>
        </Box>
      ),
    },
    {
      id: 'references',
      label: 'References',
      count: d.references.length,
      kicker: 'item_references',
      body: d.references.length ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          {d.references.map((r) => (
            <Box key={s(r.url)} component="a" href={s(r.url)} target="_blank" rel="noreferrer" sx={{ display: 'flex', alignItems: 'center', gap: 1, fontFamily: MONO, fontSize: 13, color: C.primary, wordBreak: 'break-all', '&:hover': { textDecoration: 'underline' } }}>
              <ExternalLink size={13} style={{ flexShrink: 0 }} /> {s(r.url)}
            </Box>
          ))}
        </Box>
      ) : <None />,
    },
    {
      id: 'raw',
      label: 'Every table',
      count: Object.values(d.raw).reduce((n, rows) => n + rows.length, 0),
      kicker: 'raw rows, nothing left out',
      body: (
        <Box>
          {Object.entries(d.raw)
            .sort(([a, ra], [b, rb]) => Number(rb.length > 0) - Number(ra.length > 0) || a.localeCompare(b))
            .map(([name, rows]) => <RawTable key={name} name={name} rows={rows} />)}
        </Box>
      ),
    },
  ]

  const jump = (sid: string) => document.getElementById(`pv-${sid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Box sx={{ display: 'flex', gap: 2.5, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {d.images.map((im) => (
          <Box key={s(im.path)} sx={{ flexShrink: 0, width: 180, border: '1px solid rgba(35,41,52,0.8)', bgcolor: '#fff', borderRadius: '3.6px', p: 1 }} title={`${s(im.kind)} · ${s(im.path)}`}>
            <Box component="img" src={`/img/${s(im.path)}`} alt={s(im.kind)} sx={{ display: 'block', width: '100%', height: 'auto' }} />
          </Box>
        ))}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Kicker color={hue}>{[it.type_name, it.subtype_name ?? it.character_name].filter(Boolean).map(s).join(' · ')}</Kicker>
          <Box component="h2" sx={{ m: 0, mt: 0.75, fontSize: { xs: 30, md: 40 }, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1 }}>{s(it.name)}</Box>
          <Box sx={{ mt: 1.5, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {d.rarities.map((r) => <DataChip key={s(r.id)} color={RARITY[s(r.id)] ?? C.mutedFg} dot>{s(r.name)}</DataChip>)}
            {d.manufacturers.map((m) => <DataChip key={s(m.id)} color={C.foreground}>{s(m.name)}</DataChip>)}
            {d.elements.map((e) => <DataChip key={s(e.id)} color={ELEMENT[s(e.id)] ?? C.mutedFg}>{s(e.name)}</DataChip>)}
            <DataChip color={C.mutedFg}>{it.dlc_name ? s(it.dlc_name) : 'base game'}</DataChip>
          </Box>
          {!!it.summary && <Box component="p" sx={{ m: 0, mt: 1.5, maxWidth: 820, fontSize: 17, lineHeight: 1.55, color: C.mutedFg }}>{s(it.summary)}</Box>}
        </Box>
      </Box>

      <Box sx={{ position: 'sticky', top: 0, zIndex: 2, mx: -1, px: 1, py: 1, bgcolor: 'rgba(9,11,17,0.92)', backdropFilter: 'blur(6px)', borderBottom: '1px solid rgba(35,41,52,0.6)', display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {sections.map((sec) => (
          <Box
            key={sec.id}
            component="button"
            onClick={() => jump(sec.id)}
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, border: '1px solid rgba(35,41,52,0.8)', borderRadius: '3.6px', bgcolor: 'rgba(0,0,0,0.25)', px: 1, py: 0.5, cursor: 'pointer', fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: sec.count === 0 ? 'rgba(159,171,188,0.5)' : C.foreground, '&:hover': { borderColor: hue, color: hue } }}
          >
            {sec.label}
            {sec.count !== null && <Box component="span" sx={{ color: sec.count ? hue : 'inherit' }}>{sec.count}</Box>}
          </Box>
        ))}
      </Box>

      {sections.map((sec) => (
        <Panel key={sec.id} id={`pv-${sec.id}`} title={sec.label} kicker={sec.kicker} accent={sec.count === 0 ? undefined : hue} sx={{ scrollMarginTop: 110 }} actions={sec.count !== null ? <Chip tone={sec.count ? 'signal' : 'muted'}>{sec.count}</Chip> : undefined}>
          {sec.body}
        </Panel>
      ))}
    </Box>
  )
}

/* ------------------------------------------------------------------ */
/* The page                                                            */
/* ------------------------------------------------------------------ */

export default function Preview() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: items = [], error } = useQuery({ queryKey: [...KEYS.preview, 'items'], queryFn: () => get<TreeItem[]>('/api/preview/items') })
  useEffect(() => {
    if (!id && items[0]) navigate(`/preview/${enc(items[0].id)}`, { replace: true })
  }, [id, items, navigate])
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader
        step="Preview"
        title="Catalogue preview"
        description="Everything the catalogue database on 127.0.0.1:5432 holds for each item, read only. Pick an item; jump to a section with the bar under its name."
        meta={<><DataChip color={C.signal} dot><Database /> {items.length} items</DataChip></>}
      />
      {error ? (
        <Empty title="The catalogue database could not be read." hint={(error as Error).message} />
      ) : (
        <Box sx={{ display: 'grid', gap: 3, alignItems: 'start', gridTemplateColumns: { xs: '1fr', lg: '280px minmax(0, 1fr)' } }}>
          <Box sx={{ position: { lg: 'sticky' }, top: { lg: 0 }, maxHeight: { lg: 'calc(100dvh - 240px)' }, overflowY: 'auto', pr: 0.5 }}>
            {items.length ? <ItemTree items={items} current={id ?? null} /> : <Empty title="No items in the catalogue yet." />}
          </Box>
          <Box sx={{ minWidth: 0 }}>{id ? <ItemView key={id} id={id} /> : null}</Box>
        </Box>
      )}
    </Box>
  )
}
