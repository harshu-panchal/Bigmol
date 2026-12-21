import { useState, useEffect } from 'react';
import { debounce } from '../../../shared/utils/helpers';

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

    const handleResize = debounce(calculateHeight, 120);
    calculateHeight();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      handleResize.cancel();
    };
  }, []);

  return headerHeight;
};

export default useAdminHeaderHeight;

