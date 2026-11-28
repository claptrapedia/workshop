import { Box, Button, LinearProgress, Switch, Typography } from '@mui/material'
import { useEffect, useState } from 'react'

import { api } from './api.ts'
import type { RunJob, RunScopeKind, RunView } from '../shared/types.ts'

const JOB: Record<RunJob, string> = {
  'find-pages': 'Find pages',
  full: 'Full run',
  updates: 'Check for updates',
}

export function RunBar() {
  const [run, setRun] = useState<RunView | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    const pull = () => {
      api<RunView>('/api/run')
        .then((next) => {
          if (!live) return
          setRun(next)
          setError('')
        })
        .catch((caught: unknown) => {
          if (live) setError(caught instanceof Error ? caught.message : String(caught))
        })
    }
    pull()
    const timer = setInterval(pull, 1000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [])

  function send(path: string, body?: unknown) {
    setError('')
    api<RunView>(path, { method: 'POST', body: JSON.stringify(body ?? {}) })
      .then(setRun)
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : String(caught)))
  }

  const going = run?.status === 'running' || run?.status === 'paused'
  const total = (run?.done ?? 0) + (run?.remaining ?? 0)
  const value = total ? Math.round(((run?.done ?? 0) / total) * 100) : run?.status === 'done' ? 100 : 0

  return (
    <Box sx={{ px: 2.5, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <Button size="small" variant="outlined" disabled={run?.status === 'running'} onClick={() => send('/api/run', { job: 'find-pages', scope: 'everything', key: '' })}>
          Find pages · everything
        </Button>
        <Button size="small" variant="outlined" disabled={run?.status === 'running'} onClick={() => send('/api/run', { job: 'full', scope: 'everything', key: '' })}>
          Run · everything
        </Button>
        <Button size="small" variant="outlined" disabled={run?.status === 'running'} onClick={() => send('/api/run', { job: 'updates', scope: 'everything', key: '' })}>
          Check for updates · everything
        </Button>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Switch
            size="small"
            checked={Boolean(run?.refetch)}
            onChange={(_event, on) => send('/api/run/refetch', { on })}
          />
          <Typography variant="body2">Refetch</Typography>
        </Box>
        <Box sx={{ flex: 1 }} />
        {run?.status === 'running' && (
          <Button size="small" onClick={() => send('/api/run/pause')}>
            Pause
          </Button>
        )}
        {run?.status === 'paused' && (
          <Button size="small" onClick={() => send('/api/run/resume')}>
            Resume
          </Button>
        )}
        {going && (
          <Button size="small" color="warning" onClick={() => send('/api/run/cancel')}>
            Cancel
          </Button>
        )}
      </Box>
      {run && run.status !== 'idle' && (
        <Box sx={{ mt: 1 }}>
          <LinearProgress variant="determinate" value={value} sx={{ height: 10, borderRadius: 1 }} />
          <Typography variant="body2" sx={{ mt: 0.75 }}>
            {run.job ? JOB[run.job] : 'Run'} · {run.scopeLabel} · {run.done} done · {run.skipped} skipped · {run.remaining} remaining
            {run.currentName ? ` · ${run.currentName}` : ''} · {run.step}
          </Typography>
          {run.lines.length > 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap', mt: 0.5 }}>
              {run.lines.slice(-6).join('\n')}
            </Typography>
          )}
        </Box>
      )}
      {run?.error && (
        <Box sx={{ mt: 1 }}>
          <Typography color="error" sx={{ whiteSpace: 'pre-wrap' }}>
            {run.error}
          </Typography>
          <Button size="small" onClick={() => void navigator.clipboard.writeText(run.error ?? '')}>
            Copy error
          </Button>
        </Box>
      )}
      {error && (
        <Typography color="error" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
          {error}
        </Typography>
      )}
    </Box>
  )
}

export function startScoped(job: RunJob, scope: RunScopeKind, key: string): Promise<RunView> {
  return api<RunView>('/api/run', { method: 'POST', body: JSON.stringify({ job, scope, key }) })
}
