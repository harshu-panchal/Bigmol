import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { FiSearch, FiShoppingBag } from 'react-icons/fi';
import { useCartStore, useUIStore } from '../../../../shared/store/useStore';
import { appLogo } from '../../../../data/logos';

/**
 * Customer app bar (mobile). Material 3 small top app bar: 56px, white,
 * hairline bottom edge. Slides away while scrolling down, returns on scroll up.
 */
const MobileHeader = () => {
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);

  const itemCount = useCartStore((state) => state.getItemCount());
  const toggleCart = useUIStore((state) => state.toggleCart);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y < 16 || y < lastY.current) setHidden(false);
        else if (y > lastY.current && y > 64) setHidden(true);
        lastY.current = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const header = (
    <header
      className="fixed top-0 inset-x-0 z-[9999] md:hidden bg-white border-b border-gray-200 transition-transform duration-200"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        transform: hidden ? 'translateY(-100%)' : 'translateY(0)',
      }}
    >
      <div className="h-14 flex items-center gap-2 px-4">
        <Link to="/home" className="flex items-center flex-shrink-0" aria-label="BigMol home">
          {appLogo.src ? (
            <img src={appLogo.src} alt="BigMol" className="h-7 w-auto object-contain" />
          ) : (
            <span className="text-base font-semibold text-gray-900">BigMol</span>
          )}
        </Link>

        <Link
          to="/search"
          className="ml-2 flex-1 h-10 flex items-center gap-2 rounded-full bg-gray-100 px-4 text-sm text-gray-500"
        >
          <FiSearch className="text-base flex-shrink-0" aria-hidden />
          <span className="truncate">Search products and brands</span>
        </Link>

        <button
          type="button"
          data-cart-icon
          onClick={toggleCart}
          aria-label={`Cart, ${itemCount} items`}
          className="relative w-10 h-10 flex items-center justify-center rounded-full text-gray-800 hover:bg-gray-100 transition-colors flex-shrink-0"
        >
          <FiShoppingBag className="text-[20px]" strokeWidth={1.75} />
          {itemCount > 0 && (
            <span className="absolute top-1 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-primary-600 text-white text-[10px] leading-4 text-center font-medium tabular-nums">
              {itemCount > 9 ? '9+' : itemCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );

  return typeof document !== 'undefined' ? createPortal(header, document.body) : null;
};

export default MobileHeader;
