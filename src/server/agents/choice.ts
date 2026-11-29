import { settingGet, settingSet } from '../store/db.ts'
import type { AgentId } from '../../shared/types.ts'

/** The header switch. Claude Code is the default; Codex is the reserve. The choice is remembered. */

export const AGENTS: Record<AgentId, { label: string; model: string; modelLabel: string; effort: string }> = {
  claude: { label: 'Claude Code', model: 'claude-sonnet-5-5', modelLabel: 'Sonnet 5.5', effort: 'medium' },
  codex: { label: 'Codex', model: 'gpt-6.2-sol', modelLabel: 'GPT 6.2 Sol', effort: 'medium' },
}

export function getAgent(): AgentId {
  try {
    const value = settingGet('agent')
    return value === 'codex' ? 'codex' : 'claude'
  } catch {
    return 'claude'
  }
}

export function setAgent(value: string): AgentId {
  if (value !== 'claude' && value !== 'codex') throw new Error('The agent is Claude Code or Codex.')
  settingSet('agent', value)
  return value
}

export function otherAgent(agent: AgentId): AgentId {
  return agent === 'claude' ? 'codex' : 'claude'
}
