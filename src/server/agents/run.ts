import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { paths } from '../config.ts'
import { AGENTS, getAgent, otherAgent } from './choice.ts'
import { log } from '../work.ts'
import type { AgentId } from '../../shared/types.ts'

/**
 * The app does not call the Anthropic or OpenAI APIs. It shells out to the CLIs that are
 * installed and logged in here: `claude -p --output-format json` and `codex exec`.
 */

export const HANG_MS = Number(process.env.WORKSHOP_HANG_MS ?? 5 * 60 * 1000)

export type AgentCall = {
  prompt: string
  /** What the call is for, in plain language, for the bar and the log: "writing the Hellfire draft". */
  step: string
  candidateId?: string | null
  /** Web search and fetch for finding pages. Off for writing prose. */
  web?: boolean
  /** Prose once the facts are decided may run at a lower effort on the same agent. */
  effort?: 'low' | 'medium'
  /** Force one agent; otherwise the header choice. */
  agent?: AgentId
  /** Try the other CLI once when this one fails or hangs. */
  fallback?: boolean
  /** Image files the agent must look at. Codex attaches them; Claude Code opens them with Read. */
  images?: string[]
}

export type AgentResult = {
  agent: AgentId
  model: string
  text: string
  durationMs: number
  attempts: AttemptReport[]
}

export type AttemptReport = {
  agent: AgentId
  command: string
  model: string
  exitCode: number | null
  stdout: string
  stderr: string
  error: string | null
  hung: boolean
}

export class AgentMissing extends Error {}

export class AgentFailed extends Error {
  attempts: AttemptReport[]
  constructor(message: string, attempts: AttemptReport[]) {
    super(message)
    this.attempts = attempts
  }
}

/** The full output of every attempt, for Needs attention and activity.jsonl. Never trimmed. */
export function attemptsText(attempts: AttemptReport[]): string {
  return attempts
    .map((a, i) =>
      [
        i ? `--- ${AGENTS[a.agent].label} fallback ---` : `--- ${AGENTS[a.agent].label} ---`,
        `$ ${a.command}`,
        `model: ${a.model}`,
        a.hung ? `no output for ${Math.round(HANG_MS / 1000)} seconds; the call was stopped as hung` : '',
        a.error ? `error: ${a.error}` : '',
        `exit code: ${a.exitCode ?? 'none'}`,
        'stdout:',
        a.stdout || '(empty)',
        'stderr:',
        a.stderr || '(empty)',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n')
}

export function cliPath(agent: AgentId): string | null {
  const bin = agent === 'claude' ? 'claude' : 'codex'
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue
    const full = path.join(dir, bin)
    try {
      fs.accessSync(full, fs.constants.X_OK)
      return full
    } catch {
      /* next */
    }
  }
  return null
}

/** Models a CLI says it offers. Codex keeps a cache; Claude Code takes aliases. */
export function listedModels(agent: AgentId): string[] {
  if (agent === 'claude') return ['claude-sonnet-5-5', 'sonnet', 'claude-opus-5-5', 'opus', 'claude-haiku-5-5', 'haiku']
  try {
    const cache = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.codex/models_cache.json'), 'utf8')) as { models?: { slug?: string; id?: string }[] }
    return (cache.models ?? []).map((m) => m.slug ?? m.id ?? '').filter(Boolean)
  } catch {
    return []
  }
}

/** The medium Sonnet or medium GPT model a CLI does offer, when it rejected the configured name. */
export function substituteModel(agent: AgentId): string | null {
  const models = listedModels(agent)
  if (agent === 'claude') return 'sonnet'
  return models.find((m) => /sol/.test(m) && m !== AGENTS.codex.model) ?? models.find((m) => /^gpt-/.test(m) && m !== AGENTS.codex.model) ?? null
}

function modelRejected(text: string): boolean {
  return /model.{0,80}(not (found|available|supported|exist)|invalid|unknown|does not exist|is not available|unsupported)|(unknown|invalid|unsupported) model/i.test(text)
}

export function launch(agent: AgentId, model: string, opts: { web?: boolean; effort?: string; cwd: string; outFile: string; images?: string[] }): { command: string; args: string[] } {
  const effort = opts.effort ?? 'medium'
  const images = opts.images ?? []
  if (agent === 'claude') {
    const args = ['-p', '--output-format', 'json', '--model', model, '--effort', effort, '--no-session-persistence', '--strict-mcp-config']
    if (opts.web) args.push('--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch', 'WebFetch')
    else if (images.length) {
      args.push('--tools', 'Read', '--allowedTools', 'Read')
      for (const dir of new Set(images.map((i) => path.dirname(i)))) args.push('--add-dir', dir)
    } else args.push('--tools', '')
    return { command: 'claude', args }
  }
  const args = ['exec', '--skip-git-repo-check', '--ephemeral', ...images.flatMap((i) => ['-i', i]), '-m', model, '-c', `model_reasoning_effort=${effort}`, '-s', 'read-only', '-C', opts.cwd, '-o', opts.outFile]
  if (opts.web) args.push('-c', 'web_search=live')
  args.push('-')
  return { command: 'codex', args }
}

function quote(arg: string): string {
  return /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, "'\\''")}'`
}

