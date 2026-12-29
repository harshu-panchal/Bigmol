const LOCAL_MEDIA_PREFIX = '/api/media/';

/**
 * Append bounded responsive width query params for local /api/media/:id assets.
 * Non-/api/media/ URLs (external URLs, static /assets/, data URIs) are returned unchanged.
 */
export const withMediaWidth = (rawUrl, width) => {
  const value = String(rawUrl || '').trim();
  if (!value || !width) return value;

  let parsed;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    parsed = new URL(value, base);
  } catch {
    return value;
  }

  if (!parsed.pathname.startsWith(LOCAL_MEDIA_PREFIX)) return value;
  parsed.searchParams.set('w', String(Math.round(width)));
  return /^https?:\/\//i.test(value) ? parsed.toString() : `${parsed.pathname}${parsed.search}${parsed.hash}`;
};

export const buildMediaSrcSet = (rawUrl, { widths = [800, 1280, 1600], defaultWidth = 1280 } = {}) => {
  const value = String(rawUrl || '').trim();
  if (!value) return { src: '', srcSet: undefined };

  const defaultSrc = withMediaWidth(value, defaultWidth);
  if (defaultSrc === value) {
    return { src: value, srcSet: undefined };
  }

  const srcSet = widths.map((w) => `${withMediaWidth(value, w)} ${w}w`).join(', ');
  return { src: defaultSrc, srcSet };
};
