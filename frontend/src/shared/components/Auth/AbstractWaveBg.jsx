import { useId } from 'react';

const PALETTES = {
  primary: {
    baseTop: '#FFFFFF',
    baseStart: '#FAFAF8',
    baseEnd: '#F2F4FC',
    wave1A: '#E9EEF9',
    wave1B: '#F2F4FC',
    wave2A: '#C8D1F2',
    wave2B: '#DDE4FA',
    wave3A: '#3049C2',
    wave3B: '#5B73D8',
    wave4A: '#1C2962',
    wave4B: '#283C9E',
  },
  primaryDark: {
    baseTop: '#000000',
    baseStart: '#03050B',
    baseEnd: '#070C1A',
    wave1A: '#0A1124',
    wave1B: '#060A16',
    wave2A: '#111C3B',
    wave2B: '#0C142B',
    wave3A: '#1E316A',
    wave3B: '#16244F',
    wave4A: '#2D4794',
    wave4B: '#1F336E',
  },
  vendor: {
    baseTop: '#FFFFFF',
    baseStart: '#FAFAF8',
    baseEnd: '#EEF8F3',
    wave1A: '#E2F3EB',
    wave1B: '#F2FAF6',
    wave2A: '#AEDDC7',
    wave2B: '#D6EFE3',
    wave3A: '#16805A',
    wave3B: '#43A57B',
    wave4A: '#0B3628',
    wave4B: '#10573E',
  },
  vendorDark: {
    baseTop: '#000000',
    baseStart: '#030705',
    baseEnd: '#06110C',
    wave1A: '#0A1912',
    wave1B: '#050E0A',
    wave2A: '#10291D',
    wave2B: '#0B1D14',
    wave3A: '#164532',
    wave3B: '#103526',
    wave4A: '#1F6347',
    wave4B: '#164934',
  },
};

// Landscape waves for tablet/desktop (stretched to fill the viewport).
const DESKTOP = {
  viewBox: '0 0 1440 900',
  w: 1440,
  h: 900,
  aspect: 'none',
  paths: [
    'M -40 920 C 120 710, 310 620, 600 570 C 890 520, 960 220, 1175 -30 L 1480 -30 L 1480 920 Z',
    'M 85 920 C 260 730, 445 655, 730 595 C 1015 535, 1085 235, 1280 -30 L 1480 -30 L 1480 920 Z',
    'M 210 920 C 390 745, 595 685, 865 612 C 1105 548, 1175 260, 1348 -30 L 1480 -30 L 1480 920 Z',
    'M 380 920 C 555 772, 760 725, 1005 636 C 1210 562, 1280 315, 1418 -30 L 1480 -30 L 1480 920 Z',
  ],
};

// Portrait waves for phones: drawn for a tall screen and cropped (not stretched),
// kept low and to the right so headers and forms stay on the light area.
const MOBILE = {
  viewBox: '0 0 400 900',
  w: 400,
  h: 900,
  aspect: 'xMidYMax slice',
  paths: [
    'M -20 920 C 40 770, 140 705, 260 665 C 360 630, 395 520, 420 400 L 420 920 Z',
    'M 30 920 C 95 795, 185 740, 290 705 C 375 676, 402 590, 420 505 L 420 920 Z',
    'M 95 920 C 155 825, 235 778, 322 748 C 386 726, 406 665, 420 605 L 420 920 Z',
    'M 175 920 C 225 855, 292 815, 362 795 C 396 785, 411 745, 420 705 L 420 920 Z',
  ],
};

const WaveSvg = ({ shape, p, uid, opacities, className }) => (
  <svg
    viewBox={shape.viewBox}
    preserveAspectRatio={shape.aspect}
    className={`w-full h-full ${className}`}
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id={`bg-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor={p.baseTop} />
        <stop offset="55%" stopColor={p.baseStart} />
        <stop offset="100%" stopColor={p.baseEnd} />
      </linearGradient>
      <linearGradient id={`w1-${uid}`} x1="15%" y1="90%" x2="95%" y2="5%">
        <stop offset="0%" stopColor={p.wave1B} />
        <stop offset="100%" stopColor={p.wave1A} />
      </linearGradient>
      <linearGradient id={`w2-${uid}`} x1="10%" y1="95%" x2="95%" y2="10%">
        <stop offset="0%" stopColor={p.wave2B} />
        <stop offset="100%" stopColor={p.wave2A} />
      </linearGradient>
      <linearGradient id={`w3-${uid}`} x1="15%" y1="95%" x2="95%" y2="5%">
        <stop offset="0%" stopColor={p.wave3B} />
        <stop offset="100%" stopColor={p.wave3A} />
      </linearGradient>
      <linearGradient id={`w4-${uid}`} x1="25%" y1="95%" x2="95%" y2="15%">
        <stop offset="0%" stopColor={p.wave4B} />
        <stop offset="100%" stopColor={p.wave4A} />
      </linearGradient>
    </defs>

    <rect width={shape.w} height={shape.h} fill={`url(#bg-${uid})`} />
    {shape.paths.map((d, i) => (
      <path key={i} d={d} fill={`url(#w${i + 1}-${uid})`} opacity={opacities[i]} />
    ))}
  </svg>
);

/**
 * Decorative abstract fluid-wave backdrop aligned with BigMol's paper & ink palette.
 * Set `subtle` inside dashboard panels and storefronts so bare headings, tables,
 * and product shelves preserve high contrast across every viewport corner.
 * Phones get a portrait wave set; md and up keep the landscape one.
 */
const AbstractWaveBg = ({ variant = 'primary', subtle = false, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const p = PALETTES[variant] || PALETTES.primary;
  const isDark = variant.endsWith('Dark');
  const opacities = subtle
    ? isDark
      ? [0.9, 0.85, 0.55, 0.42]
      : [0.85, 0.55, 0.16, 0.12]
    : [0.92, 0.9, 1, 1];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none fixed inset-0 z-0 overflow-hidden ${className}`}
    >
      {/* Separate gradient ids per svg: a display:none svg's defs don't paint in Chrome. */}
      <WaveSvg shape={MOBILE} p={p} uid={`${uid}m`} opacities={opacities} className="block md:hidden" />
      <WaveSvg shape={DESKTOP} p={p} uid={`${uid}d`} opacities={opacities} className="hidden md:block" />
    </div>
  );
};

export default AbstractWaveBg;
