import { createPortal } from 'react-dom';
import { FiChevronRight } from 'react-icons/fi';
import { useCartStore, useUIStore } from '../../../../shared/store/useStore';
import { formatPrice } from '../../../../shared/utils/helpers';

/**
 * Cart summary bar (mobile). Sits just above the navigation bar while the
 * cart has items, so the total is always one glance away.
 */
const MobileCartBar = () => {
  const getTotal = useCartStore((state) => state.getTotal);
  const itemCount = useCartStore((state) => state.getItemCount());
  const toggleCart = useUIStore((state) => state.toggleCart);

  if (itemCount === 0) return null;

  const bar = (
    <div
      className="fixed inset-x-0 z-[9998] px-3 md:hidden"
      style={{ bottom: 'calc(64px + 8px + env(safe-area-inset-bottom, 0px))' }}
    >
      <button
        type="button"
        data-cart-bar
        onClick={toggleCart}
        className="w-full h-14 flex items-center justify-between gap-3 rounded-2xl bg-gray-900 text-white pl-4 pr-3 shadow-xl active:bg-gray-800 transition-colors"
      >
        <span className="flex flex-col items-start leading-tight">
          <span className="text-xs text-white/70 tabular-nums">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}
          </span>
          <span className="text-base font-semibold tabular-nums">{formatPrice(getTotal())}</span>
        </span>
        <span className="flex items-center gap-1 h-10 px-4 rounded-full bg-white text-gray-900 text-sm font-medium">
          View cart
          <FiChevronRight className="text-base" aria-hidden />
        </span>
      </button>
    </div>
  );

  return createPortal(bar, document.body);
};

export default MobileCartBar;
