// Mid-sized storefront blocks shared across pages.
import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { Link, useNavigate } from 'react-router-dom';
import { FiCheck, FiChevronLeft, FiChevronRight, FiCopy, FiExternalLink, FiPackage, FiPhone, FiTruck, FiUser } from 'react-icons/fi';
import { formatPrice } from '../../shared/utils/helpers';
import { withMediaWidth } from '../../shared/utils/mediaUrl';
import { SORT_OPTIONS, customerOrderStatus, formatDate, isExternalLink, orderStatusMeta, sortProducts } from '../lib/catalog';
import { Button, Chip, EmptyState, Input, Select, Stamp, cx } from '../ui';
import { ProductGrid } from './ProductCard';
import { VariantPicker } from './VariantPicker';

export { VariantPicker };

/* ---------------- Hero carousel ---------------- */

export const HeroCarousel = ({ slides }) => {
  const navigate = useNavigate();
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const go = (i) => {
    const el = track.current;
    if (!el) return;
    const next = (i + slides.length) % slides.length;
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    if (paused || slides.length < 2) return undefined;
    const t = setInterval(() => go(index + 1), 6000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused, slides.length]);

  if (!slides.length) return null;

  const open = (link) => {
    if (!link) return;
    if (isExternalLink(link)) window.open(link, '_blank', 'noopener,noreferrer');
    else navigate(link);
  };

  return (
    <div
      className="relative group"
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured promotions"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
    >
      <div
        ref={track}
        className="flex overflow-x-auto snap-x snap-mandatory scrollbar-hide rounded-2xl md:rounded-3xl bg-gray-100 border border-gray-200/80"
        onScroll={(e) => {
          const el = e.currentTarget;
          if (!el.clientWidth) return;
          const i = Math.round(el.scrollLeft / el.clientWidth);
          if (i !== index) setIndex(i);
        }}
      >
        {slides.map((s, i) => (
          <button
            key={s.id || i}
            type="button"
            onClick={() => open(s.link)}
            className={cx('relative w-full flex-shrink-0 snap-center aspect-[16/9] sm:aspect-[21/9] lg:aspect-[3/1] max-h-[420px] text-left', !s.link && 'cursor-default')}
            aria-label={s.title || `Banner ${i + 1}`}
            tabIndex={s.link ? 0 : -1}
          >
            <img
              src={s.image}
              alt={s.title || ''}
              className="w-full h-full object-cover"
              loading={i === 0 ? 'eager' : 'lazy'}
              fetchpriority={i === 0 ? 'high' : 'auto'}
              decoding="async"
            />
            {(s.title || s.subtitle) && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-gray-950/75 via-gray-950/30 to-transparent px-4 sm:px-8 pt-10 pb-8 sm:pb-6">
                {s.title && <p className="text-base sm:text-xl font-semibold text-white line-clamp-1">{s.title}</p>}
                {s.subtitle && <p className="text-xs sm:text-sm text-white/90 line-clamp-1 mt-0.5">{s.subtitle}</p>}
              </div>
            )}
          </button>
        ))}
      </div>
      {slides.length > 1 && (
        <>
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gray-950/45 backdrop-blur-sm">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Show banner ${i + 1} of ${slides.length}`}
                aria-current={i === index ? 'true' : undefined}
                onClick={() => go(i)}
                className="p-1.5 inline-flex items-center justify-center touch-manipulation"
              >
                <span className={cx('block h-1.5 rounded-full transition-all duration-200', i === index ? 'w-5 bg-white' : 'w-1.5 bg-white/65')} />
              </button>
            ))}
          </div>
          <div className="hidden md:block">
            <button
              type="button"
              aria-label="Previous banner"
              onClick={() => go(index - 1)}
              className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-gray-200/80 shadow-md text-gray-900 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
            >
              <FiChevronLeft className="text-lg" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Next banner"
              onClick={() => go(index + 1)}
              className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-gray-200/80 shadow-md text-gray-900 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
            >
              <FiChevronRight className="text-lg" aria-hidden />
            </button>
          </div>
        </>
      )}
    </div>
  );
};

