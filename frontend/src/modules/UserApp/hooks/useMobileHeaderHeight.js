import { useState, useEffect } from 'react';
import { debounce } from '../../../shared/utils/helpers';

/**
 * Hook to calculate the height of the mobile header
 * This is useful for adding padding-top to mobile page content
 */
const useMobileHeaderHeight = () => {
  const [headerHeight, setHeaderHeight] = useState(64); // Default to 64px (pt-16)

  useEffect(() => {
    const calculateHeight = () => {
      const header = document.querySelector('header[class*="fixed"]');
      
      if (header) {
        setHeaderHeight(header.offsetHeight);
      }
    };

    const handleResize = debounce(calculateHeight, 120);

    // Initial calculation
    calculateHeight();

    // Recalculate on resize
    window.addEventListener('resize', handleResize);
    
    // Recalculate after delays to ensure elements are rendered
    const timeoutId = setTimeout(calculateHeight, 100);
    const timeoutId2 = setTimeout(calculateHeight, 500);

    return () => {
      window.removeEventListener('resize', handleResize);
      handleResize.cancel();
      clearTimeout(timeoutId);
      clearTimeout(timeoutId2);
    };
  }, []);

  return headerHeight;
};

export default useMobileHeaderHeight;

