/**
 * BigMol design tokens.
 * World: a wholesale market's ledger — paper stock, ink, stamped parcel labels.
 * One ink-blue accent on warm paper neutrals. Elevation from tonal steps and
 * hairlines (Material 3), not coloured shadows.
 *
 * Colours resolve through CSS variables so the admin and seller panels can
 * switch to a selected dark scheme by putting `theme-dark` on <html>.
 * The storefront never sets that class and stays light.
 */
import { createRequire } from 'module';
import plugin from 'tailwindcss/plugin';

const require = createRequire(import.meta.url);
const tw = require('tailwindcss/colors');

const STEPS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];

// Ink blue — the single accent. 600 is the action colour (4.9:1 on white).
const ink = {
  50: '#F2F4FC', 100: '#E3E8F9', 200: '#C8D1F2', 300: '#A0B0E7', 400: '#6E84D8', 500: '#3F5ACB',
  600: '#3049C2', 700: '#283C9E', 800: '#22327E', 900: '#1C2962', 950: '#131B40',
};
const inkDark = {
  50: '#161D3D', 100: '#1C2650', 200: '#26346B', 300: '#34478C', 400: '#4A61C2', 500: '#5470D6',
  600: '#5B73D8', 700: '#A0B0E7', 800: '#C8D1F2', 900: '#E3E8F9', 950: '#F2F4FC',
};

// Paper — warm-tinted neutrals for every surface, border and text.
const paper = {
  50: '#FAFAF8', 100: '#F4F3F0', 200: '#E8E7E2', 300: '#D6D4CE', 400: '#A8A59E', 500: '#6B6860',
  600: '#5B5952', 700: '#45433D', 800: '#2C2B27', 900: '#1D1C19', 950: '#121210',
};
// Dark ramp: true black, neutral greys. Page #000000, cards #0F0F0F (set in
// index.css), hairlines #262626. Not an inversion of the light ramp.
const paperDark = {
  50: '#080808', 100: '#000000', 200: '#262626', 300: '#3A3A3A', 400: '#6B6B6B', 500: '#8F8F8F',
  600: '#ADADAD', 700: '#C8C8C8', 800: '#E2E2E2', 900: '#F2F2F2', 950: '#FAFAFA',
};

const ramp5 = (r) => ({ ...r, 950: r[950] || r[900] });
const secondary = ramp5({ 50: '#FDF4EF', 100: '#FBE6DA', 200: '#F6C9B0', 300: '#EFA57F', 400: '#E47F4F', 500: '#D9622B', 600: '#BC4F1E', 700: '#963F19', 800: '#743218', 900: '#5B2915' });
const green = ramp5({ 50: '#EEF8F3', 100: '#D6EFE3', 200: '#AEDDC7', 300: '#7AC4A3', 400: '#43A57B', 500: '#16805A', 600: '#126B4B', 700: '#10573E', 800: '#0E4532', 900: '#0B3628' });
const red = ramp5({ 50: '#FCEFEE', 100: '#F8DCDA', 200: '#F0B6B1', 300: '#E58880', 400: '#D85B51', 500: '#C8372D', 600: '#A82D25', 700: '#86241E', 800: '#661C17', 900: '#4A1511' });

// Generic dark mapping for hue ramps: tints become deep containers, text
// shades become light, fills stay near their weight.
const DARK_MAP = { 50: '950', 100: '900', 200: '800', 300: '700', 400: '400', 500: '500', 600: '500', 700: '300', 800: '200', 900: '100', 950: '50' };
const autoDark = (r) => Object.fromEntries(STEPS.map((s) => [s, r[DARK_MAP[s]] || r[s]]));

// name → [light ramp, dark ramp]
const PALETTES = {
  gray: [paper, paperDark],
  primary: [ink, inkDark],
  secondary: [secondary, autoDark(secondary)],
  success: [green, autoDark(green)],
  accent: [green, autoDark(green)],
  discount: [red, autoDark(red)],
  slate: [paper, paperDark],
  ...Object.fromEntries(
    ['green', 'emerald', 'teal', 'red', 'rose', 'amber', 'yellow', 'orange', 'blue', 'sky', 'cyan', 'pink', 'lime'].map((n) => [
      n,
      [tw[n], autoDark(tw[n])],
    ]),
  ),
};

const hexToRgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
};

const varsFor = (index) =>
  Object.fromEntries(
    Object.entries(PALETTES).flatMap(([name, pair]) => STEPS.map((s) => [`--c-${name}-${s}`, hexToRgb(pair[index][s])])),
  );

const rampVar = (name, defaultStep) => ({
  ...Object.fromEntries(STEPS.map((s) => [s, `rgb(var(--c-${name}-${s}) / <alpha-value>)`])),
  ...(defaultStep ? { DEFAULT: `rgb(var(--c-${name}-${defaultStep}) / <alpha-value>)` } : {}),
});

const colorTokens = Object.fromEntries(Object.keys(PALETTES).map((n) => [n, rampVar(n, ['primary', 'secondary', 'success', 'accent', 'discount'].includes(n) ? (n === 'primary' ? '600' : '500') : null)]));

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      screens: {
        xs: '375px',
      },
      fontFamily: {
        sans: ['Figtree', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
      // Two working weights. Legacy heavy classes collapse onto them so the
      // existing `font-bold` usages read as emphasis, not shouting.
      fontWeight: {
        semibold: '600',
        bold: '600',
        extrabold: '650',
        black: '700',
      },
      colors: {
        ...colorTokens,
        // Stray purples/indigos from the old theme fold into the one accent.
        purple: colorTokens.primary,
        violet: colorTokens.primary,
        indigo: colorTokens.primary,
        background: { DEFAULT: 'rgb(var(--c-gray-100) / <alpha-value>)' },
        card: { DEFAULT: '#FFFFFF' },
        text: {
          dark: 'rgb(var(--c-gray-900) / <alpha-value>)',
          muted: 'rgb(var(--c-gray-500) / <alpha-value>)',
        },
      },
      // Quiet, neutral elevation. Big legacy shadows step down to hairline lifts.
      boxShadow: {
        sm: '0 1px 2px rgba(29, 28, 25, 0.05)',
        DEFAULT: '0 1px 2px rgba(29, 28, 25, 0.06), 0 1px 1px rgba(29, 28, 25, 0.03)',
        md: '0 2px 6px rgba(29, 28, 25, 0.06), 0 1px 2px rgba(29, 28, 25, 0.04)',
        lg: '0 4px 12px rgba(29, 28, 25, 0.07), 0 1px 3px rgba(29, 28, 25, 0.05)',
        xl: '0 8px 24px rgba(29, 28, 25, 0.08), 0 2px 6px rgba(29, 28, 25, 0.04)',
        '2xl': '0 16px 40px rgba(29, 28, 25, 0.10), 0 4px 10px rgba(29, 28, 25, 0.05)',
        inner: 'inset 0 1px 2px rgba(29, 28, 25, 0.06)',
      },
      // Material 3 shape scale.
      borderRadius: {
        md: '8px',
        lg: '10px',
        xl: '12px',
        '2xl': '16px',
        '3xl': '20px',
      },
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.2, 0, 0, 1)',
        standard: 'cubic-bezier(0.2, 0, 0, 1)',
        decelerate: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
      },
      transitionDuration: {
        DEFAULT: '150ms',
      },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': varsFor(0),
        '.theme-dark': varsFor(1),
      });
    }),
  ],
};
