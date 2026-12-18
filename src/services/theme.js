// Applies the user's appearance choices by overriding CSS variables on the root
// element. Light/dark neutrals come from index.css; here we set the accent group
// (the same in both modes) and the light/dark mode attribute. The choice is also
// cached in localStorage so it can be applied synchronously on the next launch,
// before React renders, avoiding a flash of the wrong theme.

// Each accent overrides the primary group plus the dark "spotlight" panel and
// its muted accent text, so the whole app stays cohesive per colour.
export const ACCENTS = [
  { key: 'green', label: 'Forest', primary: '#0E6E4F', hover: '#0B5940', surface: '#10241C', a1: '#4FA57F', a2: '#7FD1A8', a3: '#9DB8AC' },
  { key: 'teal', label: 'Teal', primary: '#0F766E', hover: '#0B5C56', surface: '#0C2422', a1: '#4FB0A6', a2: '#7FD8CE', a3: '#9DC0BB' },
  { key: 'blue', label: 'Ocean', primary: '#2563EB', hover: '#1D4FBE', surface: '#111A2E', a1: '#6C9BF5', a2: '#A8C5FB', a3: '#A6B4CC' },
  { key: 'indigo', label: 'Indigo', primary: '#5B4BC4', hover: '#473A9E', surface: '#1A162E', a1: '#9384E0', a2: '#BFB4F0', a3: '#B2AACC' },
  { key: 'plum', label: 'Plum', primary: '#9333A8', hover: '#762987', surface: '#26132B', a1: '#C069D3', a2: '#DFA8E8', a3: '#C5A6CC' },
  { key: 'amber', label: 'Amber', primary: '#B5701E', hover: '#8F5715', surface: '#2B1D0E', a1: '#D79A4F', a2: '#EFC98A', a3: '#CCBDA6' },
  { key: 'rose', label: 'Rose', primary: '#C2185B', hover: '#9C1249', surface: '#2E1119', a1: '#E06A93', a2: '#F2A8C0', a3: '#CCA6B2' },
];

export const MODES = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

// Themes ("skins") are a separate dial from mode and accent. Mode is light/dark
// and accent is a hue — neither changes the app's PERSONALITY, which is why
// seven accents still only ever looked like one app in seven colours. A skin
// swaps the neutrals, the border weight and the elevation together, so Carbon
// and Serene read as genuinely different products rather than re-tints.
//
// This rides the existing `data-surface` attribute and keeps the original two
// keys ('standard', 'glass') so every saved preference keeps its meaning —
// 'standard' is simply now presented as "Paper".
//
// Skins work on every screen, including ones not yet migrated to the UI
// primitives, because they only move CSS variables that all screens already
// read through theme/tokens.js.
export const SURFACES = [
  { key: 'aurora', label: 'Aurora', hint: 'Soft gradients and floating navigation' },
  { key: 'standard', label: 'Paper', hint: 'Warm and calm — the original look' },
  { key: 'carbon', label: 'Carbon', hint: 'True black, built for OLED' },
  { key: 'glass', label: 'Frosted glass', hint: 'Translucent, accent-tinted depth' },
  { key: 'neo', label: 'Neo', hint: 'High contrast, heavy borders' },
  { key: 'serene', label: 'Serene', hint: 'Soft, low contrast, roomy' },
  { key: 'clay', label: 'Clay', hint: 'Puffy, tactile, accent-tinted' },
  { key: 'soft', label: 'Soft', hint: 'Neomorphic — surfaces melt into the background' },
  { key: 'liquid', label: 'Liquid Glass', hint: 'Refracting glass that catches the light as you tilt' },
  { key: 'spatial', label: 'Spatial', hint: 'Floating panels on layered depth planes' },
];

// Skins that define their own light/dark treatment and shouldn't be re-tinted
// by the mode dial. Carbon is black by definition; offering it a "light" mode
// would just produce a broken grey app.
export const FIXED_DARK_SURFACES = ['carbon'];

// Motion level is a three-way dial. 'on' = full (screen transitions + press
// feedback), 'reduced' = calm (no screen slide, keep the small tactile press),
// 'off' = nothing moves. Stored as the historical key 'on' so older saves keep
// working. Haptics (APK) will later ride the same choice.
export const MOTIONS = [
  { key: 'on', label: 'On' },
  { key: 'reduced', label: 'Reduced' },
  { key: 'off', label: 'Off' },
];