type Raw = { exitCode: number | null; stdout: string; stderr: string; hung: boolean; error: string | null }

function exec(command: string, args: string[], input: string, cwd: string): Promise<Raw> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let hung = false
    let settled = false
    const child = spawn(command, args, { cwd, env: { ...process.env, NO_COLOR: '1' }, stdio: ['pipe', 'pipe', 'pipe'] })
    let timer = setTimeout(onHang, HANG_MS)
    function onHang() {
      hung = true
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 5000).unref()
    }
    const bump = () => {
      clearTimeout(timer)
      timer = setTimeout(onHang, HANG_MS)
    }
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8')
      bump()
    })
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8')
      bump()
    })
    const finish = (raw: Raw) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(raw)
    }
    child.on('error', (error) => finish({ exitCode: null, stdout, stderr, hung, error: error.message }))
    child.on('close', (code) => finish({ exitCode: code, stdout, stderr, hung, error: null }))
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

type Parsed = { ok: boolean; text: string; model: string; problem: string | null }

function parseClaude(raw: Raw, requested: string): Parsed {
  try {
    const data = JSON.parse(raw.stdout.trim().split('\n').filter(Boolean).pop() ?? '') as { result?: string; is_error?: boolean; subtype?: string; modelUsage?: Record<string, unknown>; model?: string }
    const used = data.modelUsage ? Object.keys(data.modelUsage) : []
    const model = used.includes(requested) ? requested : (used[0] ?? data.model ?? requested)
    if (data.is_error || data.subtype !== 'success') return { ok: false, text: data.result ?? '', model, problem: `Claude Code returned ${data.subtype ?? 'an error'}: ${data.result ?? ''}` }
    return { ok: true, text: String(data.result ?? ''), model, problem: null }
  } catch {
    return { ok: false, text: '', model: requested, problem: 'Claude Code did not print the JSON result.' }
  }
}

function parseCodex(raw: Raw, requested: string, outFile: string): Parsed {
  const model = /^model:\s*(\S+)/m.exec(raw.stderr)?.[1] ?? /^model:\s*(\S+)/m.exec(raw.stdout)?.[1] ?? requested
  let text = ''
  try {
    text = fs.readFileSync(outFile, 'utf8')
  } catch {
    text = ''
  }
  if (raw.exitCode !== 0) return { ok: false, text, model, problem: `Codex exited with ${raw.exitCode}.` }
  if (!text.trim()) return { ok: false, text, model, problem: 'Codex returned no final message.' }
  return { ok: true, text, model, problem: null }
}

async function attempt(agent: AgentId, call: AgentCall, model: string): Promise<{ report: AttemptReport; parsed: Parsed | null }> {
  const cwd = path.join(paths().tmp, 'agent')
  fs.mkdirSync(cwd, { recursive: true })
  const outFile = path.join(cwd, `codex-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`)
  const { command, args } = launch(agent, model, { web: call.web, effort: call.effort, cwd, outFile, images: call.images })
  const prompt = call.images?.length
    ? `${agent === 'claude' ? `First open ${call.images.length > 1 ? 'these image files' : 'this image file'} with the Read tool: ${call.images.join(', ')}` : `The attached image${call.images.length > 1 ? 's are' : ' is'}: ${call.images.map((i) => path.basename(i)).join(', ')}`}\n\n${call.prompt}`
    : call.prompt
  const raw = await exec(command, args, prompt, cwd)
  const report: AttemptReport = {
    agent,
    command: `${command} ${args.map(quote).join(' ')}`,
    model,
    exitCode: raw.exitCode,
    stdout: raw.stdout,
    stderr: raw.stderr,
    error: raw.error,
    hung: raw.hung,
  }
  if (raw.error || raw.hung) return { report, parsed: null }
  const parsed = agent === 'claude' ? parseClaude(raw, model) : parseCodex(raw, model, outFile)
  fs.rmSync(outFile, { force: true })
  report.model = parsed.model
  if (!parsed.ok) report.error = parsed.problem
  return { report, parsed }
}

