import { Box, Button, LinearProgress, Typography } from '@mui/material'
import { useEffect, useRef, useState } from 'react'

import { api } from './api.ts'
import { exportLabel } from './export-label.ts'
import { mono } from './theme.ts'
import type { MigrationView } from '../shared/types.ts'

export function Migration({ id }: { id: string }) {
  const [view, setView] = useState<MigrationView | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const busyRef = useRef(false)
  const loaded = useRef(false)
  busyRef.current = Boolean(busy)

  useEffect(() => {
    let live = true
    loaded.current = false
    const pull = () => {
      if (busyRef.current) return
      api<MigrationView>(`/api/migration?id=${encodeURIComponent(id)}`)
        .then((next) => {
          if (!live || busyRef.current) return
          loaded.current = true
          setView((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next))
        })
        .catch((caught: unknown) => {
          if (live && !loaded.current) setError(caught instanceof Error ? caught.message : String(caught))
        })
    }
    pull()
    const timer = setInterval(pull, 1000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [id])

  function run(label: string, work: Promise<MigrationView | { output: string }>) {
    setBusy(label)
    setError('')
    setNotice('')
    work
      .then((body) => {
        if ('sql' in body) setView(body)
        else setNotice(body.output || 'Applied.')
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : String(caught)))
      .finally(() => setBusy(''))
  }

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="subtitle2">Migration</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Test migration applies this SQL on 127.0.0.1:5433 and then removes that database. Export writes the tested file. Apply locally is pnpm migrate in the database checkout: pending migrations on port 5432, then db/schema.sql is refreshed. It runs only when you click it.
      </Typography>
      {view && (
        <Typography variant="body2" sx={{ fontFamily: mono, fontSize: 12, mb: 1.5, wordBreak: 'break-all' }}>
          {view.databaseDir}
          <br />
          {view.destination}
        </Typography>
      )}
      {busy && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="body2" sx={{ mb: 0.75 }}>
            {busy}
          </Typography>
          <LinearProgress />
        </Box>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
        <Button
          variant="outlined"
          disabled={Boolean(busy) || view?.queued}
          onClick={() => run('Queuing Hellfire', api('/api/migration/queue', { method: 'POST', body: JSON.stringify({ id }) }))}
        >
          Add to queue
        </Button>
        <Button
          variant="contained"
          disabled={Boolean(busy) || !view?.queued}
          onClick={() => run('Testing the migration', api('/api/migration/test', { method: 'POST', body: JSON.stringify({ id }) }))}
        >
          Test migration
        </Button>
        <Button
          variant="outlined"
          disabled={Boolean(busy) || view?.changed === false || !view?.tested || Boolean(view.exportedPath)}
          onClick={() => run('Writing the migration', api('/api/migration/export', { method: 'POST', body: JSON.stringify({ id }) }))}
        >
          {exportLabel(view, busy)}
        </Button>
        <Button
          color="warning"
          disabled={Boolean(busy)}
          onClick={() =>
            run(
              'Applying on port 5432',
              api<{ output: string }>('/api/migration/apply', { method: 'POST', body: JSON.stringify({ id }) }).then((body) => body),
            )
          }
        >
          Apply locally
        </Button>
      </Box>
      {view?.notes.map((note) => (
        <Typography key={note} variant="body2" color="text.secondary">
          {note}
        </Typography>
      ))}
      {view?.exportedPath && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          Exported to {view.exportedPath}
        </Typography>
      )}
      {view?.result && (
        <Typography variant="body2" sx={{ mt: 1, fontFamily: mono, fontSize: 12, whiteSpace: 'pre-wrap' }}>
          {view.result}
        </Typography>
      )}
      {view?.sql && (
        <Box component="pre" sx={{ m: 0, mt: 1.5, maxHeight: 360, overflow: 'auto', fontFamily: mono, fontSize: 11, whiteSpace: 'pre-wrap' }}>
          {view.sql}
        </Box>
      )}
      {notice && (
        <Typography sx={{ mt: 1.5, whiteSpace: 'pre-wrap' }}>{notice}</Typography>
      )}
      {error && (
        <Typography color="error" sx={{ mt: 1.5, whiteSpace: 'pre-wrap' }}>
          {error}
        </Typography>
      )}
    </Box>
  )
}
