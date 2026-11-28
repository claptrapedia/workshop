import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  LinearProgress,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material'
import { Fragment, useEffect, useRef, useState } from 'react'

import { api } from './api.ts'
import { Migration } from './Migration.tsx'
import { mono } from './theme.ts'
import type { ItemCard, ItemSource, RawRecord, ResearchView, WeaponDraft } from '../shared/types.ts'

const SCOPE_KIND: Record<string, string> = {
  game: 'Game',
  'item-type': 'Item type',
  subtype: 'Subtype',
  manufacturer: 'Manufacturer',
  element: 'Element',
}

const CARD_FIELDS: Record<string, { title: string; fields: { key: keyof ItemCard; label: string; placeholder?: string }[] }[]> = {
  weapon: [
    {
      title: 'On this card',
      fields: [
        { key: 'level', label: 'Level' },
        { key: 'damage', label: 'Damage' },
        { key: 'accuracy', label: 'Accuracy' },
        { key: 'fireRate', label: 'Fire rate' },
        { key: 'magazine', label: 'Magazine' },
      ],
    },
    {
      title: 'Projectiles',
      fields: [
        { key: 'projectileMin', label: 'Minimum' },
        { key: 'projectileMax', label: 'Maximum' },
        { key: 'projectiles', label: 'This card', placeholder: 'Only when min and max differ' },
      ],
    },
    {
      title: 'Tech rating',
      fields: [
        { key: 'multiplierMin', label: 'Minimum' },
        { key: 'multiplierMax', label: 'Maximum' },
        { key: 'multiplier', label: 'This card', placeholder: 'Only when min and max differ' },
      ],
    },
    {
      title: 'Part spread',
      fields: [
        { key: 'accuracyMin', label: 'Accuracy low' },
        { key: 'accuracyMax', label: 'Accuracy high' },
        { key: 'fireRateMin', label: 'Fire rate low' },
        { key: 'fireRateMax', label: 'Fire rate high' },
        { key: 'magazineMin', label: 'Magazine low' },
        { key: 'magazineMax', label: 'Magazine high' },
      ],
    },
  ],
  shield: [
    {
      title: 'On this card',
      fields: [
        { key: 'level', label: 'Level' },
        { key: 'capacity', label: 'Capacity' },
        { key: 'rechargeRate', label: 'Recharge rate' },
        { key: 'rechargeDelay', label: 'Recharge delay' },
        { key: 'damage', label: 'Damage' },
      ],
    },
    {
      title: 'Part spread',
      fields: [
        { key: 'rechargeDelayMin', label: 'Delay low' },
        { key: 'rechargeDelayMax', label: 'Delay high' },
      ],
    },
  ],
  'grenade-mod': [
    {
      title: 'On this card',
      fields: [
        { key: 'level', label: 'Level' },
        { key: 'damage', label: 'Damage' },
      ],
    },
  ],
}

const SCOPE_VALUE: Record<string, string> = {
  borderlands: 'Borderlands',
  weapon: 'Weapon',
  smg: 'SMG',
  maliwan: 'Maliwan',
  incendiary: 'Incendiary',
}

function scopeLabel(kind: string, value: string): string {
  const shown = SCOPE_VALUE[value] ?? value
  return `${SCOPE_KIND[kind] ?? kind} · ${shown}`
}

