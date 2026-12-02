import { getContrastInk } from '../utils/wheelMath.js'

export const PALETTES = [
  {
    id: 'kinetic-orbit',
    name: 'Kinetic Orbit',
    colors: ['#C4FF62', '#356B62', '#13766C', '#D6B585', '#285149', '#7EBFB0'],
  },
  {
    id: 'mint-signal',
    name: 'Mint Signal',
    colors: ['#68E3C1', '#1D4D45', '#C4FF62', '#2E7D70', '#E8F3EF', '#13403A'],
  },
  {
    id: 'champagne-slate',
    name: 'Champagne & Slate',
    colors: ['#D6B585', '#283F44', '#E6CFA9', '#192C2B', '#8FAEA6', '#466B64'],
  },
  {
    id: 'ice-meridian',
    name: 'Ice Meridian',
    colors: ['#7DD3FC', '#1E3A5F', '#BAE6FD', '#0F2942', '#38BDF8', '#334E68'],
  },
  {
    id: 'editorial-paper',
    name: 'Editorial Ink',
    colors: ['#1F6E58', '#D6B585', '#2E4039', '#8EB8A5', '#4B645A', '#C4FF62'],
  },
]

function withPrimaryInk(tokens) {
  return {
    ...tokens,
    primaryInk: tokens.primaryInk || getContrastInk(tokens.primary),
  }
}

export const THEMES = {
  'kinetic-orbit': {
    id: 'kinetic-orbit',
    name: 'Kinetic Orbit',
    kind: 'dark',
    description: 'Original dark petrol, soft mint lighting, and ion-lime precision.',
    tokens: withPrimaryInk({
      background: '#080F13',
      surface: '#111E20',
      raised: '#192C2B',
      border: '#2D473E',
      primary: '#C4FF62',
      primaryInk: '#080F13',
      secondary: '#68E3C1',
      champagne: '#D6B585',
      text: '#E8F3EF',
      muted: '#A3B9B1',
    }),
  },
  paper: {
    id: 'paper',
    name: 'Paper',
    kind: 'light',
    description: 'Warm editorial alabaster with deep forest ink.',
    tokens: withPrimaryInk({
      background: '#F4F1EA',
      surface: '#FCFBF8',
      raised: '#ECE7DC',
      border: '#85988A',
      primary: '#275840',
      primaryInk: '#FCFBF8',
      secondary: '#166D5B',
      champagne: '#875C28',
      text: '#192D28',
      muted: '#4E665A',
    }),
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    kind: 'dark',
    description: 'Deep marine ink with crisp ice-blue instrumentation.',
    tokens: withPrimaryInk({
      background: '#080E19',
      surface: '#142032',
      raised: '#20314B',
      border: '#506C87',
      primary: '#B8E3FF',
      primaryInk: '#080E19',
      secondary: '#81C9E9',
      champagne: '#DCC49A',
      text: '#E9F4FF',
      muted: '#A3BAD2',
    }),
  },
  aurora: {
    id: 'aurora',
    name: 'Aurora',
    kind: 'dark',
    description: 'Deep boreal teal with mint-glacier luminescence.',
    tokens: withPrimaryInk({
      background: '#091B1C',
      surface: '#122B2D',
      raised: '#20413D',
      border: '#416B60',
      primary: '#A2F6CD',
      secondary: '#82DFEA',
      champagne: '#DCC79B',
      text: '#F2FFF9',
      muted: '#AED2C5',
    }),
  },
  'solar-flare': {
    id: 'solar-flare',
    name: 'Solar Flare',
    kind: 'dark',
    description: 'Warm obsidian umber with amber solar brass.',
    tokens: withPrimaryInk({
      background: '#1B1611',
      surface: '#292019',
      raised: '#3A2C20',
      border: '#735738',
      primary: '#FFD375',
      secondary: '#FFA983',
      champagne: '#E7C59C',
      text: '#FFF1DB',
      muted: '#D5B99D',
    }),
  },
  'retro-editorial': {
    id: 'retro-editorial',
    name: 'Retro Editorial',
    kind: 'light',
    description: 'Tactile newsprint cream with terracotta & pine accents.',
    tokens: withPrimaryInk({
      background: '#F3E6D2',
      surface: '#FFF4E4',
      raised: '#E7D4BB',
      border: '#A78D70',
      primary: '#8A3D2A',
      primaryInk: '#FFF4E4',
      secondary: '#2D655C',
      champagne: '#795120',
      text: '#332923',
      muted: '#6A574A',
    }),
  },
  'cyber-iris': {
    id: 'cyber-iris',
    name: 'Cyber Iris',
    kind: 'dark',
    description: 'Indigo twilight slate with cool iris and mint contrast.',
    tokens: withPrimaryInk({
      background: '#141324',
      surface: '#201E35',
      raised: '#302C49',
      border: '#615A83',
      primary: '#C9B5FF',
      secondary: '#B0F4DC',
      champagne: '#E8C891',
      text: '#F5F0FF',
      muted: '#C0B8D8',
    }),
  },
  custom: {
    id: 'custom',
    name: 'Custom Palette',
    kind: 'dark',
    description: 'Define your own surface, accent, and ink tones.',
    tokens: withPrimaryInk({
      background: '#080F13',
      surface: '#111E20',
      raised: '#192C2B',
      border: '#2D473E',
      primary: '#C4FF62',
      primaryInk: '#080F13',
      secondary: '#68E3C1',
      champagne: '#D6B585',
      text: '#E8F3EF',
      muted: '#A3B9B1',
    }),
  },
}

