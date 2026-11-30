import { Box, Button } from '@mui/material'
import { useQuery } from '@tanstack/react-query'
import { Globe, MonitorPlay } from 'lucide-react'
import { KEYS, get, post } from '../api.ts'
import { useAction } from '../work.tsx'
import { C, MONO } from '../theme.ts'
import { Chip, Kicker, PageHeader, Panel } from '../ui/kit.tsx'
import { SourceRow, type CaptureSummary } from '../ui/sources.tsx'
import { SharedSources } from './SharedSources.tsx'
import { ExtensionPanel } from './ExtensionPanel.tsx'

type Proof = { kind: 'wiki' | 'lootlemon'; url: string; method: string; at: string; ok: boolean; summary: string; facts: string[]; revid?: number; plainGet?: { status: number; bytes: number; articleText: number } }

const WIKI_URL = 'https://borderlands.fandom.com/wiki/Hellfire_(Borderlands)'
const LL_URL = 'https://www.lootlemon.com/weapon/hellfire-bl1'

function ProofPanel({ kind, title, url, proof, capture, accent, icon }: { kind: 'wiki' | 'lootlemon'; title: string; url: string; proof: Proof | null; capture: CaptureSummary; accent: string; icon: React.ReactNode }) {
  const act = useAction()
  return (
    <Panel title={title} kicker={kind === 'wiki' ? 'MediaWiki parse API · no browser' : 'a real browser · Playwright'} accent={accent} actions={
      <>
        {proof ? <Chip tone={proof.ok ? 'signal' : 'danger'}>{proof.ok ? 'proved' : 'not proved'}</Chip> : <Chip>not run</Chip>}
        <Button variant="outlined" startIcon={icon} onClick={() => void act(() => post(`/api/proofs/${kind}`))}>Run proof</Button>
      </>
    } bodySx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {proof ? (
        <>
          <Box sx={{ fontSize: 15, lineHeight: 1.6 }}>{proof.summary}</Box>
          <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>{proof.method} · {new Date(proof.at).toLocaleString('en-GB')}</Box>
          {proof.facts.length > 0 && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
              {proof.facts.slice(0, 24).map((f) => <Chip key={f}>{f}</Chip>)}
            </Box>
          )}
          {proof.plainGet && (
            <Box sx={{ fontFamily: MONO, fontSize: 12, color: C.mutedFg }}>
              plain GET for comparison · HTTP {proof.plainGet.status} · {proof.plainGet.bytes.toLocaleString('en-GB')} bytes · does not count
            </Box>
          )}
        </>
      ) : (
        <Box sx={{ fontSize: 15, color: C.mutedFg }}>Not run yet. The proof saves {kind === 'wiki' ? 'the revision id and one fact from the wikitext' : 'the part names or card numbers the render contained'}.</Box>
      )}
      <Box>
        <Kicker>Source</Kicker>
        <SourceRow url={url} owner={`proof:${kind}`} ownerName={`Hellfire ${kind === 'wiki' ? 'wiki' : 'LootLemon'} proof`} capture={capture} />
      </Box>
    </Panel>
  )
}

export default function Sources() {
  const { data } = useQuery({ queryKey: KEYS.proofs, queryFn: () => get<{ proofs: Record<string, Proof | null>; captures: Record<string, CaptureSummary> }>('/api/proofs') })
  const wiki = data?.proofs.wiki ?? null
  const ll = data?.proofs.lootlemon ?? null
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <PageHeader
        step="Sources"
        title="Sources and proofs"
        description="Both external sources are proved before the first catalogue item, and the method that worked is the one Fetch keeps using. Shared pages are captured once and apply to every item that matches their scope."
        meta={
          <>
            <Chip tone={wiki?.ok ? 'signal' : 'muted'}>wiki {wiki?.ok ? 'proved' : 'not proved'}</Chip>
            <Chip tone={ll?.ok ? 'signal' : 'muted'}>lootlemon {ll?.ok ? 'proved' : 'not proved'}</Chip>
          </>
        }
      />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xl: '1fr 1fr' } }}>
        <ProofPanel kind="wiki" title="Wiki proof" url={wiki?.url ?? WIKI_URL} proof={wiki} capture={data?.captures[wiki?.url ?? WIKI_URL] ?? null} accent={C.violet} icon={<Globe />} />
        <ProofPanel kind="lootlemon" title="LootLemon proof" url={ll?.url ?? LL_URL} proof={ll} capture={data?.captures[ll?.url ?? LL_URL] ?? null} accent={C.orange} icon={<MonitorPlay />} />
      </Box>
      <SharedSources />
      <ExtensionPanel />
    </Box>
  )
}
