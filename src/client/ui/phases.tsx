import type { ReactElement, ReactNode } from 'react'
import { Box, Button, Tooltip } from '@mui/material'
import { CheckCheck, ListPlus, PenLine, Telescope } from 'lucide-react'
import { C, MONO, SANS } from '../theme.ts'

/**
 * The four phases, run over a scope (everything, a group, one row): Find pages, Write drafts,
 * Approve drafts, Add to queue. Each skips what is already done for that phase unless Redo is on.
 */

export type Phase = 'find' | 'draft' | 'approve' | 'queue'

/** Phases Redo makes no difference to. */
const NO_REDO = new Set<Phase>(['approve', 'queue'])

const PHASES: { job: Phase; short: string; long: string; icon: ReactElement }[] = [
  { job: 'find', short: 'Find', long: 'Find pages', icon: <Telescope /> },
  { job: 'draft', short: 'Draft', long: 'Write drafts', icon: <PenLine /> },
  { job: 'approve', short: 'Approve', long: 'Approve drafts', icon: <CheckCheck /> },
  { job: 'queue', short: 'Queue', long: 'Add to queue', icon: <ListPlus /> },
]

/** Redo on: amber, so it is obvious before a click. */
export const REDO = C.warn

function Help({ title, lines }: { title: string; lines: ReactNode[] }) {
  return (
    <Box sx={{ maxWidth: 320, p: 0.5, fontFamily: 'inherit' }}>
      <Box sx={{ mb: 0.75, fontFamily: MONO, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.primary }}>{title}</Box>
      {lines.map((l, i) => (
        <Box key={i} sx={{ fontFamily: SANS, fontSize: 13, lineHeight: 1.45, color: C.foreground, '& + &': { mt: 0.75 } }}>
          {l}
        </Box>
      ))}
    </Box>
  )
}

function helpFor(job: Phase, scope: string, redo: boolean): ReactElement {
  const skip = (t: string) => <Box component="span" sx={{ color: C.mutedFg }}>{t}</Box>
  const on = (t: string) => <Box component="span" sx={{ color: redo ? REDO : C.mutedFg }}>{t}</Box>
  if (job === 'find')
    return (
      <Help
        title={`Find pages · ${scope}${redo ? ' · redo' : ''}`}
        lines={[
          'The agent searches LootLemon and the wiki and stores the pages it thinks belong to each row, for you to keep or reject. Nothing is fetched or written.',
          skip('Skips rows already found (the blue count), even if nothing was found for them.'),
          on('Redo on: searches those again too. Pages you have stay, and pages you rejected never come back.'),
        ]}
      />
    )
  if (job === 'draft')
    return (
      <Help
        title={`Write drafts · ${scope}${redo ? ' · redo' : ''}`}
        lines={[
          'Fetches any kept page not fetched yet, then the agent writes the draft from the kept pages. It finds no new pages.',
          skip('Skips rows that already have a draft, rows with no kept pages, and approved drafts.'),
          on('Redo on: fetches every kept page again and rewrites existing drafts. Approved drafts are still left; unapprove one to redo it.'),
        ]}
      />
    )
  if (job === 'approve')
    return (
      <Help
        title={`Approve drafts · ${scope}`}
        lines={[
          'Approves each draft that is not approved yet, as the Approve button on the item page does. Nothing is queued.',
          skip('Skips rows with no draft, approved and exported drafts, and a draft being written now.'),
          <Box component="span" sx={{ color: C.amber }}>Leaves a draft with a red box (internal game names, a rarity its rarities contradict) for you, marked needs attention.</Box>,
          skip('Redo makes no difference here.'),
        ]}
      />
    )
  return (
    <Help
      title={`Add to queue · ${scope}`}
      lines={[
        'Adds each approved draft to the migration queue, ready for the Queue tab.',
        skip('Skips drafts that are not approved and ones already queued at this revision.'),
        skip('Redo makes no difference here.'),
      ]}
    />
  )
}

const tip = { tooltip: { sx: { maxWidth: 360, bgcolor: C.popover, border: `1px solid ${C.border}` } } }

/** Compact Find | Draft | Approve | Queue for a group row or a row. */
export function PhaseGroup({ scope, redo, onStart }: { scope: string; redo: boolean; onStart: (job: Phase) => void }) {
  return (
    <Box sx={{ display: 'inline-flex', flexShrink: 0, borderRadius: '3.6px', border: `1px solid ${redo ? `${REDO}66` : 'rgba(35,41,52,0.7)'}`, overflow: 'hidden' }}>
      {PHASES.map((p, i) => (
        <Tooltip key={p.job} title={helpFor(p.job, scope, redo)} placement="bottom-end" enterDelay={350} slotProps={tip}>
          <Box
            component="button"
            type="button"
            onClick={() => onStart(p.job)}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              border: 0,
              borderLeft: i ? '1px solid rgba(35,41,52,0.7)' : 0,
              bgcolor: 'transparent',
              px: '9px',
              py: '4px',
              fontFamily: MONO,
              fontSize: 12,
              lineHeight: 1.35,
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: redo && !NO_REDO.has(p.job) ? REDO : C.mutedFg,
              cursor: 'pointer',
              transition: 'background-color .15s, color .15s',
              '&:hover': { color: C.primary, bgcolor: 'rgba(0,240,255,0.06)' },
              '& svg': { width: 11, height: 11 },
            }}
          >
            {p.icon} {p.short}
            {redo && !NO_REDO.has(p.job) ? ' ↻' : ''}
          </Box>
        </Tooltip>
      ))}
    </Box>
  )
}

/** The same four for everything, as the page's own buttons. */
export function PhaseToolbar({ redo, onStart }: { redo: boolean; onStart: (job: Phase) => void }) {
  return (
    <>
      {PHASES.map((p) => (
        <Tooltip key={p.job} title={helpFor(p.job, 'everything', redo)} placement="bottom" enterDelay={350} slotProps={tip}>
          <Button variant="outlined" startIcon={p.icon} onClick={() => onStart(p.job)} sx={redo && !NO_REDO.has(p.job) ? { borderColor: `${REDO}88`, color: REDO } : undefined}>
            {p.long}
            {redo && !NO_REDO.has(p.job) ? ' ↻' : ''}
          </Button>
        </Tooltip>
      ))}
    </>
  )
}

export function RedoHelp(): ReactElement {
  return (
    <Help
      title="Redo"
      lines={[
        'Off: Find, Draft, Approve and Queue skip whatever is already done for that step, so a group carries on where it stopped.',
        'On: Find and Draft do the done rows again, and Check for updates fetches unchanged pages again.',
        'It switches itself off once a run starts.',
      ]}
    />
  )
}

export const redoTip = tip
