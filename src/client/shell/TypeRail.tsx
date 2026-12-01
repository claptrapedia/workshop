import { usePersisted } from '../persist.ts'
import { Box, Collapse } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Bomb, ChevronRight, ChevronsDownUp, ChevronsUpDown, CircuitBoard, Factory, Flag, Gem, MapPin, Shield, Skull, Sparkles, Swords, Users, Layers } from 'lucide-react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { KEYS, get } from '../api.ts'
import { C, EASE, GROUP_HUE, MONO, STATUS, STATUS_LABEL } from '../theme.ts'
import { Kicker, MonoButton, IconTile } from '../ui/kit.tsx'
import type { GroupNode } from '../../shared/types.ts'
import { anyOpen as anyTreeOpen, collapseStep, expandAll as openAll } from '../ui/tree-collapse.ts'

export const GROUP_ICON: Record<string, typeof Swords> = {
  weapon: Swords,
  shield: Shield,
  'grenade-mod': Bomb,
  'class-mod': CircuitBoard,
  artifact: Gem,
  enemy: Skull,
  character: Users,
  location: MapPin,
  mission: Flag,
  skill: Sparkles,
  manufacturer: Factory,
  other: Layers,
}

function Count({ node }: { node: GroupNode }) {
  return (
    <Box component="span" sx={{ display: 'flex', flexShrink: 0, alignItems: 'center', gap: 0.75 }}>
      {node.attention > 0 && <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: C.amber, boxShadow: '0 0 6px rgba(255,212,0,0.8)' }} />}
      <Box component="span" className="tnum" sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{node.total}</Box>
    </Box>
  )
}

/** The rows of a leaf group: one line each, coloured by status, linking to the item. */
function ItemList({ items, hue, current, onPick }: { items: NonNullable<GroupNode['items']>; hue: string; current: string | null; onPick: (id: string) => void }) {
  return (
    <Box sx={{ ml: '13px', borderLeft: '1px solid rgba(35,41,52,0.5)', py: 0.25, pl: 0.75 }}>
      {items.map((it) => {
        const on = current === it.id
        return (
          <Box
            key={it.id}
            component="button"
            title={`${it.name} · ${STATUS_LABEL[it.status] ?? it.status}`}
            onClick={() => onPick(it.id)}
            sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, borderRadius: '3.6px', px: 1, py: '5px', textAlign: 'left', cursor: 'pointer', bgcolor: on ? 'rgba(255,255,255,0.06)' : 'transparent', boxShadow: on ? `inset 2px 0 0 ${hue}` : 'none', '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' }, '&:hover .item-label': { color: C.foreground } }}
          >
            <Box component="span" sx={{ width: 5, height: 5, flexShrink: 0, borderRadius: '50%', bgcolor: STATUS[it.status] ?? STATUS.not_started, opacity: it.status === 'not_started' ? 0.45 : 1 }} />
            <Box component="span" className="item-label" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, color: on ? C.foreground : 'rgba(159,171,188,0.85)' }}>{it.name}</Box>
          </Box>
        )
      })}
    </Box>
  )
}

function Chevron({ open, enabled }: { open: boolean; enabled: boolean }) {
  return <ChevronRight size={14} color={C.mutedFg} style={{ flexShrink: 0, transition: 'transform .2s', transform: open && enabled ? 'rotate(90deg)' : 'none', opacity: enabled ? 1 : 0.35 }} />
}

