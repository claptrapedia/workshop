import { useState } from 'react'
import { Box, Menu } from '@mui/material'
import { Check, ChevronDown, Cpu } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { KEYS, post } from '../api.ts'
import { useAction, useWork } from '../work.tsx'
import { AGENT_ACCENT, C, MONO } from '../theme.ts'
import { Kicker } from '../ui/kit.tsx'
import type { AgentId } from '../../shared/types.ts'

const NAV = [
  { to: '/', label: 'Library' },
  { to: '/sources', label: 'Sources' },
  { to: '/catalogue', label: 'Catalogue' },
  { to: '/preview', label: 'Preview' },
  { to: '/queue', label: 'Queue' },
  { to: '/log', label: 'Log' },
  { to: '/settings', label: 'Settings' },
]

export const AGENT_INFO: Record<AgentId, { name: string; model: string; effort: string; cli: string; role: string }> = {
  claude: { name: 'Claude Code', model: 'Sonnet 5.5', effort: 'medium', cli: 'claude -p', role: 'Default' },
  codex: { name: 'Codex', model: 'GPT 6.2 Sol', effort: 'medium', cli: 'codex exec', role: 'Reserve' },
}

function active(pathname: string, to: string): boolean {
  if (to === '/') return pathname === '/' || pathname.startsWith('/items')
  return pathname.startsWith(to)
}

