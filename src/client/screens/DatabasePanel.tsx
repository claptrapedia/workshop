import { Box } from '@mui/material'
import { C, MONO } from '../theme.ts'
import { Chip, Facts, Panel } from '../ui/kit.tsx'
import { useDatabase } from './Queue.tsx'

/** The database checkout, the catalogue database and the test database, as the workshop resolved them. */
export function DatabasePanel() {
  const { data } = useDatabase()
  if (!data) return null
  return (
    <Panel title="Database" kicker="the checkout and the two databases" accent={C.signal} actions={<Chip tone={data.checkout.ok ? 'signal' : 'danger'}>{data.checkout.ok ? 'checkout found' : 'checkout missing'}</Chip>}>
      <Facts
        rows={[
          ['CLAPTRAPEDIA_DATABASE_DIR', data.checkout.dir || 'not set'],
          ['schema snapshot', data.checkout.schema],
          ['migration destination', data.checkout.migrations],
          ['migrations in the checkout', data.history ? `${data.history.count} · last ${data.history.last}` : '—'],
          ['catalogue database', `${data.catalogue.url} · ${data.catalogue.ok ? `${data.catalogue.migrations} applied` : 'not reachable'}`],
          ['test database', `${data.test.url} · ${data.test.image}`],
          ['site images', data.site.img ?? 'CLAPTRAPEDIA_SITE_DIR not set'],
        ]}
      />
      {!data.checkout.ok && (
        <Box component="ul" sx={{ m: 0, mt: 1.5, pl: 2.5, fontSize: 14.5, lineHeight: 1.6, color: C.danger }}>
          {data.checkout.missing.map((m) => <li key={m}>{m}</li>)}
        </Box>
      )}
      {!data.catalogue.ok && <Box sx={{ mt: 1.5, fontFamily: MONO, fontSize: 13, color: C.amber }}>{data.catalogue.error}</Box>}
    </Panel>
  )
}
