import { Box } from '@mui/material'
import { PageHeader } from '../ui/kit.tsx'

export default function Sources() {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader step="Sources" title="Sources" description="The source proofs and the shared pages." />
    </Box>
  )
}
