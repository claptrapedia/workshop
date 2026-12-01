import { useState } from 'react'
import { Box, InputBase } from '@mui/material'
import { Library, Plus } from 'lucide-react'
import { post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C } from '../theme.ts'
import { Chip, Empty, Kicker, MonoButton, Panel } from '../ui/kit.tsx'
import { LIBRARY, LibraryPageRow, useLibrary } from '../ui/library-pages.tsx'

/** The page library: every page kept in one place, who uses it, and how many rows it reaches. */
export function PageLibrary() {
  const { data: pages = [] } = useLibrary()
  const act = useAction()
  const [url, setUrl] = useState('')
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const shown = pages.filter((p) => !needle || `${p.url} ${p.uses.map((u) => u.label).join(' ')}`.toLowerCase().includes(needle))
  const unused = shown.filter((p) => !p.uses.length)
  const used = shown.filter((p) => p.uses.length)
  return (
    <Panel title="Page library" kicker="one page, used anywhere" accent={LIBRARY} actions={<Chip>{pages.length} page{pages.length === 1 ? '' : 's'}</Chip>} bodySx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: 1.6, color: C.mutedFg }}>
        A page in the library lives here once. Types, subtypes, elements, brands and single items link to it, and every row they cover reads it once in its draft. Use <b>To library</b> on a page in an item's References to move it here, <b>From library</b> on an item to use one, and the library button on a Library group row for a whole type or subtype.
      </Box>
      <Box component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); if (url.trim()) void act(() => post('/api/library', { url: url.trim() })).then((r) => { if (r) setUrl('') }) }} sx={{ display: 'flex', gap: 1 }}>
        <InputBase value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Add a page by URL, such as the wiki's Weapons page" sx={{ flex: 1, height: 32, px: 1, fontSize: 14, border: '1px solid rgba(35,41,52,0.7)' }} />
        <MonoButton type="submit" hover={LIBRARY} disabled={!url.trim()}><Plus /> Add to library</MonoButton>
      </Box>
      {pages.length > 4 && <InputBase value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter the library: weapons, roland, incendiary…" sx={{ height: 32, px: 1, fontSize: 14, border: '1px solid rgba(35,41,52,0.7)' }} />}
      {unused.length > 0 && (
        <Box>
          <Kicker color={C.amber}>Not used yet · {unused.length}</Kicker>
          <Box sx={{ mt: 0.25, fontSize: 13, color: 'rgba(159,171,188,0.75)' }}>No row reads these. Use for… picks a type, subtype, element or brand.</Box>
          <Box sx={{ mt: 0.5 }}>{unused.map((p) => <LibraryPageRow key={p.id} page={p} />)}</Box>
        </Box>
      )}
      {used.length ? (
        <Box>
          <Kicker color={C.violetSoft} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, '& svg': { width: 12, height: 12 } }}><Library /> In use · {used.length}</Kicker>
          <Box sx={{ mt: 0.5 }}>{used.map((p) => <LibraryPageRow key={p.id} page={p} />)}</Box>
        </Box>
      ) : (
        !unused.length && <Empty title={needle ? 'No page matches.' : 'The library is empty.'} hint="To library on an item's page moves it here" />
      )}
    </Panel>
  )
}