export function Review({ id, records }: { id: string; records: RawRecord[] | null }) {
  const [view, setView] = useState<ResearchView | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [url, setUrl] = useState('')
  const [draft, setDraft] = useState<WeaponDraft | null>(null)
  const [capture, setCapture] = useState<{ title: string; text: string } | null>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  const seenDraft = useRef<string | null>(null)
  const epoch = useRef(0)

  useEffect(() => {
    let live = true
    seenDraft.current = null
    epoch.current = 0
    const pull = () => {
      const started = epoch.current
      api<ResearchView>(`/api/research?id=${encodeURIComponent(id)}`)
        .then((next) => {
          if (!live || started !== epoch.current) return
          const incoming = JSON.stringify(next.draft)
          const previous = seenDraft.current
          seenDraft.current = incoming
          setView((current) => {
            if (!current) return next
            const same =
              current.canWrite === next.canWrite &&
              JSON.stringify(current.sources) === JSON.stringify(next.sources) &&
              JSON.stringify(current.shared) === JSON.stringify(next.shared) &&
              JSON.stringify(current.scopes) === JSON.stringify(next.scopes)
            return same ? current : next
          })
          setDraft((current) => {
            const key = current == null ? null : JSON.stringify(current)
            if (key != null && key !== previous && key !== incoming) return current
            if (key === incoming) return current
            return next.draft
          })
        })
        .catch((caught: unknown) => {
          if (live && seenDraft.current == null) setError(caught instanceof Error ? caught.message : String(caught))
        })
    }
    pull()
    const timer = setInterval(pull, 1000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [id])

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [error])

  function apply(next: ResearchView) {
    epoch.current += 1
    seenDraft.current = JSON.stringify(next.draft)
    setView(next)
    setDraft(next.draft)
  }

  function run(label: string, work: Promise<ResearchView>): Promise<ResearchView | undefined> {
    setBusy(label)
    setError('')
    return work
      .then((next) => {
        apply(next)
        return next
      })
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : String(caught))
        return undefined
      })
      .finally(() => setBusy(''))
  }

  if (!view) return null

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="subtitle2">{view.name} draft</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Find pages stores the useful URLs and stops. A common item may have no page of its own. Fetch captures them. Write draft uses the selected agent.
      </Typography>
      {busy && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="body2" sx={{ mb: 0.75 }}>
            {busy}
          </Typography>
          <LinearProgress />
        </Box>
      )}
      <Box sx={{ display: 'flex', gap: 1, mb: 1.5 }}>
        <Button variant="contained" disabled={Boolean(busy)} onClick={() => run('Finding pages', api('/api/research/find', { method: 'POST', body: JSON.stringify({ id }) }))}>
          Find pages
        </Button>
        <Button
          variant="outlined"
          disabled={Boolean(busy) || !view.canWrite}
          onClick={() => run('Writing the draft', api('/api/research/draft', { method: 'POST', body: JSON.stringify({ id }) }))}
        >
          Write draft
        </Button>
      </Box>
      {error && (
        <Typography ref={errorRef} color="error" sx={{ mb: 1.5, whiteSpace: 'pre-wrap' }}>
          {error}
        </Typography>
      )}
      {view.sources.map((source) => (
        <SourceRow
          key={source.id}
          source={source}
          scopes={view.scopes}
          busy={Boolean(busy)}
          onOpen={() => void api('/api/research/open', { method: 'POST', body: JSON.stringify({ sourceId: source.id }) }).catch(show)}
          onFetch={() => run(source.site === 'wiki' ? 'Fetching the Borderlands Wiki' : 'Rendering LootLemon', api('/api/research/fetch', { method: 'POST', body: JSON.stringify({ sourceId: source.id, id }) }))}
          onReject={() => run('Rejecting the URL', api('/api/research/reject', { method: 'POST', body: JSON.stringify({ sourceId: source.id, id }) }))}
          onRestore={() => run('Restoring the URL', api('/api/research/restore', { method: 'POST', body: JSON.stringify({ sourceId: source.id, id }) }))}
          onShare={(kind, value) => run('Sharing the page', api('/api/research/share', { method: 'POST', body: JSON.stringify({ sourceId: source.id, kind, value }) }))}
          onCapture={() => showCapture(source)}
        />
      ))}
      {view.shared.length > 0 && (
        <Box sx={{ mt: 1.5 }}>
          <Typography variant="body2" color="text.secondary">
            Shared pages. A matching capture is included in the draft.
          </Typography>
          {view.shared.map((source) => (
            <SourceRow
              key={source.id}
              source={source}
              scopes={view.scopes}
              shared
              busy={Boolean(busy)}
              onOpen={() => void api('/api/research/open', { method: 'POST', body: JSON.stringify({ sourceId: source.id }) }).catch(show)}
              onFetch={() => run(source.site === 'wiki' ? 'Fetching the Borderlands Wiki' : 'Rendering LootLemon', api('/api/research/fetch', { method: 'POST', body: JSON.stringify({ sourceId: source.id, id }) }))}
              onReject={() => run('Rejecting the URL', api('/api/research/reject', { method: 'POST', body: JSON.stringify({ sourceId: source.id, id }) }))}
              onRestore={() => run('Restoring the URL', api('/api/research/restore', { method: 'POST', body: JSON.stringify({ sourceId: source.id, id }) }))}
              onRemove={() => run('Removing the shared page', api('/api/research/remove', { method: 'POST', body: JSON.stringify({ sourceId: source.id, id }) }))}
              onShare={() => {}}
              onCapture={() => showCapture(source)}
            />
          ))}
        </Box>
      )}
      <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
        <TextField size="small" fullWidth placeholder="Add a wiki or LootLemon URL" value={url} onChange={(event) => setUrl(event.target.value)} />
        <Button
          disabled={Boolean(busy) || !url.trim()}
          onClick={() =>
            void run('Adding the URL', api('/api/research/source', { method: 'POST', body: JSON.stringify({ id, url }) })).then((next) => {
              if (next) setUrl('')
            })
          }
        >
          Add
        </Button>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mt: 2 }}>
        <Box sx={{ display: 'grid', gap: 1.25, alignContent: 'start' }}>
          {draft ? (
            <>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <Typography variant="subtitle2">Draft</Typography>
                {draft.model && <Chip size="small" label={draft.model} />}
                {draft.approved && <Chip size="small" label="Approved" sx={{ bgcolor: '#2ee6d6', color: '#06221f' }} />}
              </Box>
              <TextField label="Summary" size="small" value={draft.summary} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} />
              <TextField label="Description" size="small" multiline minRows={4} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
              <TextField label="Notes" size="small" multiline minRows={2} placeholder="A bug, a quirk, or an exception. Leave empty if there is none." value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
              <TextField label="Manufacturer" size="small" value={draft.manufacturer} onChange={(event) => setDraft({ ...draft, manufacturer: event.target.value })} />
              <TextField label="Element" size="small" value={draft.element} onChange={(event) => setDraft({ ...draft, element: event.target.value })} />
              <TextField label="Rarity" size="small" value={draft.rarity} onChange={(event) => setDraft({ ...draft, rarity: event.target.value })} />
              <TextField
                label={CARD_FIELDS[view?.itemType ?? ''] ? 'Damage span' : 'Damage'}
                size="small"
                placeholder={CARD_FIELDS[view?.itemType ?? ''] ? 'Wiki span across levels, such as 20-359' : ''}
                value={draft.damage}
                onChange={(event) => setDraft({ ...draft, damage: event.target.value })}
              />
            </>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Fetch a saved page, then write the draft. A common item may use an overview or an example.
            </Typography>
          )}
        </Box>
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Raw records{records ? ` · ${records.length}` : ''}
          </Typography>
          <Box component="pre" sx={{ m: 0, maxHeight: 520, overflow: 'auto', fontFamily: mono, fontSize: 11, whiteSpace: 'pre-wrap' }}>
            {records ? JSON.stringify(records, null, 2) : 'Loading records…'}
          </Box>
        </Box>
      </Box>
      {draft && CARD_FIELDS[view.itemType] && (
        <Box sx={{ display: 'grid', gap: 1.5, mt: 2 }}>
          <Typography variant="subtitle2">Card</Typography>
          {CARD_FIELDS[view.itemType].map((group) => (
            <Box key={group.title}>
              <Typography variant="caption" color="text.secondary">
                {group.title}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '150px minmax(0, 1fr) 150px minmax(0, 1fr)',
                  columnGap: 1.5,
                  rowGap: 1,
                  alignItems: 'center',
                  mt: 0.5,
                }}
              >
                {group.fields.map((field) => (
                  <Fragment key={field.key}>
                    <Typography variant="body2">{field.label}</Typography>
                    <TextField
                      size="small"
                      hiddenLabel
                      value={draft.card[field.key]}
                      placeholder={field.placeholder}
                      slotProps={{ htmlInput: { 'aria-label': field.label } }}
                      onChange={(event) => setDraft({ ...draft, card: { ...draft.card, [field.key]: event.target.value } })}
                    />
                  </Fragment>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      )}
      {draft && (
        <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
          <Button
            variant="outlined"
            disabled={Boolean(busy)}
            onClick={() => run('Saving the edit', api('/api/research/draft', { method: 'PUT', body: JSON.stringify({ id, ...draft }) }))}
          >
            Save edit
          </Button>
          <Button
            variant="contained"
            disabled={Boolean(busy) || draft.approved}
            onClick={() => run('Approving', api('/api/research/approve', { method: 'POST', body: JSON.stringify({ id }) }))}
          >
            Approve
          </Button>
          {draft.approved && (
            <Button
              variant="outlined"
              disabled={Boolean(busy)}
              onClick={() => run('Withdrawing the approval', api('/api/research/unapprove', { method: 'POST', body: JSON.stringify({ id }) }))}
            >
              Unapprove
            </Button>
          )}
        </Box>
      )}
      {draft?.approved && <Migration id={id} />}
      <Dialog open={Boolean(capture)} onClose={() => setCapture(null)} fullWidth maxWidth="md">
        <DialogTitle>{capture?.title}</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontFamily: mono, whiteSpace: 'pre-wrap', fontSize: 13 }}>{capture?.text}</Typography>
        </DialogContent>
      </Dialog>
    </Box>
  )

  function show(caught: unknown) {
    setError(caught instanceof Error ? caught.message : String(caught))
  }

  function showCapture(source: ItemSource) {
    setCapture({ title: source.url, text: 'Loading…' })
    api<{ text: string }>(`/api/sources/${source.id}/capture`)
      .then((body) => setCapture({ title: source.url, text: body.text }))
      .catch((caught: unknown) => setCapture({ title: source.url, text: caught instanceof Error ? caught.message : String(caught) }))
  }
}

