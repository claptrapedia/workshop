import { Box, type SxProps, type Theme } from '@mui/material'
import { Copy } from 'lucide-react'
import type { ReactNode, MouseEvent } from 'react'
import { C, MONO } from '../theme.ts'

type Sx = SxProps<Theme>

/* ------------------------------------------------------------------ */
/* Chips                                                               */
/* ------------------------------------------------------------------ */

const TONES: Record<string, { color: string; border: string; bg: string }> = {
  ion: { color: C.primary, border: 'rgba(0,240,255,0.4)', bg: 'rgba(0,240,255,0.1)' },
  signal: { color: C.signal, border: 'rgba(165,255,0,0.4)', bg: 'rgba(165,255,0,0.1)' },
  warn: { color: C.amber, border: 'rgba(251,191,36,0.4)', bg: 'rgba(251,191,36,0.1)' },
  danger: { color: C.danger, border: 'rgba(255,0,85,0.5)', bg: 'rgba(255,0,85,0.1)' },
  violet: { color: C.violetSoft, border: 'rgba(167,139,250,0.4)', bg: 'rgba(167,139,250,0.1)' },
  muted: { color: C.mutedFg, border: C.border, bg: 'rgba(255,255,255,0.03)' },
}

export type Tone = keyof typeof TONES

