import { useEffect, useState } from 'react'
import { Box } from '@mui/material'
import { Puzzle } from 'lucide-react'
import { helperVersion } from '../extension.ts'
import { C, MONO } from '../theme.ts'
import { Chip, Panel } from '../ui/kit.tsx'

/** Whether Claptrapedia Page Capture is installed, and how to install it. */
export function ExtensionPanel() {
  const [version, setVersion] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    void helperVersion().then(setVersion)
  }, [])
  return (
    <Panel title="Claptrapedia Page Capture" kicker="the Chrome extension behind Open" accent={C.primary} actions={version ? <Chip tone="signal">installed · {version}</Chip> : version === null ? <Chip tone="warn">not detected</Chip> : <Chip>checking</Chip>}>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
        <Puzzle size={20} color={C.primary} style={{ flexShrink: 0, marginTop: 2 }} />
        <Box component="ol" sx={{ m: 0, pl: 2.5, fontSize: 15, lineHeight: 1.8, color: C.mutedFg }}>
          <li>Open <Box component="span" sx={{ fontFamily: MONO, color: C.foreground }}>chrome://extensions</Box> and turn on Developer mode.</li>
          <li>Click Load unpacked and choose <Box component="span" sx={{ fontFamily: MONO, color: C.foreground }}>src/extension</Box> in this workshop repo.</li>
          <li>Pin Claptrapedia Page Capture, then reload this tab.</li>
          <li>Open a source here. In the new tab, click the extension: Capture whole page, or hold Ctrl and drag up to 30 boxes, then send.</li>
        </Box>
      </Box>
    </Panel>
  )
}
