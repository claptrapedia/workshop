import { Box } from '@mui/material'
import { PageHeader } from '../ui/kit.tsx'

export default function Queue() {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader step="Queue and SQL" title="Queue" description="Approved revisions wait here." />
    </Box>
  )
}