// Whole-UI comfort scale (accessibility). Applied as a `zoom` multiplier on the
// app shell so type, spacing and controls all grow together. 'default' is 1×.
export const FONT_SCALES = [
  { key: 'small', label: 'Small', value: 0.92 },
  { key: 'default', label: 'Default', value: 1 },
  { key: 'large', label: 'Large', value: 1.12 },
  { key: 'xl', label: 'Larger', value: 1.24 },
];

const CACHE_KEY = 'bt-theme';
const DEFAULTS = { mode: 'system', accent: 'indigo', surface: 'aurora' };

// Display preferences that live outside colour/theme — motion level, comfort
// scale and the privacy blur. Cached separately so they can be applied before
// the first paint (a font-scale flash would be visible), with the database
// staying authoritative once it loads. Mirrors the theme-cache pattern above.
const DISPLAY_KEY = 'bt-display';
// depth defaults to the SAFE tier, never the best-looking one. The real value
// is picked once on first run by sniffing the device (services/depth.js) and
// stored; until then, and on any device we can't read, the app stays cheap.
const DISPLAY_DEFAULTS = { motion: 'on', fontScale: 'default', privacy: false, depth: 'balanced' };

export function applyDisplay({ motion, fontScale, privacy, depth } = {}) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const next = { ...loadCachedDisplay() };

  if (motion !== undefined) {
    root.setAttribute('data-motion', motion);
    next.motion = motion;
  }
  if (fontScale !== undefined) {
    const fs = FONT_SCALES.find((x) => x.key === fontScale) || FONT_SCALES[1];
    root.style.setProperty('--bt-font-scale', String(fs.value));
    next.fontScale = fontScale;
  }
  if (privacy !== undefined) {
    if (privacy) root.setAttribute('data-private', '1');
    else root.removeAttribute('data-private');
    next.privacy = !!privacy;
  }
  // Effects tier for the glass/spatial skins. Cached alongside the other
  // display preferences so it lands before the first paint — a screen that
  // renders at max and then drops to balanced a moment later would flash every
  // blur in the app off at once.
  if (depth !== undefined) {
    root.setAttribute('data-depth', depth);
    next.depth = depth;
  }

  try { localStorage.setItem(DISPLAY_KEY, JSON.stringify(next)); } catch { /* private mode */ }
}

export function loadCachedDisplay() {
  try {
    const v = JSON.parse(localStorage.getItem(DISPLAY_KEY));
    if (v && typeof v === 'object') return { ...DISPLAY_DEFAULTS, ...v };
  } catch { /* ignore */ }
  return { ...DISPLAY_DEFAULTS };
}

export function applyTheme({ mode = 'system', accent = 'indigo', surface = 'aurora' } = {}) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (mode === 'light' || mode === 'dark') root.setAttribute('data-theme', mode);
  else root.removeAttribute('data-theme'); // system → follow prefers-color-scheme

  // Paper ('standard') leaves the DOM untouched so the original styling path is
  // completely unaffected; every other skin stamps its key.
  if (surface && surface !== 'standard') root.setAttribute('data-surface', surface);
  else root.removeAttribute('data-surface');

  const a = ACCENTS.find((x) => x.key === accent) || ACCENTS[0];
  const s = root.style;
  s.setProperty('--aurora-accent', a.primary);
  s.setProperty('--c-primary', a.primary);
  s.setProperty('--c-primaryHover', a.hover);
  s.setProperty('--c-primaryTint', a.primary + '1F'); // 12% alpha tint
  s.setProperty('--c-surfaceDark', a.surface);
  s.setProperty('--c-accentGreen1', a.a1);
  s.setProperty('--c-accentGreen2', a.a2);
  s.setProperty('--c-accentGreen3', a.a3);
  // Native controls (date pickers, scrollbars) follow this in system mode.
  // A fixed-dark skin overrides the mode dial — Carbon is black whatever the
  // OS says, so its date pickers must be too.
  s.colorScheme = FIXED_DARK_SURFACES.includes(surface)
    ? 'dark'
    : mode === 'dark' ? 'dark' : mode === 'light' ? 'light' : 'light dark';

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', a.primary);

  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ mode, accent, surface })); } catch { /* private mode */ }
}

// Read the cached choice for an instant, flash-free apply at startup. The
// authoritative values come from the database once it loads.
export function loadCachedTheme() {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (v && typeof v.mode === 'string' && typeof v.accent === 'string') {
      return { surface: 'aurora', ...v }; // default surface for pre-existing caches
    }
  } catch { /* ignore */ }
  return { ...DEFAULTS };
}
