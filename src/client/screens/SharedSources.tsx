import { useState } from 'react'
import { Box, InputBase } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Layers, Share2 } from 'lucide-react'
import { KEYS, get, post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Chip, Empty, Kicker, MonoButton, Panel } from '../ui/kit.tsx'
import { SharePicker, SharedPageRow, type SharedPage } from '../ui/shared-pages.tsx'

/** Every shared page, by the place it is shared with, with the same ↑ / ↓ / Share with / Remove as on a row. */
export function SharedSources() {
  const { data: pages = [] } = useQuery({ queryKey: KEYS.shared, queryFn: () => get<SharedPage[]>('/api/shared') })
  const act = useAction()
  const [url, setUrl] = useState('')
  const [picking, setPicking] = useState(false)
  const places = [...new Map(pages.map((p) => [p.scopeLabel, pages.filter((o) => o.scopeLabel === p.scopeLabel)])).entries()]
  return (
    <Panel title="Shared pages" kicker="one page for a whole group" accent={C.violet} actions={<Chip>{pages.length} share{pages.length === 1 ? '' : 's'}</Chip>} bodySx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: 1.6, color: C.mutedFg }}>
        A page shared with a place in the Library is used by every row under it, and each page reaches a draft once. Use ↑ on a row's page to share it with its group, then ↑ again to go higher. Rows that had it as their own page lose that copy; Back down gives it back.
      </Box>
      {places.length ? (
        places.map(([label, list]) => (
          <Box key={label}>
            <Kicker color={C.violetSoft} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, '& svg': { width: 12, height: 12 } }}>
              <Layers /> {label} · {list.length}
            </Kicker>
            <Box sx={{ mt: 0.5 }}>
              {list.map((p) => <SharedPageRow key={p.id} page={p} owner={`shared:${p.id}`} ownerName={`Shared · ${p.scopeLabel}`} showCovers />)}
            </Box>
          </Box>
        ))
      ) : (
        <Empty title="Nothing is shared yet." hint="↑ on a page in an item's References shares it with its group" />
      )}
      <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); if (url.trim()) setPicking(true) }} sx={{ display: 'flex', gap: 1, borderTop: '1px solid rgba(35,41,52,0.4)', pt: 1.5 }}>
        <InputBase value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Share a page by URL, such as the wiki's Weapons page" sx={{ flex: 1, height: 32, px: 1, fontSize: 14, border: '1px solid rgba(35,41,52,0.7)' }} />
        <MonoButton type="submit" disabled={!url.trim()}><Share2 /> Share with…</MonoButton>
      </Box>
      {picking && (
        <SharePicker
          url={url.trim()}
          title="Where should this page go?"
          note={<Box component="span" sx={{ fontFamily: MONO, fontSize: 12 }}>Rows under the place you pick that have it as their own page lose that copy.</Box>}
          onShare={(scope) => act(() => post('/api/shared', { url: url.trim(), scope })).then((r) => { if (r) setUrl('') })}
          onClose={() => setPicking(false)}
        />
      )}
    </Panel>
  )
}