export const DEFAULT_CUSTOM_PALETTE = {
  background: '#080F13',
  surface: '#111E20',
  raised: '#192C2B',
  border: '#2D473E',
  primary: '#C4FF62',
  secondary: '#68E3C1',
  champagne: '#D6B585',
  text: '#E8F3EF',
  muted: '#A3B9B1',
}

export const SPIN_SPEEDS = {
  instant: { id: 'instant', label: 'Instant', durationMs: 0, extraTurns: 0 },
  quick: { id: 'quick', label: 'Quick', durationMs: 1800, extraTurns: 3 },
  standard: { id: 'standard', label: 'Standard', durationMs: 4200, extraTurns: 6 },
  dramatic: { id: 'dramatic', label: 'Dramatic', durationMs: 6800, extraTurns: 9 },
}

export const RIM_STYLES = [
  { id: 'precision', label: 'Precision Ticks' },
  { id: 'minimal', label: 'Clean Ring' },
  { id: 'champagne', label: 'Champagne Bezel' },
]

export const RIM_THICKNESSES = [
  { id: 'thin', label: 'Sleek', strokeWidth: 20 },
  { id: 'standard', label: 'Standard', strokeWidth: 27.5 },
  { id: 'bold', label: 'Heavy Machined', strokeWidth: 34 },
]

export const POINTER_STYLES = [
  { id: 'orbit', label: 'Orbit Wedge' },
  { id: 'needle', label: 'Calibrated Needle' },
  { id: 'beacon', label: 'Ion Beacon' },
]

export const HUB_STYLES = [
  { id: 'original', label: 'Whirlix Original' },
  { id: 'minimal', label: 'Minimal Ring' },
  { id: 'champagne', label: 'Champagne Crest' },
]

export const FONT_SCALES = [
  { id: 'compact', label: 'Compact', value: 0.94 },
  { id: 'standard', label: 'Standard', value: 1 },
  { id: 'relaxed', label: 'Large', value: 1.08 },
]

export const FONT_FAMILIES = [
  {
    id: 'geometric',
    label: 'Kinetic Grotesk (Default)',
    display: "'Space Grotesk', 'Aptos Display', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif",
    sans: "'Inter', 'Aptos', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  {
    id: 'editorial',
    label: 'Editorial Serif Display',
    display: "'Georgia', 'Charter', 'Times New Roman', serif",
    sans: "'Inter', 'Aptos', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  {
    id: 'mono',
    label: 'Instrument Monospace',
    display: "'JetBrains Mono', 'Cascadia Code', 'SF Mono', ui-monospace, monospace",
    sans: "'Inter', 'Aptos', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif",
  },
]
