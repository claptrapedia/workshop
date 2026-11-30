import { Box } from '@mui/material'
import { C, MONO } from '../theme.ts'

const TOKEN = /('(?:[^']|'')*')|\b(catalogue\.[a-z_]+)\b|\b(INSERT INTO|VALUES|ON CONFLICT|DO UPDATE SET|DO NOTHING|DELETE FROM|UPDATE|WHERE|SET|NULL|true|false|EXCLUDED)\b|\b(\d+(?:\.\d+)?)\b/g

function highlight(line: string) {
  const out: React.ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null
  TOKEN.lastIndex = 0
  while ((m = TOKEN.exec(line)) !== null) {
    if (m.index > last) out.push(line.slice(last, m.index))
    if (m[1]) out.push(<Box key={`s${m.index}`} component="span" sx={{ color: C.signal }}>{m[1]}</Box>)
    else if (m[2]) out.push(<Box key={`t${m.index}`} component="span" sx={{ color: '#C084FC' }}>{m[2]}</Box>)
    else if (m[3]) out.push(<Box key={`k${m.index}`} component="span" sx={{ color: C.primary }}>{m[3]}</Box>)
    else out.push(<Box key={`n${m.index}`} component="span" sx={{ color: C.orange }}>{m[4]}</Box>)
    last = TOKEN.lastIndex
  }
  if (last < line.length) out.push(line.slice(last))
  return out
}

/** SQL with line numbers and the design's colours. */
export function SqlBlock({ sql, maxHeight = 520 }: { sql: string; maxHeight?: number }) {
  const lines = sql.split('\n')
  return (
    <Box sx={{ maxHeight, overflow: 'auto', borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(0,0,0,0.5)', p: 1.5 }}>
      {lines.map((line, i) => {
        const comment = line.trim().startsWith('--')
        return (
          <Box key={i} className="code-line">
            <Box component="span" sx={{ userSelect: 'none', textAlign: 'right', fontFamily: MONO, fontSize: 11, lineHeight: 1.85, color: 'rgba(159,171,188,0.35)' }}>{i + 1}</Box>
            <Box component="span" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: MONO, fontSize: 12.5, lineHeight: 1.85, color: comment ? 'rgba(159,171,188,0.7)' : 'rgba(236,240,244,0.85)' }}>
              {comment || line === '' ? line : highlight(line)}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}
