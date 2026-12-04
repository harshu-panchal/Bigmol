import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

const canAnimateMotion = () => {
  if (typeof window === 'undefined') return false;
  if (/HeadlessChrome/.test(navigator.userAgent)) return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
};

/**
 * Keyed container around <Outlet /> so route changes glide in smoothly
 * with the hero's easing curve while keeping surrounding navbars & sidebars mounted.
 */
export const RoutePageFrame = ({ children, className = '' }) => {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className={`bm-page-enter w-full min-w-0 ${className}`}>
      {children}
    </div>
  );
};

/**
 * Content-shaped skeleton used inside <Suspense> within panel/storefront layouts
 * so navigation never blanks out the header/sidebar with a sudden spinner.
 */
export const RouteContentSkeleton = ({ compact = false }) => (
  <div
    aria-busy="true"
    aria-label="Loading page content"
    className={compact ? 'space-y-4 py-2' : 'max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6'}
  >
    <div className="h-24 rounded-2xl bg-gray-200/70 relative overflow-hidden">
      <div className="absolute inset-0 shimmer" />
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="h-32 sm:h-44 rounded-2xl bg-gray-200/65 relative overflow-hidden">
          <div className="absolute inset-0 shimmer" />
        </div>
      ))}
    </div>
  </div>
);

/**
 * Scroll-triggered section wrapper with hero-inspired entrance timing
 * plus optional `content-visibility: auto` isolation for off-screen sections.
 */
export const RevealSection = ({
  children,
  className = '',
  eager = false,
  defer = false,
}) => {
  const ref = useRef(null);
  const [revealed, setRevealed] = useState(() => eager || !canAnimateMotion());

  useEffect(() => {
    if (revealed) return undefined;
    const node = ref.current;
    if (!node || typeof IntersectionObserver !== 'function') {
      setRevealed(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px 0px', threshold: 0.01 },
    );
    observer.observe(node);
    const safetyTimer = window.setTimeout(() => setRevealed(true), 1400);
    return () => {
      observer.disconnect();
      window.clearTimeout(safetyTimer);
    };
  }, [revealed]);

  const spacingClass = /\bmt-/.test(className) ? '' : 'mt-6 sm:mt-14';

  return (
    <section
      ref={ref}
      data-revealed={revealed ? 'true' : 'false'}
      className={`${spacingClass} ${eager ? '' : 'bm-reveal-stage'} ${defer ? 'bm-section-defer' : ''} ${className}`.trim()}
    >
      {children}
    </section>
  );
};
