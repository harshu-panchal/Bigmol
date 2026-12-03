import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPrice } from '../../shared/utils/helpers';
import { buildMediaSrcSet } from '../../shared/utils/mediaUrl';
import { isExternalLink } from '../lib/catalog';
import { useIsDesktop } from '../ui';
import './MarketplaceHero.css';

const HERO_STANDIN = {
  src: '/assets/img/photo-f154176708-1280.jpg',
  srcSet:
    '/assets/img/photo-f154176708-500.jpg 500w, /assets/img/photo-f154176708-960.jpg 960w, /assets/img/photo-f154176708-1280.jpg 1280w',
  webpSrcSet:
    '/assets/img/photo-f154176708-500.webp 500w, /assets/img/photo-f154176708-960.webp 960w, /assets/img/photo-f154176708-1280.webp 1280w',
  avifSrcSet:
    '/assets/img/photo-f154176708-500.avif 500w, /assets/img/photo-f154176708-960.avif 960w, /assets/img/photo-f154176708-1280.avif 1280w',
  sizes: '(max-width: 639px) 167vw, 100vw',
  width: 1280,
  height: 962,
  alt: 'Sunlight across birch studio shelves stacked with stoneware vessels and workshop tables',
};

const HEADLINE_LINES = [
  { text: 'Everyday goods from', italic: false },
  { text: 'Indian shops', italic: true },
];

const ActionArrow = () => (
  <svg className="bm-arrow" viewBox="0 0 12 12" aria-hidden="true">
    <path className="bm-arrow__stem" d="M1 6h8" />
    <path className="bm-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
  </svg>
);

const shouldAnimateEntrance = () => {
  if (typeof window === 'undefined') return false;
  if (/HeadlessChrome/.test(navigator.userAgent)) return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
};

/**
 * Full-bleed marketplace hero:
 * - Clean edge-to-edge hero photograph (custom Admin upload, active banner, or default studio shot)
 * - Glossy luminous typography & liquid-glass CTA buttons directly over the calm left side of the image
 * - Hidden below 768px where the quick-commerce mobile app view takes over
 */