/** One agent, with a substitute model when the CLI rejects the configured name. */
async function tryAgent(agent: AgentId, call: AgentCall, attempts: AttemptReport[]): Promise<AgentResult | null> {
  const started = Date.now()
  const first = await attempt(agent, call, AGENTS[agent].model)
  attempts.push(first.report)
  if (first.parsed?.ok) return { agent, model: first.parsed.model, text: first.parsed.text.trim(), durationMs: Date.now() - started, attempts }
  const all = `${first.report.stdout}\n${first.report.stderr}\n${first.report.error ?? ''}`
  if (!first.report.hung && modelRejected(all)) {
    const sub = substituteModel(agent)
    log({
      level: 'warning',
      action: 'agent',
      candidate_id: call.candidateId ?? null,
      message: `${AGENTS[agent].label} rejected the model ${AGENTS[agent].model}. Using ${sub ?? 'its default'} instead.`,
      detail: `${all}\n\nModels ${AGENTS[agent].label} lists: ${listedModels(agent).join(', ') || '(none listed)'}`,
    })
    if (sub) {
      const second = await attempt(agent, call, sub)
      attempts.push(second.report)
      if (second.parsed?.ok) return { agent, model: second.parsed.model, text: second.parsed.text.trim(), durationMs: Date.now() - started, attempts }
    }
  }
  return null
}

/**
 * Sends one prompt. A failed call, or one with no output for five minutes, tries the
 * other CLI once for that step. Both failing throws AgentFailed with every output in full.
 * The selected CLI missing throws AgentMissing, which stops a run.
 */
export async function runAgent(call: AgentCall): Promise<AgentResult> {
  const primary = call.agent ?? getAgent()
  if (!cliPath(primary)) throw new AgentMissing(`The selected CLI, ${AGENTS[primary].label} (${primary === 'claude' ? 'claude' : 'codex'}), is not installed or not on PATH.`)
  const attempts: AttemptReport[] = []
  const first = await tryAgent(primary, call, attempts)
  if (first) return first
  if (call.fallback === false) throw new AgentFailed(`${AGENTS[primary].label} failed while ${call.step}.`, attempts)
  const reserve = otherAgent(primary)
  const last = attempts[attempts.length - 1]!
  log({
    level: 'warning',
    action: 'agent',
    candidate_id: call.candidateId ?? null,
    message: `${AGENTS[primary].label} ${last.hung ? 'hung' : 'failed'} while ${call.step}. Trying ${AGENTS[reserve].label} once.`,
    detail: attemptsText(attempts),
  })
  if (cliPath(reserve)) {
    const second = await tryAgent(reserve, call, attempts)
    if (second) return second
  }
  throw new AgentFailed(`Both agents failed while ${call.step}.`, attempts)
}

/** Pulls the JSON object out of an agent reply. The reply may wrap it in a code fence. */
export function parseJsonReply<T>(text: string): T {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const body = (fenced ? fenced[1]! : text).trim()
  try {
    return JSON.parse(body) as T
  } catch {
    const start = body.search(/[[{]/)
    const end = Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'))
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1)) as T
    throw new Error(`The agent reply was not JSON: ${text.slice(0, 400)}`)
  }
}

/**
 * A call whose reply must be JSON of a known shape. A reply that does not parse or does not
 * validate counts as a failed call, so the other CLI tries once.
 */
export async function runAgentJson<T>(call: AgentCall, validate: (value: unknown) => T): Promise<AgentResult & { value: T }> {
  const primary = call.agent ?? getAgent()
  const attempts: AttemptReport[] = []
  for (const agent of call.fallback === false ? [primary] : [primary, otherAgent(primary)]) {
    try {
      const result = await runAgent({ ...call, agent, fallback: false })
      attempts.push(...result.attempts)
      try {
        const value = validate(parseJsonReply(result.text))
        return { ...result, attempts, value }
      } catch (error) {
        const last = result.attempts[result.attempts.length - 1]
        if (last) last.error = `The reply was not usable JSON: ${(error as Error).message}`
        if (agent === primary && call.fallback !== false) {
          log({ level: 'warning', action: 'agent', candidate_id: call.candidateId ?? null, message: `${AGENTS[agent].label} replied while ${call.step}, but not with usable JSON. Trying ${AGENTS[otherAgent(agent)].label} once.`, detail: result.text })
        }
      }
    } catch (error) {
      if (error instanceof AgentMissing && agent === primary) throw error
      if (error instanceof AgentFailed) attempts.push(...error.attempts)
      else if (!(error instanceof AgentMissing)) throw error
      if (agent === primary && call.fallback !== false) {
        const last = attempts[attempts.length - 1]
        log({ level: 'warning', action: 'agent', candidate_id: call.candidateId ?? null, message: `${AGENTS[agent].label} ${last?.hung ? 'hung' : 'failed'} while ${call.step}. Trying ${AGENTS[otherAgent(agent)].label} once.`, detail: attemptsText(attempts) })
      }
    }
  }
  throw new AgentFailed(call.fallback === false ? `${AGENTS[primary].label} failed while ${call.step}.` : `Both agents failed while ${call.step}.`, attempts)
}
