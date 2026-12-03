import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Component that scrolls to top on route change
 * Works for both desktop and mobile views
 */
const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    // Scroll window to top (for desktop and mobile)
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant', // Use 'instant' for immediate scroll, or 'smooth' for animated
    });

    // Also handle scrollable panel containers marked with [data-scroll-container]
    const frameId = requestAnimationFrame(() => {
      const scrollableContainers = document.querySelectorAll('[data-scroll-container]');
      scrollableContainers.forEach((container) => {
        container.scrollTo({
          top: 0,
          left: 0,
          behavior: 'instant',
        });
      });
    });
    return () => cancelAnimationFrame(frameId);
  }, [pathname]);

  return null;
};

export default ScrollToTop;