const MarketplaceHero = ({
  shipping,
  returnWindowDays = 7,
  heroBanner,
  heroImage = '',
  heroReady = true,
  dealsOn = true,
}) => {
  const isDesktop = useIsDesktop('(min-width: 768px)');
  const animate = useMemo(() => shouldAnimateEntrance(), []);
  const [bgFailed, setBgFailed] = useState(false);

  const handleLocalPointerMove = useCallback((e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pctX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const pctY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    target.style.setProperty('--bm-hx', `${pctX.toFixed(1)}%`);
    target.style.setProperty('--bm-bx', `${pctX.toFixed(1)}%`);
    target.style.setProperty('--bm-by', `${pctY.toFixed(1)}%`);
  }, []);

  const freeThreshold = Number(shipping?.freeShippingThreshold) > 0 ? Number(shipping.freeShippingThreshold) : 499;
  const minDays = Number(shipping?.defaultTransitDays?.min) || 3;
  const maxDays = Number(shipping?.defaultTransitDays?.max) || 6;

  const hasCustomBanner = Boolean(heroBanner?.image);
  const uploadedHeroUrl = String(heroImage || '').trim();
  const customBgUrl = uploadedHeroUrl || (hasCustomBanner ? heroBanner.image : '');

  useEffect(() => {
    setBgFailed(false);
  }, [customBgUrl]);

  const activeCustomUrl = !bgFailed ? customBgUrl : '';
  const showBgImage = isDesktop && (Boolean(activeCustomUrl) || heroReady);
  const customMedia = useMemo(
    () => (activeCustomUrl ? buildMediaSrcSet(activeCustomUrl, { widths: [800, 1280, 1600], defaultWidth: 1280 }) : { src: '', srcSet: undefined }),
    [activeCustomUrl],
  );

  const headline = hasCustomBanner && heroBanner.title ? heroBanner.title : null;
  const lead =
    hasCustomBanner && heroBanner.subtitle
      ? heroBanner.subtitle
      : `Cookware, studio audio, selvedge denim and skincare from independent Indian stores · Free delivery over ${formatPrice(freeThreshold)} in ${minDays}–${maxDays} days with ${returnWindowDays}-day returns.`;

  const primaryHref = hasCustomBanner && heroBanner.link ? heroBanner.link : '/categories';
  const primaryLabel = hasCustomBanner && heroBanner.link ? 'See collection' : 'See categories';
  const primaryExternal = isExternalLink(primaryHref);

  const secondaryHref = dealsOn ? '/daily-deals' : '/new-arrivals';
  const secondaryLabel = dealsOn ? 'See daily deals' : 'See new arrivals';

  if (!isDesktop) return null;

  return (
    <section
      className="bm-hero hero hero--photo"
      data-enter
      data-calm="left"
      data-animate={animate ? 'true' : 'false'}
      aria-labelledby="hero-h"
    >
      <div className="bm-hero__bg-wrap">
        {showBgImage && (
          activeCustomUrl ? (
            <img
              key={activeCustomUrl}
              className="bm-hero__bg"
              src={customMedia.src}
              srcSet={customMedia.srcSet}
              sizes={customMedia.srcSet ? '100vw' : undefined}
              alt={hasCustomBanner ? heroBanner.title || 'Featured marketplace collection' : 'BigMol storefront hero background'}
              fetchPriority="high"
              loading="eager"
              decoding="sync"
              onError={() => setBgFailed(true)}
              data-source="client"
              data-subject="marketplace-studio"
            />
          ) : (
            <picture key="stand-in" className="block w-full h-full">
              <source type="image/avif" srcSet={HERO_STANDIN.avifSrcSet} sizes={HERO_STANDIN.sizes} />
              <source type="image/webp" srcSet={HERO_STANDIN.webpSrcSet} sizes={HERO_STANDIN.sizes} />
              <img
                className="bm-hero__bg"
                src={HERO_STANDIN.src}
                srcSet={HERO_STANDIN.srcSet}
                sizes={HERO_STANDIN.sizes}
                width={HERO_STANDIN.width}
                height={HERO_STANDIN.height}
                alt={HERO_STANDIN.alt}
                fetchPriority="high"
                loading="eager"
                decoding="sync"
                data-source="stand-in"
                data-subject="marketplace-studio"
              />
            </picture>
          )
        )}
        <div className="bm-hero__scrim" aria-hidden="true" />
      </div>

      <div className="bm-hero__body max-w-[1320px] mx-auto px-4 sm:px-6 xl:px-8">
        <div className="bm-hero__stage">
          <h1 id="hero-h" className="bm-hero__h1" onPointerMove={handleLocalPointerMove}>
            {headline ? (
              <span className="bm-hero__line-mask">
                <span className="bm-hero__line-inner bm-hero__gloss-text" style={{ '--line-idx': 0 }}>
                  {headline}
                </span>
              </span>
            ) : (
              HEADLINE_LINES.map((line, i) => (
                <span key={line.text} className="block bm-hero__line-mask">
                  <span
                    className={`bm-hero__line-inner bm-hero__gloss-text ${line.italic ? 'bm-hero__gloss-accent italic' : ''}`}
                    style={{ '--line-idx': i }}
                  >
                    {line.text}
                  </span>
                </span>
              ))
            )}
          </h1>

          <p className="bm-hero__step bm-hero__lead mt-4 tabular-nums" style={{ '--step-idx': 0 }}>
            {lead}
          </p>

          <div
            className="bm-hero__step mt-7 flex flex-wrap items-center gap-3.5"
            style={{ '--step-idx': 1 }}
          >
            {primaryExternal ? (
              <a
                href={primaryHref}
                target="_blank"
                rel="noopener noreferrer"
                onPointerMove={handleLocalPointerMove}
                className="bm-hero-btn bm-hero-btn--gloss-primary inline-flex h-12 px-7 items-center justify-center gap-2 rounded-full text-white text-[15px] font-semibold whitespace-nowrap"
              >
                <span className="relative z-10">{primaryLabel}</span>
                <ActionArrow />
              </a>
            ) : (
              <Link
                to={primaryHref}
                onPointerMove={handleLocalPointerMove}
                className="bm-hero-btn bm-hero-btn--gloss-primary inline-flex h-12 px-7 items-center justify-center gap-2 rounded-full text-white text-[15px] font-semibold whitespace-nowrap"
              >
                <span className="relative z-10">{primaryLabel}</span>
                <ActionArrow />
              </Link>
            )}

            <Link
              to={secondaryHref}
              onPointerMove={handleLocalPointerMove}
              className="bm-hero-btn bm-hero-btn--gloss-secondary inline-flex h-12 px-7 items-center justify-center rounded-full text-white text-[15px] font-semibold whitespace-nowrap"
            >
              <span className="relative z-10">{secondaryLabel}</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};

export default MarketplaceHero;
