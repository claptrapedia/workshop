import type { ReactNode } from 'react'
import { Box } from '@mui/material'
import { ArrowUpRight, Images, Search } from 'lucide-react'
import { imageSearchLinks, searchLinks, webSearchLinks, type SearchLink } from '../../shared/web-search.ts'
import type { ListRow } from '../../shared/types.ts'
import { useWork } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { CopyAction, Kicker } from './kit.tsx'

/**
 * A ready-made Google search for a row, to judge by eye whether the thing exists when the
 * agent found nothing. The query opens in a new tab; narrower searches sit underneath.
 */
export function WebSearch({ row, hint = 'Opens Google in a new tab. No Borderlands 1 result usually means it does not exist as a named thing.' }: { row: Pick<ListRow, 'name' | 'extractName' | 'group' | 'itemType' | 'subtype' | 'characterId'>; hint?: string }) {
  const { report } = useWork()
  const { text, url, more } = searchLinks(row)
  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '3.6px',
        border: '1px solid rgba(0,240,255,0.28)',
        background: 'linear-gradient(120deg, rgba(0,240,255,0.09) 0%, rgba(0,240,255,0.02) 45%, rgba(168,85,247,0.06) 100%)',
        px: 1.5,
        py: 1.25,
        '&::before': { content: '""', position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, background: `linear-gradient(180deg, ${C.primary}, ${C.violet})` },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Kicker color={C.primary} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, '& svg': { width: 12, height: 12 } }}>
          <Search /> keyword search
        </Kicker>
        <Box sx={{ flex: 1 }} />
        <CopyAction text={text} onCopied={() => report('success', `Search copied: ${text}`)} />
      </Box>
      <Box
        component="a"
        href={url}
        target="_blank"
        rel="noreferrer"
        title="Search Google for this"
        sx={{
          mt: 0.75,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          width: 'fit-content',
          maxWidth: '100%',
          borderRadius: '3px',
          border: '1px solid rgba(0,240,255,0.35)',
          bgcolor: 'rgba(0,0,0,0.35)',
          px: 1.25,
          py: 0.75,
          fontFamily: MONO,
          fontSize: 15,
          color: C.foreground,
          textDecoration: 'none',
          transition: 'border-color .15s, box-shadow .15s, color .15s',
          '& .go': { color: C.primary, flexShrink: 0, transition: 'transform .15s' },
          '&:hover': { borderColor: C.primary, color: C.primary, boxShadow: '0 0 0 1px rgba(0,240,255,0.25), 0 0 18px rgba(0,240,255,0.18)' },
          '&:hover .go': { transform: 'translate(2px, -2px)' },
        }}
      >
        <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</Box>
        <ArrowUpRight className="go" size={16} />
      </Box>
      <Box sx={{ mt: 1, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75 }}>
        <Box component="span" sx={{ fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.6)', mr: 0.25 }}>narrower</Box>
        {more.map((m) => (
          <Box
            key={m.label}
            component="a"
            href={m.url}
            target="_blank"
            rel="noreferrer"
            title={m.hint}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              borderRadius: '999px',
              border: '1px solid rgba(35,41,52,0.9)',
              bgcolor: 'rgba(0,0,0,0.3)',
              px: 1.1,
              py: 0.25,
              fontFamily: MONO,
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              color: C.mutedFg,
              textDecoration: 'none',
              '&:hover': { color: C.primary, borderColor: 'rgba(0,240,255,0.5)' },
            }}
          >
            {m.label} <ArrowUpRight size={11} />
          </Box>
        ))}
      </Box>
      {hint && <Box sx={{ mt: 1, fontSize: 12.5, color: 'rgba(159,171,188,0.7)' }}>{hint}</Box>}
    </Box>
  )
}

type Searchable = Pick<ListRow, 'name' | 'extractName' | 'group' | 'itemType' | 'subtype' | 'characterId'>

/**
 * A button that opens the main search in a new tab; hovering (or tabbing into) it drops down the
 * narrower searches.
 */
function SearchMenu({ icon, label, title, url, more, width }: { icon: ReactNode; label: string; title: string; url: string; more: SearchLink[]; width: number }) {
  return (
    <Box sx={{ position: 'relative', width, '&:hover .search-menu, &:focus-within .search-menu': { opacity: 1, visibility: 'visible', transform: 'none' } }}>
      <Box
        component="a"
        href={url}
        target="_blank"
        rel="noreferrer"
        title={title}
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.75, height: 30, borderRadius: '3.6px', border: '1px solid rgba(0,240,255,0.4)', bgcolor: 'rgba(0,240,255,0.06)', color: C.primary, fontSize: 13, fontWeight: 500, textDecoration: 'none', '&:hover': { borderColor: C.primary, bgcolor: 'rgba(0,240,255,0.12)' }, '& svg': { width: 14, height: 14 } }}
      >
        {icon} {label} <ArrowUpRight />
      </Box>
      <Box className="search-menu" sx={{ position: 'absolute', zIndex: 20, top: '100%', left: 0, right: 0, pt: 0.5, opacity: 0, visibility: 'hidden', transform: 'translateY(-4px)', transition: 'opacity .12s, transform .12s, visibility .12s' }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', borderRadius: '3.6px', border: '1px solid rgba(0,240,255,0.3)', bgcolor: '#0d1118', boxShadow: '0 8px 24px rgba(0,0,0,0.6)', py: 0.5 }}>
          {more.map((m) => (
            <Box key={m.label} component="a" href={m.url} target="_blank" rel="noreferrer" title={m.hint} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, px: 1.25, py: 0.6, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: C.mutedFg, textDecoration: 'none', whiteSpace: 'nowrap', '&:hover, &:focus-visible': { color: C.primary, bgcolor: 'rgba(0,240,255,0.08)', outline: 'none' } }}>
              {m.label} <ArrowUpRight size={11} />
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  )
}

/** Search web: Google for the row in a new tab; hover for the wiki, LootLemon and the extract name. */
export function PageSearch({ row, width = 168 }: { row: Searchable; width?: number }) {
  const { text, url, more } = webSearchLinks(row)
  return <SearchMenu icon={<Search />} label="Search web" title={`Google: ${text}`} url={url} more={more} width={width} />
}

/** Search images: Google Images for the row in a new tab; hover for the wiki's files and narrower picture searches. */
export function ImageSearch({ row, width = 168 }: { row: Searchable; width?: number }) {
  const { text, url, more } = imageSearchLinks(row)
  return <SearchMenu icon={<Images />} label="Search images" title={`Google Images: ${text}`} url={url} more={more} width={width} />
}

/** Both searches, stacked: always on the item page, whatever state the row is in. */
export function ItemSearches({ row, width = 168 }: { row: Searchable; width?: number }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, width }}>
      <PageSearch row={row} width={width} />
      <ImageSearch row={row} width={width} />
    </Box>
  )
}
