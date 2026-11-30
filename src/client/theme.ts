import { createTheme } from '@mui/material/styles'

/**
 * The look of agents/ui, in Material UI. Dark chrome; colour belongs to the data.
 * Sizes are the rendered sizes of that design (its type scale lifts every label by 2px).
 */

export const C = {
  background: '#090b11',
  foreground: '#ecf0f4',
  card: '#11151d',
  popover: '#0e121b',
  primary: '#00f0ff',
  primaryFg: '#090d15',
  secondary: '#1c212c',
  muted: '#1b1f28',
  mutedFg: '#9fabbc',
  accent: '#11393b',
  border: '#232934',
  input: '#29303d',
  sidebar: '#07090e',
  signal: '#A5FF00',
  warn: '#FFD400',
  amber: '#FCD34D',
  danger: '#FF0055',
  violet: '#A855F7',
  violetSoft: '#C4B5FD',
  pink: '#FF3DBE',
  orange: '#FF8A1F',
}

export const RARITY: Record<string, string> = {
  common: '#E6EDF5',
  uncommon: '#3BE07A',
  rare: '#2E9BFF',
  epic: '#A855F7',
  legendary: '#FF8A1F',
  pearlescent: '#7DF9FF',
}

export const ELEMENT: Record<string, string> = {
  incendiary: '#FF4D1A',
  fire: '#FF4D1A',
  shock: '#3EC8FF',
  corrosive: '#A5FF00',
  explosive: '#FFD400',
}

export const STATUS: Record<string, string> = {
  not_started: '#9FABBC',
  drafted: '#3EC8FF',
  approved: '#00F0FF',
  exported: '#A5FF00',
  needs_attention: '#FFD400',
}

export const STATUS_LABEL: Record<string, string> = {
  not_started: 'Not started',
  drafted: 'Drafted',
  approved: 'Approved',
  exported: 'Exported',
  needs_attention: 'Needs attention',
}

export const LEVEL: Record<string, string> = {
  success: '#A5FF00',
  note: '#9FABBC',
  warning: '#FFD400',
  error: '#FF0055',
}

export const AGENT_ACCENT: Record<string, string> = {
  claude: '#FF8A3D',
  codex: '#7DD3FC',
}

export const GROUP_HUE: Record<string, string> = {
  weapon: '#FF8A1F',
  shield: '#3EC8FF',
  'grenade-mod': '#FFD400',
  'class-mod': '#A855F7',
  artifact: '#A5FF00',
  enemy: '#FF0055',
  character: '#FF8A3D',
  location: '#00F0FF',
  mission: '#FF3DBE',
  map: '#7DD3FC',
  skill: '#C4B5FD',
  manufacturer: '#E6EDF5',
  other: '#9FABBC',
}

export const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
export const SANS = "'Archivo', ui-sans-serif, system-ui, sans-serif"
export const EASE = 'cubic-bezier(0.19, 1, 0.22, 1)'

export function tint(hex: string, alpha: string): string {
  return `${hex}${alpha}`
}

export const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: C.primary, contrastText: C.primaryFg },
    secondary: { main: C.secondary, contrastText: C.foreground },
    error: { main: C.danger, contrastText: '#ffffff' },
    warning: { main: C.warn },
    success: { main: C.signal },
    background: { default: C.background, paper: C.card },
    text: { primary: C.foreground, secondary: C.mutedFg },
    divider: C.border,
  },
  shape: { borderRadius: 3.6 },
  typography: {
    fontFamily: SANS,
    fontSize: 14,
    button: { textTransform: 'none', fontWeight: 500 },
  },
  components: {
    MuiCssBaseline: { styleOverrides: { body: { backgroundColor: C.background } } },
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true, size: 'small' },
      styleOverrides: {
        root: {
          height: 36,
          padding: '0 14px',
          borderRadius: 5.6,
          fontSize: 15,
          fontWeight: 500,
          gap: 8,
          minWidth: 0,
          whiteSpace: 'nowrap',
          transition: 'background-color .15s, border-color .15s, color .15s',
          '& .MuiButton-startIcon': { margin: 0 },
          '& svg': { width: 16, height: 16 },
        },
        sizeSmall: { height: 32, padding: '0 12px', fontSize: 14 },
        contained: {
          backgroundColor: C.primary,
          color: C.primaryFg,
          fontWeight: 600,
          '&:hover': { backgroundColor: 'rgba(0,240,255,0.9)' },
        },
        outlined: {
          borderColor: C.input,
          color: C.foreground,
          backgroundColor: 'transparent',
          '&:hover': { backgroundColor: C.accent, borderColor: C.input, color: '#c2fcff' },
        },
        text: {
          color: C.mutedFg,
          '&:hover': { backgroundColor: C.accent, color: C.foreground },
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: {
          fontSize: 15,
          borderRadius: 3.6,
          backgroundColor: 'rgba(0,0,0,0.25)',
        },
        input: { '&::placeholder': { color: C.mutedFg, opacity: 1 } },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(35,41,52,0.7)' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: C.input },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: C.primary, borderWidth: 1 },
        },
        input: { padding: '8px 12px', height: 20 },
        multiline: { padding: '8px 12px' },
      },
    },
    MuiSelect: { styleOverrides: { select: { padding: '8px 12px' } } },
    MuiMenu: {
      styleOverrides: {
        paper: { backgroundColor: C.popover, border: `1px solid ${C.border}`, backgroundImage: 'none' },
      },
    },
    MuiMenuItem: { styleOverrides: { root: { fontSize: 14, '&:hover': { backgroundColor: 'rgba(255,255,255,0.04)' } } } },
    MuiDialog: {
      styleOverrides: {
        paper: {
          backgroundColor: C.card,
          backgroundImage: 'none',
          border: `1px solid ${C.border}`,
          borderRadius: 7,
          boxShadow: '0 30px 80px -20px rgba(0,0,0,0.8)',
        },
      },
    },
    MuiBackdrop: { styleOverrides: { root: { backgroundColor: 'rgba(0,0,0,0.7)' } } },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: C.popover, border: `1px solid ${C.border}`, fontSize: 12, fontFamily: MONO, color: C.foreground },
      },
    },
    MuiCheckbox: { styleOverrides: { root: { padding: 4, color: C.input, '&.Mui-checked': { color: C.primary } } } },
    MuiSwitch: {
      styleOverrides: {
        switchBase: { '&.Mui-checked': { color: C.primary }, '&.Mui-checked + .MuiSwitch-track': { backgroundColor: C.primary } },
      },
    },
  },
})
