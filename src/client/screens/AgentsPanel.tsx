import { Box, Button } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Cpu, Send } from 'lucide-react'
import { KEYS, get, post } from '../api.ts'
import { useAction, useWork } from '../work.tsx'
import { AGENT_ACCENT, C, MONO } from '../theme.ts'
import { Chip, Kicker, OutputBlock, Panel } from '../ui/kit.tsx'
import { AGENT_INFO } from '../shell/AppHeader.tsx'
import type { AgentId } from '../../shared/types.ts'

type Check = { agent: AgentId; ok: boolean; reply: string; model: string; ranOn: AgentId; durationMs: number; at: string; detail?: string }

/** Sends one short prompt to the selected CLI and shows the reply and the model that ran. */
export function AgentsPanel() {
  const { state, report } = useWork()
  const act = useAction()
  const { data: checks } = useQuery({ queryKey: KEYS.agents, queryFn: () => get<Record<AgentId, Check | null>>('/api/agents/checks') })
  const selected = state?.agent ?? 'claude'
  return (
    <Panel title="Agents" kicker="the local CLIs · no API keys" accent={AGENT_ACCENT[selected]} actions={
      <Button variant="outlined" startIcon={<Send />} onClick={() => void act(() => post('/api/agents/check'))}>
        Ask {AGENT_INFO[selected].name}
      </Button>
    }>
      <Box component="p" sx={{ m: 0, mb: 2, fontSize: 14.5, lineHeight: 1.6, color: C.mutedFg }}>
        Sends a short prompt to the agent chosen in the header and shows the reply and the model that ran. Switch the header to check the other one.
      </Box>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { md: '1fr 1fr' } }}>
        {(['claude', 'codex'] as const).map((id) => {
          const check = checks?.[id]
          const hue = AGENT_ACCENT[id]!
          return (
            <Box key={id} sx={{ borderRadius: '3.6px', border: `1px solid ${id === selected ? `${hue}66` : 'rgba(35,41,52,0.7)'}`, bgcolor: 'rgba(0,0,0,0.25)', p: 1.75 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box component="span" sx={{ display: 'grid', placeItems: 'center', width: 28, height: 28, borderRadius: '3.6px', border: `1px solid ${hue}66`, bgcolor: `${hue}1f`, color: hue }}><Cpu size={14} /></Box>
                <Box sx={{ flex: 1 }}>
                  <Box sx={{ fontSize: 15, fontWeight: 600 }}>{AGENT_INFO[id].name}</Box>
                  <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{AGENT_INFO[id].cli} · {AGENT_INFO[id].model} · {AGENT_INFO[id].effort}</Box>
                </Box>
                {check ? <Chip tone={check.ok ? 'signal' : 'danger'}>{check.ok ? 'answered' : 'failed'}</Chip> : <Chip>not checked</Chip>}
              </Box>
              {check && (
                <Box sx={{ mt: 1.5 }}>
                  <Kicker>reply</Kicker>
                  <Box sx={{ mt: 0.5, fontSize: 15, lineHeight: 1.6, color: check.ok ? C.foreground : C.danger }}>{check.reply}</Box>
                  <Box sx={{ mt: 1, fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>
                    model that ran · {check.model} · {(check.durationMs / 1000).toFixed(1)}s · {new Date(check.at).toLocaleString('en-GB')}
                  </Box>
                  {check.detail && <OutputBlock label="cli output" text={check.detail} maxHeight={220} onCopy={() => report('success', 'CLI output copied.')} sx={{ mt: 1 }} />}
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
    </Panel>
  )
}