function SourceRow({
  source,
  scopes,
  shared,
  busy,
  onOpen,
  onFetch,
  onReject,
  onRestore,
  onShare,
  onRemove,
  onCapture,
}: {
  source: ItemSource
  scopes: ResearchView['scopes']
  shared?: boolean
  busy: boolean
  onOpen: () => void
  onFetch: () => void
  onReject: () => void
  onRestore: () => void
  onShare: (kind: string, value: string) => void
  onRemove?: () => void
  onCapture: () => void
}) {
  return (
    <Box sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
      {shared && source.scope && (
        <Typography variant="body2" color="text.secondary">
          {scopeLabel(source.scope.kind, source.scope.value)}
        </Typography>
      )}
      <Typography sx={{ fontFamily: mono, fontSize: 12, wordBreak: 'break-all' }}>{source.url}</Typography>
      {source.fact && <Typography variant="body2">{source.fact}</Typography>}
      {source.card && (
        <Box
          component="img"
          src={`/api/sources/${source.id}/card?v=${encodeURIComponent(source.capturedAt ?? '')}`}
          alt="God roll"
          sx={{ display: 'block', mt: 1, width: 280, maxWidth: '100%', height: 'auto', borderRadius: 1, bgcolor: '#07080d' }}
        />
      )}
      {source.stale && (
        <Typography variant="body2" color="warning.main">
          Changed. Needs a new capture.
        </Typography>
      )}
      {source.rejected && (
        <Typography variant="body2" color="warning.main">
          Rejected. A later find will not add it.
        </Typography>
      )}
      {source.error && (
        <Typography variant="body2" color="error" sx={{ whiteSpace: 'pre-wrap' }}>
          {source.error}
        </Typography>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 0.75 }}>
        <Button size="small" disabled={busy} onClick={onOpen}>
          Open
        </Button>
        <Button size="small" disabled={busy || source.rejected} onClick={onFetch}>
          Fetch
        </Button>
        {source.via && (
          <Chip size="small" label="Fetched" onClick={onCapture} sx={{ bgcolor: '#2ee6d6', color: '#06221f' }} />
        )}
        {source.rejected ? (
          <Button size="small" disabled={busy} onClick={onRestore}>
            Restore
          </Button>
        ) : (
          <Button size="small" color="warning" disabled={busy} onClick={onReject}>
            Reject
          </Button>
        )}
        {!source.rejected && !shared && (
          <TextField
            select
            size="small"
            label="Share with"
            value=""
            disabled={busy}
            onChange={(event) => {
              const split = event.target.value.indexOf(':')
              if (split > 0) onShare(event.target.value.slice(0, split), event.target.value.slice(split + 1))
            }}
            sx={{ minWidth: 220 }}
          >
            <MenuItem value="">Choose a scope</MenuItem>
            {scopes.map((scope) => (
              <MenuItem key={`${scope.kind}:${scope.value}`} value={`${scope.kind}:${scope.value}`}>
                {scopeLabel(scope.kind, scope.value)}
              </MenuItem>
            ))}
          </TextField>
        )}
        {shared && onRemove && (
          <Button size="small" color="warning" disabled={busy} onClick={onRemove}>
            Remove
          </Button>
        )}
      </Box>
    </Box>
  )
}