/* ---------------- Listing view (sort + filters + progressive grid) ---------------- */

const PAGE_CHUNK = 25;

/**
 * Shared body for every product listing: category, brand, seller, deals,
 * campaigns. Adds quick in-stock toggle, client-side sorting, and progressive render.
 */
export const ListingView = ({ products, loading, sale, empty, toolbarExtra, initialSort = 'newest' }) => {
  const [sort, setSort] = useState(initialSort);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [shown, setShown] = useState(PAGE_CHUNK);

  useEffect(() => {
    setShown(PAGE_CHUNK);
  }, [products]);

  const filtered = useMemo(() => {
    const base = inStockOnly
      ? products.filter((p) => p.stock !== 'out_of_stock' && (!Number.isFinite(p.stockQuantity) || p.stockQuantity > 0))
      : products;
    return sortProducts(base, sort);
  }, [products, inStockOnly, sort]);

  const visible = useMemo(() => filtered.slice(0, shown), [filtered, shown]);

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4 sm:mb-6">
        <div className="flex items-center gap-2.5 flex-wrap">
          <p className="text-xs sm:text-sm text-gray-500 tabular-nums">
            {loading ? 'Loading products…' : `${filtered.length.toLocaleString('en-IN')} ${filtered.length === 1 ? 'product' : 'products'}`}
          </p>
          {!loading && products.length > 0 && (
            <Chip selected={inStockOnly} onClick={() => setInStockOnly((v) => !v)} className="h-7 px-2.5 text-xs">
              In stock only
            </Chip>
          )}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          {toolbarExtra}
          <label className="sr-only" htmlFor="listing-sort">Sort by</label>
          <select
            id="listing-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="h-9 rounded-full border border-gray-300 bg-white pl-3.5 pr-8 text-xs sm:text-[13px] text-gray-800 appearance-none bg-no-repeat"
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' fill='none' stroke='%237A776F' stroke-width='2' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
              backgroundPosition: 'right 11px center',
            }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      {!loading && filtered.length === 0 ? (
        inStockOnly && products.length > 0 ? (
          <EmptyState
            icon={FiPackage}
            title="All matching items are currently sold out"
            body="Turn off the In stock filter to view all listings."
            action={<Button variant="tonal" onClick={() => setInStockOnly(false)}>Show all products</Button>}
          />
        ) : (
          empty
        )
      ) : (
        <>
          <ProductGrid products={visible} loading={loading} sale={sale} />
          {!loading && visible.length < filtered.length && (
            <div className="mt-8 flex justify-center">
              <Button variant="outlined" onClick={() => setShown((n) => n + PAGE_CHUNK)}>
                Show more ({(filtered.length - visible.length).toLocaleString('en-IN')} remaining)
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ---------------- Variant picker re-exported from ./VariantPicker ---------------- */

/* ---------------- Address form ---------------- */

export const EMPTY_ADDRESS = { label: 'Home', fullName: '', phone: '', address: '', city: '', state: '', zipCode: '' };

export const AddressForm = ({ value, onChange, errors = {} }) => {
  const latestRef = useRef(value);
  latestRef.current = value;

  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  // A valid PIN fills in the state without clobbering fields edited while in flight.
  const onPin = (e) => {
    const zipCode = e.target.value.replace(/\D/g, '').slice(0, 6);
    onChange({ ...value, zipCode });
    if (!/^[1-9]\d{5}$/.test(zipCode)) return;
    api
      .get(`/pincode/${zipCode}`, { silent: true })
      .then((res) => {
        const state = res?.data?.state;
        const cur = latestRef.current;
        if (state && state !== 'North East' && cur.zipCode === zipCode) {
          onChange({ ...cur, state });
        }
      })
      .catch(() => {});
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Address type">
        {['Home', 'Work', 'Other'].map((l) => (
          <Chip key={l} selected={value.label === l} onClick={() => onChange({ ...value, label: l })} role="radio" aria-checked={value.label === l}>
            {l}
          </Chip>
        ))}
      </div>
      <Input label="Full name" value={value.fullName} onChange={set('fullName')} autoComplete="name" error={errors.fullName} />
      <Input label="Phone" type="tel" inputMode="tel" value={value.phone} onChange={set('phone')} autoComplete="tel" error={errors.phone} />
      <Input label="Street address" value={value.address} onChange={set('address')} autoComplete="street-address" error={errors.address} placeholder="House no., street, area" />
      <div className="grid grid-cols-1 xs:grid-cols-2 gap-3">
        <Input label="City" value={value.city} onChange={set('city')} autoComplete="address-level2" error={errors.city} />
        <Input label="PIN code" inputMode="numeric" value={value.zipCode} onChange={onPin} autoComplete="postal-code" maxLength={6} error={errors.zipCode} />
      </div>
      <Input label="State" value={value.state} onChange={set('state')} autoComplete="address-level1" error={errors.state} />
    </div>
  );
};

export const validateAddress = (a) => {
  const e = {};
  if (!String(a.fullName || '').trim()) e.fullName = 'Enter the recipient’s name';
  if (String(a.phone || '').replace(/\D/g, '').length < 10) e.phone = 'Enter a 10-digit phone number';
  if (!String(a.address || '').trim()) e.address = 'Enter the street address';
  if (!String(a.city || '').trim()) e.city = 'Enter the city';
  if (!/^[1-9]\d{5}$/.test(String(a.zipCode || '').trim())) e.zipCode = 'Enter a valid 6-digit PIN code';
  if (!String(a.state || '').trim()) e.state = 'Enter the state';
  return e;
};

export const AddressSummary = ({ address, className }) => (
  <div className={cx('text-sm leading-6 min-w-0 break-words', className)}>
    <p className="font-medium text-gray-900 break-words">
      {address.fullName || address.name}
      {address.phone ? <span className="font-normal text-gray-500 whitespace-nowrap"> · {address.phone}</span> : null}
    </p>
    <p className="text-gray-600 break-words">
      {[address.address || address.street, address.city, address.state, address.zipCode || address.postalCode].filter(Boolean).join(', ')}
    </p>
  </div>
);

/* ---------------- Orders ---------------- */

export const OrderStamp = ({ status }) => {
  const meta = orderStatusMeta(status);
  return <Stamp tone={meta.tone}>{meta.label}</Stamp>;
};

export const OrderCard = ({ order }) => {
  const items = Array.isArray(order.items) ? order.items : [];
  const thumbs = items.slice(0, 4);
  const count = items.reduce((n, i) => n + (Number(i.quantity) || 1), 0);
  return (
    <Link
      to={`/orders/${order.id}`}
      className="block bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5 hover:border-primary-400 hover:shadow-sm transition-all group"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-gray-900 group-hover:text-primary-600 transition-colors truncate">
            Order #{order.id}
          </p>
          <p className="text-xs text-gray-500 mt-0.5 tabular-nums">
            {formatDate(order.date)} · {count} {count === 1 ? 'item' : 'items'}
          </p>
        </div>
        <OrderStamp status={customerOrderStatus(order)} />
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex -space-x-2">
          {thumbs.map((it, i) => (
            <span key={i} className="w-11 h-11 rounded-xl border-2 border-white bg-gray-100 overflow-hidden shadow-sm flex-shrink-0">
              {it.image ? <img src={withMediaWidth(it.image, 320)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" /> : <FiPackage className="m-3 text-gray-400" />}
            </span>
          ))}
          {items.length > 4 && (
            <span className="w-11 h-11 rounded-xl border-2 border-white bg-gray-100 text-xs font-bold text-gray-600 flex items-center justify-center tabular-nums shadow-sm">
              +{items.length - 4}
            </span>
          )}
        </div>
        <p className="text-sm sm:text-base font-extrabold text-gray-900 tabular-nums">{formatPrice(order.total || 0)}</p>
      </div>
    </Link>
  );
};

/** When the order first reached each stage, from its status history. */
const stageTimes = (history = [], placedAt) => {
  const times = { pending: placedAt };
  (history || []).forEach((h) => {
    if ((h.scope || 'order') === 'order' && h.to && !times[h.to]) times[h.to] = h.at;
  });
  return times;
};

export const OrderTimeline = ({ status, history, placedAt }) => {
  const s = String(status || 'pending').toLowerCase();
  if (s === 'cancelled' || s === 'returned') {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#FAF9F6] border border-gray-200/80 px-4 py-3 text-xs sm:text-sm">
        <OrderStamp status={s} />
        <span className="text-gray-600">
          {s === 'cancelled'
            ? 'Order cancelled — any eligible online payment is automatically refunded.'
            : 'Return processed — check your return summary below for refund details.'}
        </span>
      </div>
    );
  }
  const stages = [
    ['pending', 'Placed'],
    ['processing', 'Packing'],
    ['shipped', 'On the way'],
    ['delivered', 'Delivered'],
  ];
  const rank = { awaiting_payment: -1, pending: 0, confirmed: 0, processing: 1, shipped: 2, out_for_delivery: 2, delivered: 3 };
  const at = rank[s] ?? 0;
  const times = stageTimes(history, placedAt);
  const completedTone = s === 'delivered' ? 'bg-emerald-600 border-emerald-600' : 'bg-primary-600 border-primary-600';
  const trackTone = s === 'delivered' ? 'bg-emerald-600' : 'bg-primary-600';

  return (
    <ol className="grid grid-cols-4 gap-1" aria-label="Order progress">
      {stages.map(([key, label], i) => {
        const done = i <= at;
        const isCurrent = i === at;
        const when = done && times[key] ? new Date(times[key]) : null;
        return (
          <li key={key} className="relative flex flex-col items-center text-center min-w-0 px-0.5">
            {i > 0 && (
              <span
                className={cx('absolute top-3 sm:top-3.5 right-1/2 w-full h-[2px]', done ? trackTone : 'bg-gray-200')}
                aria-hidden
              />
            )}
            <span
              className={cx(
                'relative z-10 w-6 h-6 sm:w-7 sm:h-7 rounded-full border-2 flex items-center justify-center transition-colors',
                done ? `${completedTone} text-white` : 'bg-white border-gray-300 text-gray-400',
                isCurrent && s !== 'delivered' && 'ring-4 ring-primary-100',
              )}
              aria-hidden
            >
              {done ? (
                <FiCheck className="w-3.5 h-3.5" strokeWidth={2.5} />
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
              )}
            </span>
            <span
              className={cx(
                'mt-2 text-[11px] sm:text-xs leading-tight',
                isCurrent ? 'text-gray-900 font-bold' : done ? 'text-gray-800 font-medium' : 'text-gray-400 font-medium',
              )}
            >
              {label}
            </span>
            {when && !Number.isNaN(when.getTime()) && (
              <span className="mt-0.5 text-[10px] sm:text-[11px] leading-tight text-gray-500 tabular-nums break-words">
                {when.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                <span className="hidden sm:inline">, {when.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
};

const COURIER_HEADLINE = {
  booked: 'Packed and waiting for courier pickup',
  in_transit: 'In transit with courier',
  out_for_delivery: 'Out for delivery today',
  delivered: 'Delivered',
  rto: 'Returning to seller',
  cancelled: 'Courier booking cancelled',
  failed: 'Delivery issue reported — our support team will assist',
};

const MANUAL_DELIVERY_HEADLINE = {
  delivered: 'Delivered by delivery partner',
  shipped: 'Out for delivery — share your Delivery OTP upon arrival',
  processing: 'Assigned — partner picking up from seller',
};

const getManualParcelHeadline = (group) => {
  const status = String(group?.status || '').toLowerCase();
  if (status === 'delivered') return MANUAL_DELIVERY_HEADLINE.delivered;
  if (status === 'shipped') return MANUAL_DELIVERY_HEADLINE.shipped;
  const acceptStatus = String(group?.riderAcceptance?.status || '').toLowerCase();
  if (acceptStatus === 'pending') return 'Partner assigned — waiting confirmation';
  if (acceptStatus === 'rejected') return 'Reassigning nearby delivery partner';
  if (acceptStatus === 'accepted') return 'Partner confirmed — picking up your package';
  return MANUAL_DELIVERY_HEADLINE[status] || 'Local delivery assigned';
};

const CourierParcelHistory = ({ events = [] }) => {
  const [expanded, setExpanded] = useState(false);
  if (!events.length) return null;
  const visible = expanded ? events : events.slice(0, 3);

  return (
    <div className="mt-3 pt-3 border-t border-gray-200/70">
      <ol className="space-y-2.5">
        {visible.map((e, i) => (
          <li key={i} className="flex gap-2.5 min-w-0">
            <span
              className={cx('mt-1.5 w-2 h-2 rounded-full flex-shrink-0', i === 0 ? 'bg-primary-600 ring-4 ring-primary-50' : 'bg-gray-300')}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className={cx('text-xs sm:text-[13px] break-words', i === 0 ? 'font-semibold text-gray-900' : 'text-gray-700')}>
                {e.activity || e.status}
              </p>
              <p className="text-[11px] text-gray-500 tabular-nums mt-0.5 break-words">
                {[e.location, e.at && new Date(e.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {events.length > 3 && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2.5 text-xs font-semibold text-primary-700 hover:underline"
        >
          {expanded ? 'Show fewer updates' : `Show all ${events.length} tracking updates`}
        </button>
      )}
    </div>
  );
};

/** Live delivery tracking (Courier AWB or Seller Manual Delivery, no map). */
export const CourierTracking = ({ order, filterVendorId = null }) => {
  const groups = Array.isArray(order?.vendorItems) ? order.vendorItems : [];
  const trackable = groups.filter((g) => {
    if (filterVendorId && String(g?.vendorId?._id || g?.vendorId || '') !== String(filterVendorId)) {
      return false;
    }
    return (
      (g.shipment?.awb && g.shipment.status !== 'cancelled') ||
      g.deliveryMethod === 'manual' ||
      g.deliveryBoyId ||
      g.manualDelivery?.deliveryBoyName ||
      g.manualDelivery?.partnerName
    );
  });
  if (!trackable.length) return null;

  const copyAwb = (awb) => {
    if (!awb) return;
    navigator.clipboard?.writeText?.(String(awb))
      .then(() => toast.success('Tracking number copied'))
      .catch(() => {});
  };

  return trackable.map((g, idx) => {
    const hasManualName = g.manualDelivery?.deliveryBoyName || g.manualDelivery?.partnerName;
    const isManual = g.deliveryMethod === 'manual' || (!g.shipment?.awb && (g.deliveryBoyId || hasManualName));
    if (isManual) {
      const rider = g.deliveryBoyId && typeof g.deliveryBoyId === 'object' ? g.deliveryBoyId : null;
      const isRejected = g.riderAcceptance?.status === 'rejected' && !rider && !g.deliveryBoyId;
      const partnerName = isRejected
        ? 'Finding another partner'
        : (rider?.name || g.manualDelivery?.deliveryBoyName || g.manualDelivery?.partnerName || 'Delivery Partner');
      const partnerPhone = isRejected
        ? null
        : (rider?.phone || g.manualDelivery?.deliveryBoyPhone || g.manualDelivery?.partnerPhone);
      const vehicle = isRejected
        ? ''
        : [rider?.vehicleType || g.manualDelivery?.vehicleType, rider?.vehicleNumber || g.manualDelivery?.vehicleNumber].filter(Boolean).join(' · ');

      return (
        <div key={`${g.vendorId || idx}-manual`} className={cx(idx > 0 && 'mt-3')}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-[#FAF9F6] border border-gray-200/80">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-100 text-[11px] font-semibold">
                  <FiTruck className="text-[11px]" />
                  Direct Delivery
                </span>
                {trackable.length > 1 && (
                  <span className="text-xs text-gray-500 truncate">From {g.vendorName || 'Seller'}</span>
                )}
              </div>
              <p className="text-sm font-semibold text-gray-900 break-words">{getManualParcelHeadline(g)}</p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gray-600">
                <span className="inline-flex items-center gap-1 font-medium text-gray-800">
                  <FiUser className="text-primary-600 flex-shrink-0" />
                  <span className="break-words">{partnerName}</span>
                </span>
                {vehicle && <span className="text-gray-500 break-words">· {vehicle}</span>}
              </div>
            </div>
            {partnerPhone && (
              <a
                href={`tel:${partnerPhone}`}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-primary-700 hover:bg-primary-50 flex-shrink-0"
              >
                <FiPhone className="flex-shrink-0" />
                <span>Call ({partnerPhone})</span>
              </a>
            )}
          </div>
        </div>
      );
    }

    const s = g.shipment;
    const events = Array.isArray(s.events) ? s.events : [];
    return (
      <div key={s.awb} className={cx(idx > 0 && 'mt-4', 'p-3.5 sm:p-4 rounded-2xl bg-[#FAF9F6] border border-gray-200/80 min-w-0')}>
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-gray-700 border border-gray-200 text-[11px] font-semibold">
                <FiTruck className="text-[11px] text-primary-600" />
                {s.courierName || 'Courier'}
              </span>
              {trackable.length > 1 && (
                <span className="text-xs text-gray-500">From {g.vendorName || 'Seller'}</span>
              )}
            </div>
            <p className="text-sm sm:text-[15px] font-semibold text-gray-900 break-words">
              {COURIER_HEADLINE[s.status] || s.currentStatus || 'Shipment booked'}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600">
              <span className="inline-flex items-center gap-1 font-mono font-semibold text-gray-800 break-all">
                <span>AWB: {s.awb}</span>
                <button
                  type="button"
                  onClick={() => copyAwb(s.awb)}
                  aria-label="Copy AWB number"
                  className="p-0.5 rounded text-gray-400 hover:text-gray-800"
                >
                  <FiCopy className="w-3 h-3" />
                </button>
              </span>
              {s.currentLocation && s.status !== 'delivered' && (
                <span>· At {s.currentLocation}</span>
              )}
              {s.estimatedDelivery && !['delivered', 'rto'].includes(s.status) && (
                <span>
                  · Expected {new Date(s.estimatedDelivery).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                </span>
              )}
            </div>
          </div>
          {s.trackingUrl && /^https?:\/\//i.test(String(s.trackingUrl).trim()) && (
            <a
              href={String(s.trackingUrl).trim()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 h-8 px-3 rounded-xl bg-white border border-gray-200 text-xs text-primary-700 font-semibold hover:bg-primary-50 flex-shrink-0"
            >
              <span>Courier site</span>
              <FiExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        <CourierParcelHistory events={events} />
      </div>
    );
  });
};

export const NotFound = ({ title, body, to = '/', action = 'Back to shopping' }) => (
  <EmptyState icon={FiPackage} title={title} body={body} action={<Button as={Link} to={to} variant="tonal">{action}</Button>} />
);

// Re-export for pages that only need a select.
export { Select };