export function Chip({ tone = 'muted', children, sx, onClick, title }: { tone?: Tone; children: ReactNode; sx?: Sx; onClick?: (e: MouseEvent) => void; title?: string }) {
  const t = TONES[tone] ?? TONES.muted!
  return (
    <Box
      component={onClick ? 'button' : 'span'}
      onClick={onClick}
      title={title}
      sx={[
        {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          borderRadius: '3.6px',
          border: `1px solid ${t.border}`,
          bgcolor: t.bg,
          color: t.color,
          px: '8px',
          py: '3px',
          fontFamily: MONO,
          fontSize: 12,
          lineHeight: 1.35,
          textTransform: 'uppercase',
          letterSpacing: '0.14em',
          whiteSpace: 'nowrap',
          cursor: onClick ? 'pointer' : 'default',
          '& svg': { width: 11, height: 11 },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </Box>
  )
}

/** A chip coloured by the data: a rarity, an element, a status, an agent. */
export function DataChip({ color, children, dot = false, small = false, onClick, sx }: { color: string; children: ReactNode; dot?: boolean; small?: boolean; onClick?: (e: MouseEvent) => void; sx?: Sx }) {
  return (
    <Box
      component={onClick ? 'button' : 'span'}
      onClick={onClick}
      sx={[
        {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          borderRadius: '3.6px',
          border: `1px solid ${color}55`,
          bgcolor: `${color}14`,
          color,
          px: small ? '6px' : '8px',
          py: small ? '1px' : '3px',
          fontFamily: MONO,
          fontSize: small ? 11 : 12,
          lineHeight: 1.35,
          textTransform: 'uppercase',
          letterSpacing: '0.14em',
          whiteSpace: 'nowrap',
          cursor: onClick ? 'pointer' : 'inherit',
          '& svg': { width: 10, height: 10 },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {dot && <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: color }} />}
      {children}
    </Box>
  )
}

/* ------------------------------------------------------------------ */
/* Small mono buttons                                                  */
/* ------------------------------------------------------------------ */

export function MonoButton({
  children,
  onClick,
  hover = C.primary,
  disabled,
  sx,
  title,
  type = 'button',
  active,
}: {
  children: ReactNode
  onClick?: (e: MouseEvent) => void
  hover?: string
  disabled?: boolean
  sx?: Sx
  title?: string
  type?: 'button' | 'submit'
  active?: boolean
}) {
  return (
    <Box
      component="button"
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      sx={[
        {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          flexShrink: 0,
          borderRadius: '3.6px',
          border: `1px solid ${active ? `${hover}66` : 'rgba(35,41,52,0.7)'}`,
          bgcolor: active ? `${hover}14` : 'transparent',
          px: '8px',
          py: '4px',
          fontFamily: MONO,
          fontSize: 12,
          lineHeight: 1.35,
          textTransform: 'uppercase',
          letterSpacing: '0.12em',
          color: active ? hover : C.mutedFg,
          cursor: 'pointer',
          transition: 'border-color .15s, color .15s',
          '&:hover:not(:disabled)': { borderColor: `${hover}66`, color: hover },
          '&:disabled': { opacity: 0.45, cursor: 'not-allowed' },
          '& svg': { width: 11, height: 11 },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </Box>
  )
}

/** A bare mono link-style action: Open log, recent, Share with. */
export function TextAction({ children, onClick, color = C.mutedFg, hover = C.primary, sx, disabled, title }: { children: ReactNode; onClick?: (e: MouseEvent) => void; color?: string; hover?: string; sx?: Sx; disabled?: boolean; title?: string }) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      sx={[
        {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          flexShrink: 0,
          border: 0,
          bgcolor: 'transparent',
          p: 0,
          fontFamily: MONO,
          fontSize: 12,
          textTransform: 'uppercase',
          letterSpacing: '0.12em',
          color,
          cursor: 'pointer',
          transition: 'color .15s',
          '&:hover:not(:disabled)': { color: hover },
          '&:disabled': { opacity: 0.4, cursor: 'not-allowed' },
          '& svg': { width: 11, height: 11 },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
    </Box>
  )
}

/* ------------------------------------------------------------------ */
/* Panels and headers                                                  */
/* ------------------------------------------------------------------ */

export function Kicker({ children, color, sx }: { children: ReactNode; color?: string; sx?: Sx }) {
  return (
    <Box className="kicker" sx={[{ color: color ?? C.mutedFg }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {children}
    </Box>
  )
}

export function Panel({
  title,
  kicker,
  actions,
  children,
  accent,
  dense,
  sx,
  bodySx,
  id,
}: {
  title?: ReactNode
  kicker?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  accent?: string
  dense?: boolean
  sx?: Sx
  bodySx?: Sx
  id?: string
}) {
  return (
    <Box
      component="section"
      id={id}
      className="panel-sheen"
      sx={[
        {
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          borderRadius: '5.6px',
          border: '1px solid rgba(35,41,52,0.7)',
          bgcolor: 'rgba(17,21,29,0.5)',
          boxShadow: accent ? `inset 0 1px 0 0 ${accent}33` : 'inset 0 1px 0 0 rgba(255,255,255,0.03)',
          ...(accent ? { borderTop: `2px solid ${accent}` } : {}),
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {(title || actions) && (
        <Box component="header" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, borderBottom: '1px solid rgba(35,41,52,0.6)', px: 2, py: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            {kicker && (
              <Kicker color={accent} sx={{ mb: 0.5 }}>
                {kicker}
              </Kicker>
            )}
            {title && (
              <Box component="h2" sx={{ m: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700, fontSize: 15, textTransform: 'uppercase', letterSpacing: '0.1em', color: C.foreground }}>
                {title}
              </Box>
            )}
          </Box>
          {actions && <Box sx={{ display: 'flex', flexShrink: 0, alignItems: 'center', gap: 1 }}>{actions}</Box>}
        </Box>
      )}
      <Box sx={[{ p: dense ? 0 : 2, minWidth: 0, flex: 1 }, ...(Array.isArray(bodySx) ? bodySx : [bodySx])]}>{children}</Box>
    </Box>
  )
}

export function PageHeader({ step, title, description, actions, meta }: { step?: string; title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 2.5, alignItems: { md: 'flex-end' }, justifyContent: { md: 'space-between' }, borderBottom: '1px solid rgba(35,41,52,0.6)', pb: 3 }}>
      <Box sx={{ minWidth: 0 }}>
        {step && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <Box className="rule-rainbow" sx={{ height: 2, width: 28 }} />
            <Kicker>{step}</Kicker>
          </Box>
        )}
        <Box component="h1" sx={{ m: 0, mt: 1.25, fontWeight: 800, textTransform: 'uppercase', lineHeight: 0.95, letterSpacing: '-0.01em', fontSize: { xs: 30, md: 42 }, color: C.foreground }}>
          {title}
        </Box>
        {description && <Box component="p" sx={{ m: 0, mt: 1.5, maxWidth: 760, fontSize: 17, lineHeight: 1.6, color: C.mutedFg }}>{description}</Box>}
        {meta && <Box sx={{ mt: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>{meta}</Box>}
      </Box>
      {actions && <Box sx={{ display: 'flex', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>{actions}</Box>}
    </Box>
  )
}

/** Key and value rows in mono, as on the game data panel. */
export function Facts({ rows, sx }: { rows: [string, ReactNode][]; sx?: Sx }) {
  return (
    <Box component="dl" sx={[{ m: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {rows.map(([label, value]) => (
        <Box key={label} sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, py: 1, borderBottom: '1px solid rgba(35,41,52,0.3)', '&:last-of-type': { borderBottom: 0 } }}>
          <Box component="dt" sx={{ flexShrink: 0, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.mutedFg }}>
            {label}
          </Box>
          <Box component="dd" sx={{ m: 0, minWidth: 0, wordBreak: 'break-all', textAlign: 'right', fontFamily: MONO, fontSize: 13, color: 'rgba(236,240,244,0.9)' }}>
            {value}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

export function Empty({ title, hint, sx }: { title: ReactNode; hint?: ReactNode; sx?: Sx }) {
  return (
    <Box sx={[{ borderRadius: '3.6px', border: '1px dashed rgba(41,48,61,0.9)', bgcolor: 'rgba(0,0,0,0.2)', px: 1.5, py: 4, textAlign: 'center' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <Box component="p" sx={{ m: 0, fontSize: 15, color: C.mutedFg }}>{title}</Box>
      {hint && <Box component="p" sx={{ m: 0, mt: 1, fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(159,171,188,0.6)' }}>{hint}</Box>}
    </Box>
  )
}

/** A block of stored text: CLI output, a capture, a database error. With a Copy control. */
export function OutputBlock({ label, text, maxHeight = 260, onCopy, sx }: { label: ReactNode; text: string; maxHeight?: number | string; onCopy?: () => void; sx?: Sx }) {
  return (
    <Box sx={[{ borderRadius: '3.6px', border: '1px solid rgba(35,41,52,0.7)', bgcolor: 'rgba(0,0,0,0.45)' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, borderBottom: '1px solid rgba(35,41,52,0.5)', px: 1.5, py: 0.75 }}>
        <Box sx={{ fontFamily: MONO, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.12em', color: C.mutedFg, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</Box>
        {onCopy && <CopyAction text={text} onCopied={onCopy} />}
      </Box>
      <Box component="pre" sx={{ m: 0, maxHeight, overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', px: 1.5, py: 1.25, fontFamily: MONO, fontSize: 13, lineHeight: 1.85, color: 'rgba(236,240,244,0.85)' }}>
        {text}
      </Box>
    </Box>
  )
}

export function CopyAction({ text, onCopied }: { text: string; onCopied?: () => void }) {
  return (
    <TextAction
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => onCopied?.())
      }}
    >
      <Copy /> Copy
    </TextAction>
  )
}

export function Dot({ color, glow, size = 6 }: { color: string; glow?: boolean; size?: number }) {
  return <Box component="span" sx={{ width: size, height: size, flexShrink: 0, borderRadius: '50%', bgcolor: color, boxShadow: glow ? `0 0 8px ${color}` : undefined }} />
}

export function IconTile({ color, children, size = 28 }: { color: string; children: ReactNode; size?: number }) {
  return (
    <Box component="span" sx={{ display: 'grid', placeItems: 'center', width: size, height: size, flexShrink: 0, borderRadius: '3.6px', border: `1px solid ${color}66`, bgcolor: `${color}18`, color, '& svg': { width: size * 0.57, height: size * 0.57 } }}>
      {children}
    </Box>
  )
}
