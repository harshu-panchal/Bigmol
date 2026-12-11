import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiArrowRight, FiCheckCircle, FiShoppingBag, FiTrash2, FiTruck } from 'react-icons/fi';
import { useCartStore, useUIStore } from '../../shared/store/useStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel } from '../../shared/utils/variant';
import api from '../../shared/utils/api';
import { Button, EmptyState, QtyStepper, Sheet } from '../ui';

export const CartLine = ({ item, compact = false }) => {
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);
  const toggleCart = useUIStore((s) => s.toggleCart);
  const isCartOpen = useUIStore((s) => s.isCartOpen);
  const [imgErr, setImgErr] = useState(false);
  const variantLabel = formatVariantLabel(item.variant || {});
  const max = Number.isFinite(Number(item.stockQuantity)) && Number(item.stockQuantity) > 0 ? Number(item.stockQuantity) : 99;

  return (
    <li className="flex gap-3 py-4 min-w-0">
      <Link
        to={`/product/${item.id}`}
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => isCartOpen && toggleCart()}
        className="w-[68px] h-[84px] sm:w-[72px] sm:h-[88px] rounded-xl overflow-hidden bg-gray-100 border border-gray-200/70 flex-shrink-0 flex items-center justify-center text-gray-400"
      >
        {item.image && !imgErr ? (
          <img src={item.image} alt="" onError={() => setImgErr(true)} className="w-full h-full object-cover" />
        ) : (
          <FiShoppingBag className="w-6 h-6" aria-hidden />
        )}
      </Link>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <Link
            to={`/product/${item.id}`}
            onClick={() => isCartOpen && toggleCart()}
            className="text-sm font-medium leading-5 text-gray-900 hover:text-primary-700 line-clamp-2 break-words min-w-0 flex-1"
          >
            {item.name}
          </Link>
          <p className="text-sm font-semibold text-gray-900 tabular-nums flex-shrink-0">
            {formatPrice(item.price * item.quantity)}
          </p>
        </div>
        {variantLabel && <p className="mt-0.5 text-xs text-gray-600 break-words">{variantLabel}</p>}
        {!compact && item.quantity > 1 && (
          <p className="mt-0.5 text-[11px] text-gray-500 tabular-nums">
            {formatPrice(item.price)} each
          </p>
        )}
        {!compact && (
          <div className="mt-auto pt-2.5 flex items-center justify-between gap-2 flex-wrap">
            <QtyStepper
              size="sm"
              value={item.quantity}
              min={0}
              max={max}
              onChange={(q) => updateQuantity(item.id, q, item.variant)}
            />
            <button
              type="button"
              onClick={() => removeItem(item.id, item.variant)}
              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-full text-xs text-gray-600 hover:text-discount-600 hover:bg-discount-50 transition-colors"
            >
              <FiTrash2 aria-hidden />
              <span>Remove</span>
            </button>
          </div>
        )}
        {compact && (
          <p className="mt-auto pt-1 text-xs text-gray-600 tabular-nums">
            Qty {item.quantity} × {formatPrice(item.price)}
          </p>
        )}
      </div>
    </li>
  );
};

