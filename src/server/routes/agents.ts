import { HttpError, type Router } from '../http.ts'
import { metaGet, metaSet } from '../store/db.ts'
import { AGENTS, getAgent } from '../agents/choice.ts'
import { AgentFailed, AgentMissing, attemptsText, runAgent } from '../agents/run.ts'
import { invalidate, log, task } from '../work.ts'
import type { AgentId } from '../../shared/types.ts'

export type AgentCheck = { agent: AgentId; ok: boolean; reply: string; model: string; ranOn: AgentId; durationMs: number; at: string; detail?: string }

export function agentRoutes(router: Router): void {
  router.get('/api/agents/checks', () => {
    const out: Record<string, AgentCheck | null> = {}
    for (const id of ['claude', 'codex'] as const) out[id] = JSON.parse(metaGet(`agent_check:${id}`) ?? 'null')
    return out
  })

  router.post('/api/agents/check', async () => {
    const agent = getAgent()
    const label = AGENTS[agent].label
    return task(`Asking ${label} a short question`, async (bar) => {
      bar.label(`Waiting on ${label} (${AGENTS[agent].modelLabel})`)
      const at = new Date().toISOString()
      try {
        const result = await runAgent({
          agent,
          fallback: false,
          step: 'answering the check prompt',
          prompt: 'This is a connection check from the Claptrapedia workshop. In one short British-English sentence, say which game Hellfire the Maliwan SMG comes from. Do not use tools.',
        })
        const check: AgentCheck = { agent, ok: true, reply: result.text, model: result.model, ranOn: result.agent, durationMs: result.durationMs, at }
        metaSet(`agent_check:${agent}`, JSON.stringify(check))
        log({ level: 'success', action: 'agent', message: `${label} answered with ${result.model} in ${(result.durationMs / 1000).toFixed(1)}s: ${result.text}` })
        invalidate('agents')
        return check
      } catch (error) {
        const detail = error instanceof AgentFailed ? attemptsText(error.attempts) : (error as Error).stack
        const check: AgentCheck = { agent, ok: false, reply: (error as Error).message, model: AGENTS[agent].model, ranOn: agent, durationMs: 0, at, detail }
        metaSet(`agent_check:${agent}`, JSON.stringify(check))
        log({ level: 'error', action: 'agent', message: `${label} check failed. ${(error as Error).message}`, detail })
        invalidate('agents')
        throw new HttpError(error instanceof AgentMissing ? 409 : 502, (error as Error).message, detail)
      }
    })
  })
}
