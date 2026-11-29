import type { ReactNode } from 'react'
import { Box } from '@mui/material'
import type { CandidateDetail } from '../../shared/types.ts'

/** The research side of the item screen: find pages, sources, the draft. Filled in by later chunks. */
function Actions(_: { item: CandidateDetail }) {
  return null
}

function Panels({ gameData }: { item: CandidateDetail; gameData: ReactNode }) {
  return <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xl: '1fr' } }}>{gameData}</Box>
}

export const ItemWork = { Actions, Panels }