const CartSheet = () => {
  const navigate = useNavigate();
  const isCartOpen = useUIStore((s) => s.isCartOpen);
  const toggleCart = useUIStore((s) => s.toggleCart);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const items = useCartStore((s) => s.items);
  const getTotal = useCartStore((s) => s.getTotal);
  const getItemsByVendor = useCartStore((s) => s.getItemsByVendor);
  const clearCart = useCartStore((s) => s.clearCart);

  useEffect(() => {
    if (!isAuthenticated && items.length > 0) clearCart();
  }, [isAuthenticated, items.length, clearCart]);

  const groups = useMemo(() => getItemsByVendor(), [items, getItemsByVendor]);
  const total = getTotal();
  const count = items.reduce((n, i) => n + i.quantity, 0);

  const [delivery, setDelivery] = useState({});
  // Logged-in customers see the charge for their saved default address straight away.
  const addresses = useAddressStore((s) => s.addresses);
  const savedPin = useMemo(() => {
    if (!isAuthenticated || !Array.isArray(addresses)) return '';
    const addr = addresses.find((a) => a.isDefault) || addresses[0];
    return String(addr?.zipCode || '').trim();
  }, [isAuthenticated, addresses]);
  const cartKey = JSON.stringify(items.map((i) => [i.productId || i.id, i.quantity, i.variant]));
  useEffect(() => {
    if (!isCartOpen || !items.length) return undefined;
    const controller = new AbortController();
    let pin = savedPin;
    if (!pin) {
      try {
        pin = localStorage.getItem('bm-delivery-pin') || '';
      } catch {
        pin = '';
      }
    }
    const timer = setTimeout(() => {
      api
        .post('/shipping/estimate', {
          items: items.map((i) => ({ productId: i.productId || i.id, quantity: Number(i.quantity || 1), variant: i.variant })),
          shippingAddress: { zipCode: pin, country: 'India' },
        }, { silent: true, signal: controller.signal })
        .then((res) => !controller.signal.aborted && setDelivery(res?.data?.details || {}))
        .catch(() => {});
    }, 100);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCartOpen, cartKey, savedPin]);

  const goCheckout = () => {
    toggleCart();
    navigate('/checkout');
  };

  return (
    <Sheet
      open={isCartOpen}
      onClose={toggleCart}
      side="right"
      width={440}
      title={count ? `Cart · ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart'}
      footer={
        items.length ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-gray-50 border border-gray-200/80 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-medium text-gray-500 block">
                  Subtotal ({count} {count === 1 ? 'item' : 'items'})
                </span>
                <span className="text-[11px] text-gray-500">Delivery &amp; GST calculated at checkout</span>
              </div>
              <span className="text-lg font-bold text-gray-900 tabular-nums">{formatPrice(total)}</span>
            </div>
            <Button block size="lg" trailingIcon={FiArrowRight} onClick={goCheckout}>
              Proceed to checkout
            </Button>
          </div>
        ) : null
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={FiShoppingBag}
          title="Your cart is empty"
          body={
            isAuthenticated
              ? 'Products you add will stay here until you check out.'
              : 'Sign in to save items in your cart and check out.'
          }
          action={
            <div className="flex flex-wrap gap-2 justify-center">
              {!isAuthenticated && (
                <Button onClick={() => { toggleCart(); navigate('/login'); }}>
                  Log in
                </Button>
              )}
              <Button variant="tonal" onClick={() => { toggleCart(); navigate('/home'); }}>
                Start shopping
              </Button>
            </div>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">
              {groups.length > 1 ? `${groups.length} sellers in cart` : 'Ready for checkout'}
            </span>
            <button
              type="button"
              onClick={clearCart}
              className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-discount-600 transition-colors"
            >
              <FiTrash2 className="text-[11px]" aria-hidden />
              <span>Clear cart</span>
            </button>
          </div>
          {groups.map((g) => {
            const d = delivery[String(g.vendorId)];
            const threshold = d?.amountToFree > 0 ? g.subtotal + d.amountToFree : 0;
            const progress = threshold > 0 ? Math.min(100, Math.round((g.subtotal / threshold) * 100)) : 0;
            return (
              <section key={g.vendorId} className="min-w-0 rounded-2xl border border-gray-200/80 bg-white px-3.5 py-2">
                {groups.length > 1 && (
                  <p className="pt-1.5 pb-1 text-xs font-semibold text-gray-600 truncate border-b border-gray-100">
                    Sold by {g.vendorName}
                  </p>
                )}
                <ul className="divide-y divide-gray-100">
                  {g.items.map((item, i) => (
                    <CartLine key={item.cartLineKey || `${item.id}-${i}`} item={item} />
                  ))}
                </ul>
                {d && d.deliverable && (
                  <div className="mb-2 mt-1 rounded-xl bg-gray-50 border border-gray-200/70 px-3 py-2.5">
                    {d.amount === 0 ? (
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-success-700">
                        <FiCheckCircle className="flex-shrink-0" aria-hidden />
                        <span>{d.freeReason || 'Free delivery unlocked'}</span>
                      </p>
                    ) : d.amountToFree > 0 ? (
                      <>
                        <p className="inline-flex items-center gap-1.5 text-xs text-gray-700">
                          <FiTruck className="text-gray-500 flex-shrink-0" aria-hidden />
                          <span>
                            Add <span className="font-semibold text-gray-900">{formatPrice(d.amountToFree)}</span> more{groups.length > 1 ? ' from this seller' : ''} for free delivery
                          </span>
                        </p>
                        <div className="mt-1.5 h-1.5 rounded-full bg-gray-200 overflow-hidden">
                          <div className="h-full bg-primary-600 rounded-full transition-all" style={{ width: `${progress}%` }} />
                        </div>
                      </>
                    ) : (
                      <p className="inline-flex items-center gap-1.5 text-xs text-gray-500">
                        <FiTruck className="flex-shrink-0" aria-hidden />
                        <span>Delivery from {formatPrice(d.amount)}</span>
                      </p>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Sheet>
  );
};

export default CartSheet;