export default function TypeRail() {
  const { data: groups = [] } = useQuery({ queryKey: KEYS.groups, queryFn: () => get<GroupNode[]>('/api/groups') })
  const [open, setOpen] = usePersisted<Record<string, boolean>>('rail.open', {})
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const selected = location.pathname === '/' ? params.get('group') : null
  const current = location.pathname.startsWith('/items/') ? decodeURIComponent(location.pathname.slice('/items/'.length)) : null
  const total = groups.reduce((sum, g) => sum + g.total, 0)
  const anyOpen = anyTreeOpen(groups, (key) => !!open[key])

  const pick = (key: string) => navigate(`/?group=${encodeURIComponent(key)}`)
  const pickItem = (id: string) => navigate(`/items/${encodeURIComponent(id)}`)
  const toggle = (key: string) => setOpen((m) => ({ ...m, [key]: !m[key] }))
  const expandAll = () => setOpen(openAll(groups))
  const collapse = () => setOpen((m) => collapseStep(m, groups, (k) => !!m[k]))

  return (
    <Box component="aside" sx={{ display: { xs: 'none', lg: 'flex' }, height: '100%', width: 300, flexShrink: 0, flexDirection: 'column', borderRight: '1px solid rgba(35,41,52,0.6)', bgcolor: 'rgba(7,9,14,0.7)' }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.5)', px: 2, py: 2 }}>
        <Box>
          <Kicker>Item types</Kicker>
          <Box className="tnum" sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{total.toLocaleString('en-GB')} records</Box>
        </Box>
        <MonoButton sx={{ fontSize: 11, py: '4px' }} onClick={() => (anyOpen ? collapse() : expandAll())} title={anyOpen ? 'Closes the deepest open level; click again for the next level up' : 'Opens every type and subtype'}>
          {anyOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
          {anyOpen ? 'Collapse' : 'Expand'}
        </MonoButton>
      </Box>
      <Box sx={{ minHeight: 0, flex: 1, overflowY: 'auto', px: 1, py: 1.5 }}>
        {groups.map((node) => {
          const hue = GROUP_HUE[node.group] ?? C.primary
          const Icon = GROUP_ICON[node.group] ?? Swords
          const isOpen = !!open[node.key]
          const kids = node.children
          const expandable = kids.length > 0 || (node.items?.length ?? 0) > 0
          return (
            <Box key={node.key} sx={{ mb: '2px' }}>
              <Box
                component="button"
                aria-expanded={isOpen}
                onClick={() => {
                  if (expandable) toggle(node.key)
                  pick(node.key)
                }}
                sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1.25, border: 0, borderRadius: '3.6px', px: 1, py: 1, textAlign: 'left', cursor: 'pointer', bgcolor: isOpen || selected === node.key ? 'rgba(255,255,255,0.055)' : 'transparent', '&:hover': { bgcolor: 'rgba(255,255,255,0.035)' } }}
              >
                <IconTile color={hue}>
                  <Icon />
                </IconTile>
                <Box component="span" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15, fontWeight: 600, color: C.foreground }}>{node.label}</Box>
                <Count node={node} />
                <Chevron open={isOpen} enabled={expandable} />
              </Box>
              <Collapse in={isOpen && expandable} timeout={240} easing={EASE} unmountOnExit>
                {kids.length > 0 ? (
                  <Box sx={{ ml: '22px', borderLeft: '1px solid rgba(35,41,52,0.6)', py: 0.5, pl: 1 }}>
                    {kids.map((kid) => {
                      const kidOpen = !!open[kid.key]
                      const kidItems = kid.items ?? []
                      return (
                        <Box key={kid.key}>
                          <Box
                            component="button"
                            aria-expanded={kidOpen}
                            onClick={() => {
                              if (kidItems.length) toggle(kid.key)
                              pick(kid.key)
                            }}
                            sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, borderRadius: '3.6px', px: 1, py: 0.75, textAlign: 'left', cursor: 'pointer', bgcolor: selected === kid.key ? 'rgba(255,255,255,0.05)' : 'transparent', '&:hover': { bgcolor: 'rgba(255,255,255,0.05)' }, '&:hover .kid-label': { color: C.foreground } }}
                          >
                            <Box component="span" sx={{ width: 4, height: 4, flexShrink: 0, borderRadius: '50%', bgcolor: hue }} />
                            <Box component="span" className="kid-label" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, color: selected === kid.key || kidOpen ? C.foreground : C.mutedFg }}>{kid.label}</Box>
                            <Count node={kid} />
                            <Chevron open={kidOpen} enabled={kidItems.length > 0} />
                          </Box>
                          <Collapse in={kidOpen && kidItems.length > 0} timeout={200} easing={EASE} unmountOnExit>
                            <ItemList items={kidItems} hue={hue} current={current} onPick={pickItem} />
                          </Collapse>
                        </Box>
                      )
                    })}
                  </Box>
                ) : (
                  <Box sx={{ ml: '9px' }}>
                    <ItemList items={node.items ?? []} hue={hue} current={current} onPick={pickItem} />
                  </Box>
                )}
              </Collapse>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}