export function Logo() {
  return (
    <Box component={Link} to="/" sx={{ display: 'flex', flexShrink: 0, alignItems: 'center', gap: 1.5 }}>
      <Box component="span" className="ion-glow" sx={{ position: 'relative', display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: '3.6px', border: '1px solid rgba(0,240,255,0.45)', bgcolor: 'rgba(0,240,255,0.1)' }}>
        <Box component="span" sx={{ fontSize: 19, fontWeight: 900, lineHeight: 1, color: C.primary }}>C</Box>
        <Box component="span" sx={{ position: 'absolute', bottom: '-3px', right: '-3px', width: 6, height: 6, bgcolor: C.signal }} />
      </Box>
      <Box component="span" sx={{ display: { xs: 'none', sm: 'block' }, lineHeight: 1 }}>
        <Box component="span" sx={{ display: 'block', fontSize: 15, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.2em', color: C.foreground }}>Claptrapedia</Box>
        <Box component="span" sx={{ mt: 0.5, display: 'block', fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.32em', color: C.mutedFg }}>Workshop</Box>
      </Box>
    </Box>
  )
}

function AgentSwitch() {
  const { state } = useWork()
  const act = useAction()
  const qc = useQueryClient()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const selected = state?.agent ?? 'claude'
  const info = AGENT_INFO[selected]
  const accent = AGENT_ACCENT[selected]!

  const choose = async (agent: AgentId) => {
    setAnchor(null)
    if (agent === selected) return
    await act(() => post('/api/agent', { agent }))
    void qc.invalidateQueries({ queryKey: KEYS.state })
  }

  return (
    <>
      <Box
        component="button"
        aria-label="Switch primary agent"
        onClick={(e) => setAnchor(e.currentTarget as HTMLElement)}
        sx={{ display: 'flex', alignItems: 'center', gap: 1.25, borderRadius: '3.6px', border: `1px solid ${C.border}`, bgcolor: 'rgba(17,21,29,0.7)', px: 1.25, py: 0.75, textAlign: 'left', cursor: 'pointer', transition: 'border-color .15s, background-color .15s', '&:hover': { borderColor: 'rgba(0,240,255,0.4)', bgcolor: C.card } }}
      >
        <Box component="span" sx={{ display: 'grid', placeItems: 'center', width: 24, height: 24, borderRadius: '3.6px', border: `1px solid ${accent}66`, bgcolor: `${accent}1f`, color: accent }}>
          <Cpu size={14} />
        </Box>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'block' }, lineHeight: 1.25 }}>
          <Box component="span" sx={{ display: 'block', fontSize: 14, fontWeight: 600, color: C.foreground }}>{info.name}</Box>
          <Box component="span" sx={{ display: 'block', fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.16em', color: C.mutedFg }}>
            {info.model} · {info.effort}
          </Box>
        </Box>
        <ChevronDown size={14} color={C.mutedFg} style={{ transition: 'transform .2s', transform: anchor ? 'rotate(180deg)' : 'none' }} />
      </Box>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ paper: { sx: { width: 300, mt: 0.5 } }, list: { sx: { py: 0.5 } } }}>
        <Kicker sx={{ px: 1.5, py: 1 }}>Primary agent · remembered</Kicker>
        <Box sx={{ height: '1px', bgcolor: C.border, my: 0.5 }} />
        {(Object.keys(AGENT_INFO) as AgentId[]).map((id) => {
          const a = AGENT_INFO[id]
          const hue = AGENT_ACCENT[id]!
          return (
            <Box key={id} component="button" onClick={() => void choose(id)} sx={{ display: 'flex', width: '100%', alignItems: 'flex-start', gap: 1.5, border: 0, bgcolor: 'transparent', px: 1.5, py: 1.25, textAlign: 'left', cursor: 'pointer', '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' } }}>
              <Box component="span" sx={{ mt: '2px', display: 'grid', placeItems: 'center', width: 28, height: 28, flexShrink: 0, borderRadius: '3.6px', border: `1px solid ${hue}66`, bgcolor: `${hue}1f`, color: hue }}>
                <Cpu size={14} />
              </Box>
              <Box component="span" sx={{ minWidth: 0, flex: 1 }}>
                <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Box component="span" sx={{ fontSize: 15, fontWeight: 600, color: C.foreground }}>{a.name}</Box>
                  <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.16em', color: hue }}>{a.role}</Box>
                </Box>
                <Box component="span" sx={{ mt: 0.25, display: 'block', fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>
                  {a.model} · {a.effort} · {a.cli}
                </Box>
              </Box>
              {id === selected && <Check size={14} color={C.primary} style={{ marginTop: 4 }} />}
            </Box>
          )
        })}
        <Box sx={{ height: '1px', bgcolor: C.border, my: 0.5 }} />
        <Box sx={{ px: 1.5, py: 1, fontSize: 13, lineHeight: 1.6, color: C.mutedFg }}>A failed call tries the other CLI once for that step.</Box>
      </Menu>
    </>
  )
}

export default function AppHeader({ ready }: { ready: boolean }) {
  const { pathname } = useLocation()
  return (
    <Box component="header" sx={{ position: 'relative', zIndex: 40, flexShrink: 0, borderBottom: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(9,11,17,0.85)', backdropFilter: 'blur(12px)' }}>
      <Box className="rule-rainbow" sx={{ pointerEvents: 'none', position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, opacity: 0.7 }} />
      <Box sx={{ display: 'flex', height: 64, width: '100%', alignItems: 'center', gap: { xs: 1.5, md: 2 }, px: { xs: 2.5, md: 4, xl: 5 } }}>
        <Logo />
        <Box component="span" sx={{ mx: 0.5, display: { xs: 'none', sm: 'block' }, height: 32, width: '1px', bgcolor: 'rgba(35,41,52,0.7)' }} />
        <Box component="nav" sx={{ display: 'flex', minWidth: 0, flex: 1, alignItems: 'center', gap: 0.5, overflowX: 'auto', py: 0.5 }}>
          {ready &&
            NAV.map((item) => {
              const on = active(pathname, item.to)
              return (
                <Box
                  key={item.to}
                  component={Link}
                  to={item.to}
                  sx={{
                    flexShrink: 0,
                    borderRadius: '3.6px',
                    border: '1px solid',
                    px: 1.5,
                    py: 0.75,
                    fontFamily: MONO,
                    fontSize: 13,
                    textTransform: 'uppercase',
                    letterSpacing: '0.14em',
                    transition: 'color .15s, border-color .15s',
                    ...(on
                      ? { borderColor: 'rgba(0,240,255,0.45)', bgcolor: 'rgba(0,240,255,0.1)', color: C.primary }
                      : { borderColor: 'transparent', color: C.mutedFg, '&:hover': { borderColor: 'rgba(35,41,52,0.7)', color: C.foreground } }),
                  }}
                >
                  {item.label}
                </Box>
              )
            })}
        </Box>
        <Box sx={{ display: { xs: 'none', lg: 'flex' }, flexShrink: 0, alignItems: 'center', gap: 1, borderRadius: '3.6px', border: `1px solid ${C.border}`, bgcolor: 'rgba(17,21,29,0.6)', px: 1.25, py: 0.75 }}>
          <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: C.orange }} />
          <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: C.foreground }}>Borderlands 1</Box>
          <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.14em', color: C.mutedFg }}>Enhanced</Box>
        </Box>
        {ready && <AgentSwitch />}
      </Box>
    </Box>
  )
}
