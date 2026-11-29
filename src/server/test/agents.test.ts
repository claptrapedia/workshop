import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, beforeEach, describe, test } from 'node:test'
import { tempStore } from './helpers.ts'

/**
 * The agent runner against stub CLIs on PATH. Each stub reads FAKE_<CLI> to decide
 * whether to answer, fail, hang or reject the model name. The live CLIs are checked from
 * the Settings screen; these tests cover the rules around them.
 */

const store = tempStore('agents')
const bin = path.join(store, 'bin')
fs.mkdirSync(bin, { recursive: true })
process.env.WORKSHOP_HANG_MS = '2000'
process.env.PATH = `${bin}:/usr/bin:/bin`

const claudeStub = `#!/bin/sh
input=$(cat)
model=""
while [ $# -gt 0 ]; do if [ "$1" = "--model" ]; then model="$2"; fi; shift; done
case "$FAKE_CLAUDE" in
  ok) printf '{"type":"result","subtype":"success","is_error":false,"result":"claude says hi","modelUsage":{"%s":{}}}\\n' "$model" ;;
  fail) echo "boom from claude" >&2; exit 3 ;;
  hang) sleep 8 ;;
  reject) if [ "$model" = "sonnet" ]; then printf '{"type":"result","subtype":"success","is_error":false,"result":"substitute ok","modelUsage":{"claude-sonnet-x":{}}}\\n'; else echo "Error: model claude-sonnet-5-5 is not available" >&2; exit 1; fi ;;
esac
`
const codexStub = `#!/bin/sh
out=""
model=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; fi
  if [ "$1" = "-m" ]; then model="$2"; fi
  shift
done
cat > /dev/null
case "$FAKE_CODEX" in
  ok) echo "model: $model" >&2; printf 'codex says hi' > "$out" ;;
  fail) echo "codex broke" >&2; exit 2 ;;
  hang) sleep 8 ;;
esac
`
fs.writeFileSync(path.join(bin, 'claude'), claudeStub, { mode: 0o755 })
fs.writeFileSync(path.join(bin, 'codex'), codexStub, { mode: 0o755 })

const { runAgent, AgentFailed, AgentMissing, attemptsText, launch, parseJsonReply } = await import('../agents/run.ts')
const { getAgent, setAgent } = await import('../agents/choice.ts')
const { readActivity } = await import('../work.ts')
const { closeDb } = await import('../store/db.ts')

after(() => {
  closeDb()
  fs.rmSync(store, { recursive: true, force: true })
})

beforeEach(() => {
  setAgent('claude')
  process.env.FAKE_CLAUDE = 'ok'
  process.env.FAKE_CODEX = 'ok'
})

describe('the agent CLIs', () => {
  test('each CLI is asked for its model at medium effort through its own --model flag', () => {
    const claude = launch('claude', 'claude-sonnet-5-5', { cwd: '/tmp', outFile: '/tmp/x' })
    assert.equal(claude.command, 'claude')
    assert.deepEqual(claude.args.slice(0, 7), ['-p', '--output-format', 'json', '--model', 'claude-sonnet-5-5', '--effort', 'medium'])
    const codex = launch('codex', 'gpt-6.2-sol', { cwd: '/tmp', outFile: '/tmp/x', web: true })
    assert.equal(codex.command, 'codex')
    assert.equal(codex.args[0], 'exec')
    assert.ok(codex.args.includes('-m') && codex.args.includes('gpt-6.2-sol'))
    assert.ok(codex.args.includes('model_reasoning_effort=medium'))
    assert.ok(codex.args.includes('web_search=live'))
    const prose = launch('claude', 'claude-sonnet-5-5', { cwd: '/tmp', outFile: '/tmp/x', effort: 'low' })
    assert.ok(prose.args.includes('low'))
  })

  test('the selected agent answers and the model that ran is recorded', async () => {
    const result = await runAgent({ prompt: 'hi', step: 'saying hi' })
    assert.equal(result.agent, 'claude')
    assert.equal(result.model, 'claude-sonnet-5-5')
    assert.equal(result.text, 'claude says hi')
    setAgent('codex')
    const codex = await runAgent({ prompt: 'hi', step: 'saying hi' })
    assert.equal(codex.agent, 'codex')
    assert.equal(codex.model, 'gpt-6.2-sol')
    assert.equal(codex.text, 'codex says hi')
  })

  test('a failed call tries the other CLI once for that step', async () => {
    process.env.FAKE_CLAUDE = 'fail'
    const result = await runAgent({ prompt: 'hi', step: 'writing a draft' })
    assert.equal(result.agent, 'codex')
    assert.equal(result.attempts.length, 2)
    assert.ok(readActivity().some((l) => l.level === 'warning' && /Trying Codex once/.test(l.message)))
  })

  test('a call with no output for the hang limit is stopped and the other CLI tries once', async () => {
    process.env.FAKE_CLAUDE = 'hang'
    const result = await runAgent({ prompt: 'hi', step: 'finding pages' })
    assert.equal(result.agent, 'codex')
    assert.equal(result.attempts[0]!.hung, true)
  })

  test('both failing throws with the full output of each attempt', async () => {
    process.env.FAKE_CLAUDE = 'fail'
    process.env.FAKE_CODEX = 'fail'
    await assert.rejects(
      () => runAgent({ prompt: 'hi', step: 'writing a draft' }),
      (error: unknown) => {
        assert.ok(error instanceof AgentFailed)
        const text = attemptsText(error.attempts)
        assert.match(text, /boom from claude/)
        assert.match(text, /codex broke/)
        assert.match(text, /exit code: 3/)
        return true
      },
    )
  })

  test('a rejected model name is reported with the listed models and a substitute is used', async () => {
    process.env.FAKE_CLAUDE = 'reject'
    const result = await runAgent({ prompt: 'hi', step: 'saying hi' })
    assert.equal(result.agent, 'claude')
    assert.equal(result.text, 'substitute ok')
    assert.equal(result.model, 'claude-sonnet-x')
    const warning = readActivity().reverse().find((l) => /rejected the model/.test(l.message))
    assert.ok(warning)
    assert.match(warning!.detail ?? '', /Models Claude Code lists/)
  })

  test('the selected CLI missing is a hard error', async () => {
    const saved = process.env.PATH
    process.env.PATH = '/usr/bin:/bin'
    await assert.rejects(() => runAgent({ prompt: 'hi', step: 'saying hi' }), AgentMissing)
    process.env.PATH = saved
  })

  test('the header choice defaults to Claude Code', () => {
    assert.equal(getAgent(), 'claude')
  })

  test('a JSON reply is read even inside a code fence', () => {
    assert.deepEqual(parseJsonReply<{ a: number }>('Here:\n```json\n{"a": 1}\n```'), { a: 1 })
    assert.deepEqual(parseJsonReply<{ a: number }>('{"a": 2}'), { a: 2 })
  })
})
