import { useState, useEffect } from 'react';

/**
 * Hook to calculate the height of the admin header
 * Default is 64px (h-16) to avoid layout shift on initial render
 */
const useAdminHeaderHeight = () => {
  const [headerHeight, setHeaderHeight] = useState(64);

  useEffect(() => {
    const calculateHeight = () => {
      const header = document.querySelector('header[class*="fixed"][class*="top-0"]') || document.querySelector('header.fixed');
      if (header) {
        const height = header.offsetHeight;
        if (height > 0) {
          setHeaderHeight((prev) => (Math.abs(prev - height) > 2 ? height : prev));
        }
      }
    };

    calculateHeight();
    window.addEventListener('resize', calculateHeight);

    return () => {
      window.removeEventListener('resize', calculateHeight);
    };
  }, []);

  return headerHeight;
};

export default useAdminHeaderHeight;

