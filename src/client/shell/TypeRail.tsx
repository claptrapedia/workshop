import { useState } from 'react'
import { Box, Collapse } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Bomb, ChevronRight, ChevronsDownUp, ChevronsUpDown, CircuitBoard, Factory, Flag, Gem, Map as MapIcon, MapPin, Shield, Skull, Sparkles, Swords, Users, Layers } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import { KEYS, get } from '../api.ts'
import { C, EASE, GROUP_HUE, MONO } from '../theme.ts'
import { Kicker, MonoButton, IconTile } from '../ui/kit.tsx'
import type { GroupNode } from '../../shared/types.ts'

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
  map: MapIcon,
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

export default function TypeRail() {
  const { data: groups = [] } = useQuery({ queryKey: KEYS.groups, queryFn: () => get<GroupNode[]>('/api/groups') })
  const [open, setOpen] = useState<Record<string, boolean>>({ weapon: true })
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const selected = params.get('group')
  const total = groups.reduce((sum, g) => sum + g.total, 0)
  const anyOpen = Object.values(open).some(Boolean)

  const pick = (key: string) => navigate(`/?group=${encodeURIComponent(key)}`)

  return (
    <Box component="aside" sx={{ display: { xs: 'none', lg: 'flex' }, height: '100%', width: 300, flexShrink: 0, flexDirection: 'column', borderRight: '1px solid rgba(35,41,52,0.6)', bgcolor: 'rgba(7,9,14,0.7)' }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.5)', px: 2, py: 2 }}>
        <Box>
          <Kicker>Item types</Kicker>
          <Box className="tnum" sx={{ mt: 0.5, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{total.toLocaleString('en-GB')} records</Box>
        </Box>
        <MonoButton sx={{ fontSize: 11, py: '4px' }} onClick={() => setOpen(anyOpen ? {} : Object.fromEntries(groups.map((g) => [g.key, true])))}>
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
          return (
            <Box key={node.key} sx={{ mb: '2px' }}>
              <Box
                component="button"
                aria-expanded={isOpen}
                onClick={() => {
                  if (kids.length) setOpen((m) => ({ ...m, [node.key]: !m[node.key] }))
                  pick(node.key)
                }}
                sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1.25, border: 0, borderRadius: '3.6px', px: 1, py: 1, textAlign: 'left', cursor: 'pointer', bgcolor: isOpen || selected === node.key ? 'rgba(255,255,255,0.055)' : 'transparent', '&:hover': { bgcolor: 'rgba(255,255,255,0.035)' } }}
              >
                <IconTile color={hue}>
                  <Icon />
                </IconTile>
                <Box component="span" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15, fontWeight: 600, color: C.foreground }}>{node.label}</Box>
                <Count node={node} />
                <ChevronRight size={14} color={C.mutedFg} style={{ flexShrink: 0, transition: 'transform .2s', transform: isOpen && kids.length ? 'rotate(90deg)' : 'none', opacity: kids.length ? 1 : 0.35 }} />
              </Box>
              <Collapse in={isOpen && kids.length > 0} timeout={240} easing={EASE}>
                <Box sx={{ ml: '22px', borderLeft: '1px solid rgba(35,41,52,0.6)', py: 0.5, pl: 1 }}>
                  {kids.map((kid) => (
                    <Box
                      key={kid.key}
                      component="button"
                      onClick={() => pick(kid.key)}
                      sx={{ display: 'flex', width: '100%', alignItems: 'center', gap: 1, border: 0, borderRadius: '3.6px', px: 1, py: 0.75, textAlign: 'left', cursor: 'pointer', bgcolor: selected === kid.key ? 'rgba(255,255,255,0.05)' : 'transparent', '&:hover': { bgcolor: 'rgba(255,255,255,0.05)' }, '&:hover .kid-label': { color: C.foreground } }}
                    >
                      <Box component="span" sx={{ width: 4, height: 4, flexShrink: 0, borderRadius: '50%', bgcolor: hue }} />
                      <Box component="span" className="kid-label" sx={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 14, color: selected === kid.key ? C.foreground : C.mutedFg }}>{kid.label}</Box>
                      <Count node={kid} />
                    </Box>
                  ))}
                </Box>
              </Collapse>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}
