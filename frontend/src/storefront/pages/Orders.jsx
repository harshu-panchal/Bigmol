import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiCheck,
  FiClock,
  FiCreditCard,
  FiPackage,
  FiRefreshCw,
  FiShield,
  FiTruck,
  FiSearch,
  FiArrowLeft,
  FiCopy,
  FiChevronRight,
  FiShoppingBag,
  FiMapPin,
  FiMinus,
  FiPlus,
  FiAlertCircle,
  FiHelpCircle,
  FiStar,
} from 'react-icons/fi';
import { useOrderStore } from '../../shared/store/orderStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useCartStore } from '../../shared/store/useStore';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel } from '../../shared/utils/variant';
import { customerOrderStatus, formatDate, isAwaitingPayment, orderStatusMeta } from '../lib/catalog';
import { payForOrder } from '../lib/razorpay';
import { Container } from '../layout/StoreLayout';
import CustomerPortalLayout from '../components/CustomerPortalLayout';
import OrderChat from '../components/OrderChat';
import ReturnPhotoPicker from '../../shared/components/ReturnPhotoPicker';
import { AddressSummary, CourierTracking, NotFound, OrderStamp, OrderTimeline } from '../components/Blocks';
import { Button, Card, EmptyState, PageHeader, PortalHeading, Select, Sheet, Skeleton, Spinner, Textarea, cx } from '../ui';
import { useStoreSettings } from '../lib/storeSettings';
import { matchesRealtimeOrder, usePublicOrderTrackingStream, useRealtimeStream } from '../../shared/utils/realtime';

const IN_PROGRESS_STATUSES = new Set([
  'awaiting_payment',
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'out_for_delivery',
]);

const FILTERS = [
  ['all', 'All Orders'],
  ['in_progress', 'In Progress'],
  ['delivered', 'Delivered'],
  ['cancelled', 'Cancelled'],
  ['returned', 'Returned'],
];

const STATUS_SUBTITLE = {
  awaiting_payment: 'Complete payment to confirm this order',
  pending: 'Waiting for seller confirmation',
  confirmed: 'Confirmed by seller',
  processing: 'Seller is packing your items',
  shipped: 'On the way to your address',
  out_for_delivery: 'Out for delivery today',
  delivered: 'Delivered to your address',
  cancelled: 'Order cancelled',
  returned: 'Return completed',
};

const RETURN_REASONS = [
  'Item arrived damaged or broken',
  'Wrong item or variant delivered',
  'Size or fit issue',
  'Missing parts or accessories',
  'Quality did not match description',
];

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Found a better price elsewhere',
  'Delivery is taking longer than expected',
  'Need to change delivery address or items',
  'Other',
];

const PAYMENT_BADGE_MAP = {
  cod: { label: 'Pay on Delivery', toneClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  paid: { label: 'Paid', toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  awaiting: { label: 'Payment Due', toneClass: 'bg-amber-50 text-amber-900 border-amber-300' },
  refunded: { label: 'Refunded', toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  refund_pending: { label: 'Refund Processing', toneClass: 'bg-primary-50 text-primary-700 border-primary-200' },
};

const copyToClipboard = (value, label = 'Copied') => {
  const clean = String(value || '').trim();
  if (!clean) return;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard
      .writeText(clean)
      .then(() => toast.success(`${label} copied`))
      .catch(() => toast.success(`${label}: ${clean}`));
  } else {
    toast.success(`${label}: ${clean}`);
  }
};

const getPaymentBadge = (order) => {
  const refundStatus = String(order?.refundStatus || '').toLowerCase();
  if (refundStatus === 'completed') return PAYMENT_BADGE_MAP.refunded;
  if (refundStatus === 'pending' || refundStatus === 'processing') return PAYMENT_BADGE_MAP.refund_pending;
  if (isAwaitingPayment(order)) return PAYMENT_BADGE_MAP.awaiting;
  if (String(order?.paymentMethod || '').toLowerCase() === 'cod') {
    return String(order?.paymentStatus || '').toLowerCase() === 'paid'
      ? PAYMENT_BADGE_MAP.paid
      : PAYMENT_BADGE_MAP.cod;
  }
  return PAYMENT_BADGE_MAP.paid;
};

const getReturnRefundSummary = (ret) => {
  const rStatus = String(ret?.status || '').toLowerCase();
  const refundStatus = String(ret?.refundStatus || '').toLowerCase();
  if (rStatus === 'rejected') return 'No refund — return rejected';
  if (refundStatus === 'completed' || rStatus === 'completed') return 'Refund credited';
  if (refundStatus === 'processing' || rStatus === 'picked_up' || rStatus === 'processing') {
    return 'Refund initiated';
  }
  if (rStatus === 'pickup_assigned') return 'Partner assigned for pickup';
  if (rStatus === 'approved') return 'Approved — pickup scheduling';
  return 'Waiting seller approval';
};

/** Highlighted 6-digit OTP banner with one-tap copy button. */
const OtpHighlightBanner = ({ code, title = 'Delivery OTP', hint, compact = false }) => {
  if (!code) return null;
  return (
    <div
      className={cx(
        'rounded-2xl border border-primary-200 bg-primary-50/75 flex flex-wrap items-center justify-between gap-3',
        compact ? 'p-3' : 'p-4 sm:p-5',
      )}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span
          className={cx(
            'rounded-xl bg-primary-600 text-white flex items-center justify-center flex-shrink-0',
            compact ? 'w-8 h-8' : 'w-10 h-10',
          )}
        >
          <FiShield className={compact ? 'w-4 h-4' : 'w-5 h-5'} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className={cx('font-bold text-gray-900', compact ? 'text-xs' : 'text-sm')}>{title}</p>
          {hint && <p className="text-[11px] sm:text-xs text-gray-600 mt-0.5 break-words">{hint}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <span
          className={cx(
            'font-mono font-bold tracking-[0.22em] text-primary-800 bg-white rounded-xl border border-primary-200 tabular-nums',
            compact ? 'text-base px-3 py-1' : 'text-xl sm:text-2xl px-4 py-1.5',
          )}
        >
          {code}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            copyToClipboard(code, title);
          }}
          aria-label={`Copy ${title}`}
          className={cx(
            'rounded-xl bg-white border border-primary-200 text-primary-700 hover:bg-primary-100 inline-flex items-center justify-center transition-colors',
            compact ? 'w-8 h-8' : 'w-10 h-10',
          )}
        >
          <FiCopy className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

/* ---------------- Orders list ---------------- */

export const OrdersPage = () => {
  const user = useAuthStore((s) => s.user);
  const { getAllOrders, fetchUserOrders, isLoading, orderPagination, orders } = useOrderStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const validTab = FILTERS.some(([v]) => v === searchParams.get('tab')) ? searchParams.get('tab') : 'all';
  const [filter, setFilter] = useState(validTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    setFilter(validTab);
  }, [validTab]);

  const selectFilter = (nextFilter) => {
    setFilter(nextFilter);
    const next = new URLSearchParams(searchParams);
    if (!nextFilter || nextFilter === 'all') next.delete('tab');
    else next.set('tab', nextFilter);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (user?.id) fetchUserOrders(1, 20).catch(() => null);
  }, [user?.id, fetchUserOrders]);

  useRealtimeStream(
    'user',
    () => {
      if (!user?.id) return;
      fetchUserOrders(1, Math.max(20, (orderPagination.page || 1) * 20)).catch(() => null);
    },
    { enabled: Boolean(user?.id) },
  );

  const all = useMemo(() => getAllOrders(user?.id || null), [getAllOrders, user?.id, orders]);

  const countsByStatus = useMemo(() => {
    const map = { all: all.length, in_progress: 0 };
    all.forEach((o) => {
      const s = customerOrderStatus(o);
      if (IN_PROGRESS_STATUSES.has(s)) map.in_progress += 1;
      map[s] = (map[s] || 0) + 1;
    });
    return map;
  }, [all]);

  const attentionOrder = useMemo(() => {
    const unpaid = all.find((o) => isAwaitingPayment(o));
    if (unpaid) return { order: unpaid, type: 'payment' };
    const outForDelivery = all.find((o) => {
      const st = customerOrderStatus(o);
      const hasGroupOtp = (o.vendorItems || []).some((g) => g.status === 'shipped' && g.deliveryCode);
      return (st === 'shipped' || st === 'out_for_delivery') && (o.deliveryCode || hasGroupOtp);
    });
    if (outForDelivery) return { order: outForDelivery, type: 'otp' };
    return null;
  }, [all]);

  const visibleFilters = useMemo(
    () => FILTERS.filter(([v]) => v === 'all' || v === filter || (countsByStatus[v] || 0) > 0),
    [countsByStatus, filter],
  );

  const filtered = useMemo(() => {
    let list =
      filter === 'all'
        ? all
        : filter === 'in_progress'
          ? all.filter((o) => IN_PROGRESS_STATUSES.has(customerOrderStatus(o)))
          : all.filter((o) => customerOrderStatus(o) === filter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((o) => {
        const idMatch = String(o.orderId || o.id || '').toLowerCase().includes(q);
        const itemMatch = (o.items || []).some((it) => String(it.name || '').toLowerCase().includes(q));
        return idMatch || itemMatch;
      });
    }
    return list;
  }, [all, filter, searchQuery]);

  const hasMore = orderPagination.page < orderPagination.pages;

  const copyId = (id) => {
    copyToClipboard(id, 'Order ID');
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <CustomerPortalLayout activeKey="orders" pageTitle="Orders & Shipments">
      <div className="space-y-4 sm:space-y-5">
        {/* Clean Header & Search */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <PortalHeading className="text-xl sm:text-2xl font-semibold text-gray-900 tracking-tight">
              Your Orders
            </PortalHeading>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5 tabular-nums">
              {all.length} {all.length === 1 ? 'order' : 'orders'}
              {countsByStatus.in_progress > 0 ? ` · ${countsByStatus.in_progress} in progress` : ''}
            </p>
          </div>

          <div className="relative w-full sm:w-72 flex-shrink-0">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden />
            <input
              type="text"
              aria-label="Search orders by ID or item title"
              placeholder="Search order # or product..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-14 rounded-xl bg-white border border-gray-200/90 text-sm text-gray-900 focus:outline-none focus:border-gray-900 placeholder:text-gray-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-500 hover:text-gray-900"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Highlight Banner for Actionable Order (Payment Pending or Delivery OTP Ready) */}
        {attentionOrder && filter === 'all' && !searchQuery && (
          <Link
            to={`/orders/${attentionOrder.order.orderId || attentionOrder.order.id}`}
            className={cx(
              'block rounded-2xl border p-3.5 sm:p-4 transition-colors',
              attentionOrder.type === 'payment'
                ? 'bg-amber-50 border-amber-300 hover:bg-amber-100/70'
                : 'bg-primary-50/80 border-primary-200 hover:bg-primary-50',
            )}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={cx(
                    'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 text-white',
                    attentionOrder.type === 'payment' ? 'bg-amber-500' : 'bg-primary-600',
                  )}
                >
                  {attentionOrder.type === 'payment' ? <FiCreditCard className="w-4 h-4" /> : <FiShield className="w-4 h-4" />}
                </span>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                    {attentionOrder.type === 'payment'
                      ? `Payment pending for Order #${attentionOrder.order.orderId || attentionOrder.order.id}`
                      : `Package on the way · Order #${attentionOrder.order.orderId || attentionOrder.order.id}`}
                  </p>
                  <p className="text-xs text-gray-600 mt-0.5 truncate">
                    {attentionOrder.type === 'payment'
                      ? 'Complete payment to start packing and dispatch'
                      : 'Tap to view your delivery OTP and rider tracking'}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-900 bg-white px-3 h-8 rounded-xl border border-gray-200 flex-shrink-0">
                <span>{attentionOrder.type === 'payment' ? 'Pay Now' : 'View'}</span>
                <FiChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </Link>
        )}

        {/* Filter Tabs */}
        <div
          className="border-b border-gray-200/90 overflow-x-auto scrollbar-hide"
          role="group"
          aria-label="Filter orders by status"
        >
          <div className="flex items-center gap-5 sm:gap-6 w-max">
            {visibleFilters.map(([v, l]) => {
              const count = countsByStatus[v] || 0;
              const isSelected = filter === v;
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => selectFilter(v)}
                  className={cx(
                    'inline-flex items-center gap-1.5 pb-3 border-b-2 text-[13.5px] whitespace-nowrap transition-colors -mb-px',
                    isSelected
                      ? 'border-gray-900 text-gray-900 font-semibold'
                      : 'border-transparent text-gray-500 hover:text-gray-900 font-medium',
                  )}
                >
                  <span>{l}</span>
                  <span className={cx('text-xs tabular-nums', isSelected ? 'text-gray-900' : 'text-gray-400')}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Orders List */}
        {isLoading && !all.length ? (
          <div className="space-y-4">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200/90 p-6">
            <EmptyState
              icon={FiPackage}
              title={
                searchQuery
                  ? 'No matching orders found'
                  : filter === 'all'
                    ? 'No orders placed yet'
                    : 'No orders in this tab'
              }
              body={
                searchQuery
                  ? 'Try another order ID or product name.'
                  : filter === 'all'
                    ? 'Once you checkout, you can track parcels, delivery OTPs, and returns right here.'
                    : 'Switch to All Orders to see your complete purchase history.'
              }
              action={
                searchQuery ? (
                  <Button variant="outlined" onClick={() => setSearchQuery('')}>Clear Search</Button>
                ) : filter === 'all' ? (
                  <Button as={Link} to="/" variant="tonal">Start Shopping</Button>
                ) : (
                  <Button variant="outlined" onClick={() => selectFilter('all')}>View All Orders</Button>
                )
              }
            />
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((o) => {
              const id = o.orderId || o.id;
              const items = Array.isArray(o.items) ? o.items : [];
              const groups = Array.isArray(o.vendorItems) && o.vendorItems.length > 0 ? o.vendorItems : null;
              const status = customerOrderStatus(o);
              const totalUnits = items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
              const paymentBadge = getPaymentBadge(o);
              const awaitingPay = isAwaitingPayment(o);
              const activeGroupOtp = (groups || []).find((g) => g.status === 'shipped' && g.deliveryCode);
              const cardOtp = activeGroupOtp?.deliveryCode || (status === 'shipped' ? o.deliveryCode : null);

              return (
                <article
                  key={id}
                  className="bg-white rounded-2xl border border-gray-200/90 hover:border-gray-300 transition-colors overflow-hidden min-w-0"
                >
                  {/* Card Top: Order # + Placed Date + Status Stamp */}
                  <div className="px-4 sm:px-5 py-3.5 bg-[#FAF9F6] border-b border-gray-200/70 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          to={`/orders/${id}`}
                          className="font-mono text-xs sm:text-sm font-bold text-gray-900 hover:text-primary-700 break-all"
                        >
                          #{id}
                        </Link>
                        <button
                          type="button"
                          onClick={() => copyId(id)}
                          className="text-gray-400 hover:text-gray-800 p-1 rounded-md hover:bg-gray-200/60 transition-colors"
                          aria-label="Copy Order ID"
                          title="Copy Order ID"
                        >
                          {copiedId === id ? (
                            <FiCheck className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <FiCopy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span className="text-xs text-gray-500">· {formatDate(o.createdAt || o.date)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cx('px-2 py-0.5 rounded-md border text-[11px] font-semibold', paymentBadge.toneClass)}>
                        {paymentBadge.label}
                      </span>
                      <OrderStamp status={status} />
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 sm:p-5 space-y-4">
                    {/* Clear Status Hint & Multi-Seller Parcel Chips */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs sm:text-[13px] font-medium text-gray-700">
                        {STATUS_SUBTITLE[status] || 'Order update available'}
                      </p>

                      {groups && groups.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-gray-500">
                            {groups.length} packages:
                          </span>
                          {groups.map((g, idx) => (
                            <span
                              key={g.vendorId || idx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F4F3F0] border border-gray-200 text-[11px] text-gray-700"
                            >
                              <span className="font-medium truncate max-w-[90px]">{g.vendorName || `Seller ${idx + 1}`}</span>
                              <span className="text-gray-400">·</span>
                              <span className="font-semibold text-gray-900">
                                {orderStatusMeta(g.status).label}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Inline OTP preview when out for delivery */}
                    {cardOtp && (
                      <OtpHighlightBanner
                        code={cardOtp}
                        compact
                        title={activeGroupOtp?.vendorName ? `Delivery OTP · ${activeGroupOtp.vendorName}` : 'Delivery OTP'}
                        hint="Share with the delivery partner when parcel arrives"
                      />
                    )}

                    {/* Item Rows */}
                    <div className="divide-y divide-gray-100">
                      {items.slice(0, 2).map((item, idx) => {
                        const qty = item.quantity || 1;
                        const variantText = formatVariantLabel(item.variant || {});
                        return (
                          <div key={item.id || idx} className="py-2.5 first:pt-0 last:pb-0 flex items-center gap-3.5 min-w-0">
                            <Link
                              to={`/product/${item.productId || item.id}`}
                              tabIndex={-1}
                              aria-hidden="true"
                              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-gray-100 overflow-hidden flex-shrink-0 border border-gray-200/70"
                            >
                              {item.image ? (
                                <img src={item.image} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-gray-400">
                                  <FiShoppingBag className="w-5 h-5" aria-hidden />
                                </div>
                              )}
                            </Link>

                            <div className="flex-1 min-w-0">
                              <Link
                                to={`/product/${item.productId || item.id}`}
                                className="text-sm font-semibold text-gray-900 hover:text-primary-700 transition-colors line-clamp-1 sm:line-clamp-2 break-words"
                              >
                                {item.name}
                              </Link>
                              <p className="text-xs text-gray-500 mt-0.5 tabular-nums truncate">
                                Qty {qty}
                                {variantText ? ` · ${variantText}` : ''}
                              </p>
                            </div>

                            <p className="text-sm font-bold text-gray-900 tabular-nums flex-shrink-0">
                              {formatPrice((item.price || 0) * qty)}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {items.length > 2 && (
                      <Link
                        to={`/orders/${id}`}
                        className="inline-block text-xs font-semibold text-primary-700 hover:underline"
                      >
                        + {items.length - 2} more {items.length - 2 === 1 ? 'item' : 'items'} in this order
                      </Link>
                    )}

                    {/* Card Footer: Total + Clear Actions */}
                    <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-baseline gap-2 text-xs text-gray-500 tabular-nums">
                        <span>Total ({totalUnits} {totalUnits === 1 ? 'item' : 'items'}):</span>
                        <span className="text-base font-bold text-gray-900">
                          {formatPrice(o.total || 0)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {awaitingPay ? (
                          <Link
                            to={`/orders/${id}`}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            <FiCreditCard className="w-3.5 h-3.5" aria-hidden />
                            <span>Complete Payment</span>
                          </Link>
                        ) : status !== 'cancelled' && (
                          <Link
                            to={`/track-order/${id}`}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-white hover:bg-gray-50 text-gray-800 text-xs font-semibold border border-gray-300 transition-colors whitespace-nowrap"
                          >
                            <FiTruck className="w-3.5 h-3.5 text-gray-600" aria-hidden />
                            <span>Track</span>
                          </Link>
                        )}
                        <Link
                          to={`/orders/${id}`}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <span>Order Details</span>
                          <FiChevronRight className="w-3.5 h-3.5" aria-hidden />
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}

            {hasMore && filter === 'all' && (
              <div className="pt-2 flex justify-center">
                <Button
                  variant="outlined"
                  size="sm"
                  loading={loadingMore}
                  onClick={async () => {
                    setLoadingMore(true);
                    try {
                      await fetchUserOrders(orderPagination.page + 1, 20);
                    } catch {
                      toast.error('Could not load more orders');
                    } finally {
                      setLoadingMore(false);
                    }
                  }}
                >
                  Load older orders
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </CustomerPortalLayout>
  );
};

/* ---------------- Shared pieces ---------------- */

const ItemRow = ({ item, canRate = false }) => (
  <li className="flex gap-3.5 py-3.5 first:pt-0 last:pb-0 min-w-0 items-center">
    <Link
      to={`/product/${item.productId || item.id}`}
      tabIndex={-1}
      aria-hidden="true"
      className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-gray-100 flex-shrink-0 border border-gray-200/80"
    >
      {item.image ? (
        <img src={item.image} alt="" className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-gray-400">
          <FiShoppingBag className="w-5 h-5" aria-hidden />
        </div>
      )}
    </Link>
    <div className="flex-1 min-w-0">
      <Link
        to={`/product/${item.productId || item.id}`}
        className="text-sm font-semibold text-gray-900 hover:text-primary-700 line-clamp-2 leading-snug break-words"
      >
        {item.name}
      </Link>
      {formatVariantLabel(item.variant || {}) && (
        <p className="text-xs text-gray-500 mt-0.5 break-words">{formatVariantLabel(item.variant || {})}</p>
      )}
      <p className="text-xs text-gray-500 mt-0.5 tabular-nums">
        Qty {item.quantity || 1} × {formatPrice(item.price || 0)}
      </p>
      {canRate && (
        <Link
          to={`/product/${item.productId || item.id}#reviews`}
          className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
        >
          <FiStar className="w-3.5 h-3.5" aria-hidden />
          Rate this product
        </Link>
      )}
    </div>
    <p className="text-sm font-bold text-gray-900 tabular-nums flex-shrink-0">
      {formatPrice((item.price || 0) * (item.quantity || 1))}
    </p>
  </li>
);

const Totals = ({ order }) => {
  const paymentBadge = getPaymentBadge(order);
  return (
    <dl className="space-y-2 text-xs sm:text-sm tabular-nums">
      {order.subtotal != null && (
        <div className="flex justify-between gap-2">
          <dt className="text-gray-500">Items Subtotal</dt>
          <dd className="font-medium text-gray-900">{formatPrice(order.subtotal)}</dd>
        </div>
      )}
      {order.shipping != null && (
        <div className="flex justify-between gap-2">
          <dt className="text-gray-500">Delivery Fee</dt>
          <dd className="font-medium text-gray-900">{order.shipping ? formatPrice(order.shipping) : 'Free'}</dd>
        </div>
      )}
      {order.codCharge > 0 && (
        <div className="flex justify-between gap-2">
          <dt className="text-gray-500">Cash on delivery fee</dt>
          <dd className="font-medium text-gray-900">{formatPrice(order.codCharge)}</dd>
        </div>
      )}
      {order.discount > 0 && (
        <div className="flex justify-between gap-2">
          <dt className="text-gray-500">Discount</dt>
          <dd className="font-semibold text-emerald-600">−{formatPrice(order.discount)}</dd>
        </div>
      )}
      {order.tax != null && (
        <div className="flex justify-between gap-2">
          <dt className="text-gray-500">Estimated GST</dt>
          <dd className="font-medium text-gray-900">{formatPrice(order.tax)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-2 pt-3 border-t border-gray-200 text-base">
        <dt className="font-bold text-gray-900">Order Total</dt>
        <dd className="font-bold text-gray-900">{formatPrice(order.total || 0)}</dd>
      </div>
      {order.walletUsed > 0 && (
        <div className="flex justify-between gap-2">
          <dt className="text-gray-500">Paid from wallet</dt>
          <dd className="font-medium text-gray-900">−{formatPrice(order.walletUsed)}</dd>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 text-xs text-gray-500 pt-1">
        <dt>Payment</dt>
        <dd className="flex items-center gap-2 font-medium text-gray-800">
          <span>
            {order.paymentMethod === 'cod'
              ? 'Cash on Delivery'
              : order.paymentMethod === 'emi'
                ? `EMI${order.emiDetails?.provider ? ` · ${order.emiDetails.provider}` : ''}`
                : order.paymentMethod === 'wallet'
                  ? 'Wallet'
                  : 'Online payment'}
          </span>
          <span className={cx('px-2 py-0.5 rounded-md border text-[11px] font-semibold', paymentBadge.toneClass)}>
            {paymentBadge.label}
          </span>
        </dd>
      </div>
    </dl>
  );
};

const useResolvedOrder = (orderId, { publicFallback = false } = {}) => {
  const { getOrder, fetchOrderById, fetchPublicTrackingOrder, lastError } = useOrderStore();
  const [resolving, setResolving] = useState(true);
  const order = getOrder(orderId);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (orderId) {
        const found = await fetchOrderById(orderId);
        if (!found && publicFallback) await fetchPublicTrackingOrder(orderId);
      }
      if (alive) setResolving(false);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  return { order, resolving: resolving && !order, lastError };
};

/* ---------------- Order detail ---------------- */

export const OrderDetailPage = () => {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { cancelOrder, requestReturn, uploadReturnImages, fetchOrderById, fetchUserReturns } = useOrderStore();
  const addItem = useCartStore((s) => s.addItem);
  const { order, resolving } = useResolvedOrder(orderId);
  const cancelWindow = useStoreSettings((st) => st.settings.orders.cancellationTimeLimit);
  const returnWindowDays = Number(useStoreSettings((st) => st.settings.orders.returnWindowDays) ?? 7);
  const reviewsOn = useStoreSettings((st) => st.settings.features?.reviewsEnabled) !== false;

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [cancelling, setCancelling] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnVendor, setReturnVendor] = useState('');
  const [returnItems, setReturnItems] = useState({});
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [returnPhotos, setReturnPhotos] = useState([]);
  const [paying, setPaying] = useState(false);
  const [orderReturns, setOrderReturns] = useState([]);

  useEffect(() => {
    let active = true;
    const st = String(order?.status || '').toLowerCase();
    const hasDeliveredGroup = (order?.vendorItems || []).some(
      (g) => String(g?.status || '').toLowerCase() === 'delivered',
    );
    if (!user?.id || !order?.id || (!['delivered', 'returned'].includes(st) && !hasDeliveredGroup)) {
      setOrderReturns([]);
      return undefined;
    }
    fetchUserReturns({ orderId: order.id, limit: 20 })
      .then((list) => {
        if (active) setOrderReturns(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id, order?.id, order?.status, order?.vendorItems, fetchUserReturns]);

  useRealtimeStream(
    'user',
    (evt) => {
      if (!order?.id || !matchesRealtimeOrder(evt, order)) return;
      fetchOrderById(order.id, { silent: true }).catch(() => null);
      fetchUserReturns({ orderId: order.id, limit: 20 })
        .then((list) => {
          if (Array.isArray(list)) setOrderReturns(list);
        })
        .catch(() => {});
    },
    { enabled: Boolean(user?.id && order?.id) },
  );

  if (resolving) {
    return (
      <CustomerPortalLayout activeKey="orders" pageTitle="Order Details">
        <div className="bg-white rounded-2xl p-8 border border-gray-200/90 flex justify-center py-16">
          <Spinner label="Loading order details..." />
        </div>
      </CustomerPortalLayout>
    );
  }

  if (!order) {
    return (
      <CustomerPortalLayout activeKey="orders" pageTitle="Order Details">
        <div className="bg-white rounded-2xl p-6 border border-gray-200/90">
          <NotFound
            title="Order not found"
            body="Check the order ID or return to your orders list."
            to="/orders"
            action="Back to My Orders"
          />
        </div>
      </CustomerPortalLayout>
    );
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const status = customerOrderStatus(order);
  const rawStatus = String(order.status || '').toLowerCase();
  const awaitingPayment = isAwaitingPayment(order);
  const paymentBadge = getPaymentBadge(order);
  const groups = Array.isArray(order.vendorItems) && order.vendorItems.length > 0 ? order.vendorItems : null;
  const vendors =
    Array.isArray(order.vendors) && order.vendors.length > 0
      ? order.vendors
      : (groups || [])
          .map((g) => ({
            id: String(g?.vendorId?._id || g?.vendorId || ''),
            name: g?.vendorName || 'Seller',
          }))
          .filter((v) => v.id);

  const getItemKey = (it) => `${String(it?.productId || it?.id || '')}::${String(it?.variantKey || '')}`;
  const getReturnableItemsForVendor = (vendorId) => {
    const vid = String(vendorId || '');
    const matchingGroup = (groups || []).find((g) => String(g?.vendorId?._id || g?.vendorId || '') === vid);
    if (groups && matchingGroup && String(matchingGroup.status || '').toLowerCase() !== 'delivered') {
      return [];
    }
    const vendorOrderItems =
      matchingGroup && Array.isArray(matchingGroup.items) && matchingGroup.items.length > 0
        ? matchingGroup.items
        : items.filter((it) => !vid || !it.vendorId || String(it.vendorId) === vid);

    const priorReturns = orderReturns.filter(
      (r) => r.status !== 'rejected' && (!vid || String(r.vendorId?._id || r.vendorId || '') === vid),
    );
    if (priorReturns.some((r) => !Array.isArray(r.items) || r.items.length === 0)) {
      return [];
    }
    const returnedByKey = new Map();
    const returnedByProduct = new Map();
    for (const r of priorReturns) {
      for (const ri of r.items || []) {
        const key = getItemKey(ri);
        const qty = Number(ri?.quantity || 0);
        returnedByKey.set(key, (returnedByKey.get(key) || 0) + qty);
        const pid = String(ri?.productId || ri?.id || '');
        returnedByProduct.set(pid, (returnedByProduct.get(pid) || 0) + qty);
      }
    }
    return vendorOrderItems
      .map((it) => {
        const key = getItemKey(it);
        const pid = String(it?.productId || it?.id || '');
        const prior = it?.variantKey ? returnedByKey.get(key) || 0 : returnedByProduct.get(pid) || 0;
        const maxQty = Math.max(0, Number(it?.quantity || 1) - prior);
        return { ...it, itemKey: key, maxQty };
      })
      .filter((it) => it.maxQty > 0);
  };

  // Returns stay open for returnWindowDays after delivery; after that the button disappears.
  const withinReturnWindow = (deliveredAtRaw) => {
    const at = new Date(deliveredAtRaw || order.deliveredAt || order.updatedAt || 0).getTime();
    return Boolean(at) && Date.now() <= at + returnWindowDays * 86_400_000;
  };
  const deliveredVendors = groups
    ? groups
        .filter((g) => String(g?.status || '').toLowerCase() === 'delivered' && withinReturnWindow(g?.deliveredAt))
        .map((g) => ({
          id: String(g?.vendorId?._id || g?.vendorId || ''),
          name: g?.vendorName || vendors.find((v) => String(v.id) === String(g?.vendorId))?.name || 'Seller',
        }))
        .filter((v) => v.id)
    : rawStatus === 'delivered' && withinReturnWindow(order.deliveredAt)
      ? vendors.length > 0
        ? vendors
        : [{ id: '', name: 'Seller' }]
      : [];

  const returnableVendors = deliveredVendors.filter((v) => getReturnableItemsForVendor(v.id).length > 0);
  const initReturnSelection = (vid) => {
    const next = {};
    for (const it of getReturnableItemsForVendor(vid)) {
      next[it.itemKey] = it.maxQty;
    }
    setReturnItems(next);
  };

  const hasShippedOrDeliveredGroup = (groups || []).some((g) =>
    ['shipped', 'out_for_delivery', 'delivered', 'returned'].includes(String(g?.status || '').toLowerCase()),
  );
  const canCancel =
    ['pending', 'processing'].includes(rawStatus) &&
    !hasShippedOrDeliveredGroup &&
    (cancelWindow === 0 || Date.now() - new Date(order.date).getTime() < cancelWindow * 3600 * 1000);
  const canReturn = !awaitingPayment && returnableVendors.length > 0;
  const shippedGroups = (groups || []).filter((g) => String(g?.status || '').toLowerCase() === 'shipped');
  const groupOtps = shippedGroups.filter((g) => g.deliveryCode);
  const orderLevelOtp =
    (rawStatus === 'shipped' || shippedGroups.length > 0) && groupOtps.length === 0 ? order.deliveryCode : null;
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];

  const reorder = () => {
    let added = 0;
    items.forEach((it) => {
      if (
        addItem({
          id: it.id,
          name: it.name,
          price: it.price,
          image: it.image,
          quantity: it.quantity,
          variant: it.variant || undefined,
        })
      ) {
        added += 1;
      }
    });
    if (added) {
      toast.success('Items added to cart');
      navigate('/checkout');
    }
  };

  const payNow = async () => {
    setPaying(true);
    try {
      const result = await payForOrder({ order: { ...order, orderId: order.id }, user });
      if (result === 'paid') toast.success('Payment received');
    } catch (err) {
      toast.error(err.message);
    } finally {
      await fetchOrderById(order.id);
      setPaying(false);
    }
  };

  const doCancel = async () => {
    setCancelling(true);
    try {
      await cancelOrder(order.id, cancelReason);
      await fetchOrderById(order.id);
      toast.success(order.paymentStatus === 'paid' ? 'Order cancelled. Refund initiated.' : 'Order cancelled');
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not cancel this order');
    } finally {
      setCancelling(false);
      setConfirmCancel(false);
    }
  };

  const submitReturn = async () => {
    if (reason.trim().length < 5) return toast.error('Tell us a little more about the problem');
    if (returnableVendors.length > 1 && !returnVendor) return toast.error('Choose which seller’s items to return');
    const vendorId = returnVendor || (returnableVendors.length === 1 ? returnableVendors[0].id : '');
    const candidateItems = getReturnableItemsForVendor(vendorId);
    const payloadItems = candidateItems
      .filter((it) => Number(returnItems[it.itemKey] || 0) > 0)
      .map((it) => ({
        productId: it.productId || it.id,
        quantity: Math.min(it.maxQty, Math.max(1, Number(returnItems[it.itemKey] || 1))),
        ...(it.variantKey ? { variantKey: it.variantKey } : {}),
      }));
    if (candidateItems.length > 0 && payloadItems.length === 0) {
      return toast.error('Select at least one item to return');
    }
    if (returnPhotos.length === 0) return toast.error('Add at least one photo of the item');
    setSubmitting(true);
    try {
      const images = await uploadReturnImages(returnPhotos);
      await requestReturn(order.id, {
        reason: reason.trim(),
        images,
        ...(vendorId ? { vendorId } : {}),
        ...(payloadItems.length > 0 ? { items: payloadItems } : {}),
      });
      const updatedReturns = await fetchUserReturns({ orderId: order.id, limit: 20 }).catch(() => null);
      if (Array.isArray(updatedReturns)) setOrderReturns(updatedReturns);
      toast.success('Return request submitted');
      setReturnOpen(false);
      setReason('');
      setReturnItems({});
      setReturnPhotos([]);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not request a return');
    } finally {
      setSubmitting(false);
    }
  };

  const expectedBy = (() => {
    const dates = (order.vendorItems || []).map((g) => g.estimatedDeliveryTo).filter(Boolean);
    const latest = dates.length ? dates.sort().pop() : order.estimatedDelivery;
    if (!latest) return '';
    const d = new Date(latest);
    return Number.isNaN(d.getTime())
      ? ''
      : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  })();

  const statusHeadline =
    status === 'delivered'
      ? 'Package Delivered'
      : status === 'shipped'
        ? 'On The Way To You'
        : status === 'out_for_delivery'
          ? 'Out for Delivery Today'
          : status === 'cancelled'
            ? 'Order Cancelled'
            : status === 'returned'
              ? 'Order Returned'
              : status === 'processing'
                ? 'Seller is Packing Your Order'
                : awaitingPayment
                  ? 'Payment Needed to Confirm'
                  : 'Order Placed';

  return (
    <CustomerPortalLayout activeKey="orders" pageTitle={`Order #${order.id}`}>
      <div className="space-y-4 sm:space-y-5">
        {/* Compact Top Context Header */}
        <div className="bg-white rounded-2xl border border-gray-200/90 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/orders"
              aria-label="Back to orders"
              className="w-9 h-9 rounded-xl bg-[#F4F3F0] hover:bg-gray-200 text-gray-800 flex items-center justify-center flex-shrink-0 transition-colors"
            >
              <FiArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <PortalHeading className="font-mono text-sm sm:text-base font-bold text-gray-900 break-all">
                  #{order.id}
                </PortalHeading>
                <button
                  type="button"
                  onClick={() => copyToClipboard(order.id, 'Order ID')}
                  aria-label="Copy Order ID"
                  className="p-1 rounded-md text-gray-400 hover:text-gray-800 hover:bg-gray-100"
                >
                  <FiCopy className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Placed {formatDate(order.date, { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className={cx('px-2.5 py-0.5 rounded-md border text-[11px] font-semibold', paymentBadge.toneClass)}>
              {paymentBadge.label}
            </span>
            <OrderStamp status={status} />
          </div>
        </div>

        {/* Urgent Awaiting Payment Callout */}
        {awaitingPayment && (
          <div className="p-4 sm:p-5 rounded-2xl border border-amber-300 bg-amber-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0">
                <FiClock className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold text-gray-900">Complete Payment to Confirm</p>
                <p className="text-xs sm:text-sm text-gray-700 mt-0.5 break-words">
                  {order.paymentStatus === 'failed' ? 'Your previous payment attempt did not succeed. ' : ''}
                  Sellers start packing right after payment succeeds.
                </p>
              </div>
            </div>
            <Button size="md" icon={FiCreditCard} loading={paying} onClick={payNow} className="flex-shrink-0">
              Pay {formatPrice(order.downPaymentAmount || (Number(order.total || 0) - Number(order.walletUsed || 0)))}
            </Button>
          </div>
        )}

        {/* Order Progress & Quick Actions Card */}
        <div className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-gray-100">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Current Stage</p>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 mt-0.5">{statusHeadline}</h2>
            </div>
            {expectedBy && !['delivered', 'cancelled', 'returned'].includes(rawStatus) && (
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                Arriving by {expectedBy}
              </span>
            )}
          </div>

          <div className="py-1">
            <OrderTimeline status={status} history={history} placedAt={order.date} />
          </div>

          {orderLevelOtp && (
            <OtpHighlightBanner
              code={orderLevelOtp}
              title="Your Delivery Security OTP"
              hint="Share this 6-digit code with your delivery partner only after checking your package."
            />
          )}

          {rawStatus === 'cancelled' && order.cancellationReason && (
            <div className="text-xs text-gray-700 bg-[#FAF9F6] p-3.5 rounded-xl border border-gray-200/70 flex items-start gap-2">
              <FiAlertCircle className="w-4 h-4 text-gray-500 mt-0.5 flex-shrink-0" />
              <p className="break-words">
                Cancellation reason: <strong className="text-gray-900">{order.cancellationReason}</strong>
              </p>
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center gap-2">
            {!awaitingPayment && rawStatus !== 'cancelled' && (
              <Button as={Link} to={`/track-order/${order.id}`} variant="tonal" size="sm" icon={FiTruck}>
                Track Package
              </Button>
            )}
            <Button variant="outlined" size="sm" icon={FiRefreshCw} onClick={reorder}>
              Buy Again
            </Button>
            {canReturn && (
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  const initialVendor = returnableVendors.length === 1 ? returnableVendors[0].id : '';
                  setReturnVendor(initialVendor);
                  initReturnSelection(initialVendor);
                  setReturnOpen(true);
                }}
              >
                Request Return
              </Button>
            )}
            {canCancel && (
              <Button variant="danger" size="sm" onClick={() => setConfirmCancel(true)}>
                Cancel Order
              </Button>
            )}
            <Link
              to="/help"
              className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-gray-900 px-2 py-1"
            >
              <FiHelpCircle className="w-3.5 h-3.5" />
              <span>Need help?</span>
            </Link>
          </div>
        </div>

        {/* Packages & Shipments (Grouped Clearly by Seller Parcel) */}
        <div className="space-y-4">
          {groups ? (
            groups.map((g, idx) => {
              const gStatus = String(g.status || 'pending').toLowerCase();
              const hasTracking =
                (g.shipment?.awb && g.shipment.status !== 'cancelled') ||
                g.deliveryMethod === 'manual' ||
                g.deliveryBoyId ||
                g.manualDelivery?.deliveryBoyName ||
                g.manualDelivery?.partnerName;

              return (
                <section
                  key={g.vendorId || idx}
                  className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden"
                >
                  <div className="px-4 sm:px-5 py-3.5 bg-[#FAF9F6] border-b border-gray-200/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-white border border-gray-200 text-xs font-bold text-gray-700 flex items-center justify-center flex-shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                          {groups.length > 1
                            ? `Package ${idx + 1} of ${groups.length} · ${g.vendorName || 'Seller'}`
                            : `Sold by ${g.vendorName || 'Seller'}`}
                        </h3>
                      </div>
                    </div>
                    {!awaitingPayment && <OrderStamp status={gStatus} />}
                  </div>

                  <div className="p-4 sm:p-5 space-y-4">
                    {gStatus === 'shipped' && g.deliveryCode && (
                      <OtpHighlightBanner
                        code={g.deliveryCode}
                        compact
                        title={`Delivery OTP${groups.length > 1 ? ` · ${g.vendorName || 'This Package'}` : ''}`}
                        hint="Share with rider only after verifying items in this parcel."
                      />
                    )}

                    {hasTracking && rawStatus !== 'cancelled' && (
                      <CourierTracking order={order} filterVendorId={g.vendorId} />
                    )}

                    {gStatus === 'cancelled' && g.cancelReason && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 break-words">
                        Cancelled: {g.cancelReason}
                      </p>
                    )}

                    <ul className="divide-y divide-gray-100">
                      {g.items.map((it, i) => (
                        <ItemRow key={it.id || i} item={it} canRate={reviewsOn && gStatus === 'delivered'} />
                      ))}
                    </ul>
                  </div>
                </section>
              );
            })
          ) : (
            <section className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-4">
              <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
                <FiShoppingBag className="text-primary-600" />
                <span>Items in this Order ({items.length})</span>
              </h3>
              <ul className="divide-y divide-gray-100">
                {items.map((it, i) => (
                  <ItemRow key={it.id || i} item={it} canRate={reviewsOn && status === 'delivered'} />
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Return & Refund Status Section */}
        {orderReturns.length > 0 && (
          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
              <FiRefreshCw className="text-primary-600" />
              <span>Returns &amp; Refunds ({orderReturns.length})</span>
            </h3>
            <div className="space-y-3">
              {orderReturns.map((ret) => {
                const rider = ret.deliveryBoyId && typeof ret.deliveryBoyId === 'object' ? ret.deliveryBoyId : null;
                const sellerLabel =
                  ret.vendorId?.storeName ||
                  vendors.find((v) => String(v.id) === String(ret.vendorId?._id || ret.vendorId))?.name;
                const returnItemsList = Array.isArray(ret.items) ? ret.items : [];
                return (
                  <div
                    key={ret.id || ret._id}
                    className="rounded-2xl border border-gray-200 bg-[#FAF9F6] p-4 space-y-3 min-w-0"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-900 break-words">
                          {sellerLabel
                            ? `Return to ${sellerLabel}`
                            : `Return #${String(ret.id || ret._id).slice(-6).toUpperCase()}`}
                        </p>
                        <p className="text-xs text-gray-600 mt-0.5 break-words">Reason: {ret.reason}</p>
                      </div>
                      <OrderStamp status={`return_${ret.status}`} />
                    </div>

                    {returnItemsList.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {returnItemsList.map((ri, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs text-gray-800"
                          >
                            <span className="truncate max-w-[180px] font-medium">{ri.name || 'Item'}</span>
                            <span className="text-gray-500 font-semibold tabular-nums">× {ri.quantity || 1}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {ret.status === 'rejected' && ret.rejectionReason && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 break-words">
                        Rejection reason: {ret.rejectionReason}
                      </p>
                    )}

                    {ret.pickupMethod === 'shiprocket' && ret.shipment?.awb ? (
                      <div className="rounded-xl p-3 border border-gray-200 bg-white space-y-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-gray-900 break-words">
                            {ret.shipment.courierName || 'Reverse Courier'} ·{' '}
                            <span className="font-mono break-all">{ret.shipment.awb}</span>
                          </span>
                          {ret.shipment.trackingUrl && /^https?:\/\//i.test(String(ret.shipment.trackingUrl).trim()) && (
                            <a
                              href={String(ret.shipment.trackingUrl).trim()}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary-700 font-semibold hover:underline"
                            >
                              Track Courier
                            </a>
                          )}
                        </div>
                        {ret.shipment.currentStatus && (
                          <p className="text-gray-600 break-words">
                            Status: <strong className="text-gray-900">{ret.shipment.currentStatus}</strong>
                            {ret.shipment.currentLocation ? ` · ${ret.shipment.currentLocation}` : ''}
                          </p>
                        )}
                      </div>
                    ) : (
                      <>
                        {rider && (
                          <div className="text-xs text-gray-700 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>
                              Pickup partner: <strong>{rider.name}</strong>
                            </span>
                            {rider.phone && (
                              <a href={`tel:${rider.phone}`} className="text-primary-700 font-semibold hover:underline">
                                Call {rider.phone}
                              </a>
                            )}
                          </div>
                        )}
                        {ret.status === 'pickup_assigned' && ret.pickupCode && (
                          <OtpHighlightBanner
                            code={ret.pickupCode}
                            compact
                            title="Return Pickup OTP"
                            hint="Share this 6-digit code with the rider when handing back the items."
                          />
                        )}
                      </>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 pt-2.5 border-t border-gray-200/70">
                      <span>
                        Estimated Refund:{' '}
                        <strong className="text-gray-900 tabular-nums">{formatPrice(ret.refundAmount || 0)}</strong>
                      </span>
                      <span className="font-semibold text-gray-900">{getReturnRefundSummary(ret)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Shipping Address & Cost Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
              <FiMapPin className="text-amber-500 flex-shrink-0" />
              <span>Delivery Address</span>
            </h3>
            <AddressSummary address={order.shippingAddress || {}} />
          </div>

          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
              <FiCreditCard className="text-primary-600 flex-shrink-0" />
              <span>Payment Summary</span>
            </h3>
            <Totals order={order} />
          </div>
        </div>

        {!awaitingPayment && <OrderChat orderId={order.id} />}
      </div>

      {/* Cancel Order Sheet */}
      <Sheet
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Cancel this order?"
        footer={
          <div className="flex gap-3">
            <Button variant="outlined" size="lg" className="flex-1" onClick={() => setConfirmCancel(false)}>
              Keep Order
            </Button>
            <Button
              variant="dark"
              size="lg"
              loading={cancelling}
              className="flex-1 !bg-discount-600 hover:!bg-discount-700 text-white"
              onClick={doCancel}
            >
              Confirm Cancel
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {order.paymentStatus === 'paid' && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              Your online payment will be automatically refunded back to your original payment method.
            </div>
          )}
          <p className="text-xs sm:text-sm font-medium text-gray-700">Select a reason for cancelling:</p>
          <div className="space-y-2">
            {CANCEL_REASONS.map((r) => {
              const selected = cancelReason === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setCancelReason(r)}
                  className={cx(
                    'w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors',
                    selected
                      ? 'border-gray-900 bg-gray-900 text-white'
                      : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400',
                  )}
                >
                  <span>{r}</span>
                  {selected && <FiCheck className="w-4 h-4 flex-shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </Sheet>

      {/* Request Return Sheet */}
      <Sheet
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        title="Request Return"
        footer={
          <Button size="lg" block loading={submitting} onClick={submitReturn}>
            Submit Return Request
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-gray-600">
            Choose the items and quantities you want to return, then pick or enter the reason.
          </p>

          {returnableVendors.length > 1 && (
            <Select
              label="Seller"
              value={returnVendor}
              onChange={(e) => {
                const nextVendor = e.target.value;
                setReturnVendor(nextVendor);
                initReturnSelection(nextVendor);
              }}
            >
              <option value="">Select seller</option>
              {returnableVendors.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </Select>
          )}

          {(() => {
            const activeVendorId =
              returnVendor || (returnableVendors.length === 1 ? returnableVendors[0].id : '');
            const activeItems =
              activeVendorId || returnableVendors.length === 1
                ? getReturnableItemsForVendor(activeVendorId)
                : [];
            if (!activeItems.length) return null;
            return (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-700">Select items to return</p>
                <div className="divide-y divide-gray-200/80 rounded-2xl border border-gray-200 bg-[#FAF9F6]">
                  {activeItems.map((it) => {
                    const selectedQty = Number(returnItems[it.itemKey] || 0);
                    const checked = selectedQty > 0;
                    return (
                      <div key={it.itemKey} className="flex items-center justify-between gap-3 px-3 py-3">
                        <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setReturnItems((prev) => ({
                                ...prev,
                                [it.itemKey]: e.target.checked ? it.maxQty : 0,
                              }))
                            }
                            className="w-4 h-4 rounded border-gray-300 text-primary-600"
                          />
                          {it.image && (
                            <img
                              src={it.image}
                              alt=""
                              className="w-10 h-10 rounded-lg object-cover border border-gray-200 bg-white flex-shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-gray-900 truncate">{it.name}</p>
                            <p className="text-[11px] text-gray-500 tabular-nums">
                              Eligible qty: {it.maxQty} · {formatPrice(it.price || 0)}
                            </p>
                          </div>
                        </label>

                        {checked && it.maxQty > 1 && (
                          <div className="inline-flex items-center rounded-xl border border-gray-200 bg-white flex-shrink-0">
                            <button
                              type="button"
                              aria-label="Decrease return quantity"
                              onClick={() =>
                                setReturnItems((prev) => ({
                                  ...prev,
                                  [it.itemKey]: Math.max(1, selectedQty - 1),
                                }))
                              }
                              className="w-7 h-7 flex items-center justify-center text-gray-600 hover:text-gray-900"
                            >
                              <FiMinus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-bold tabular-nums text-gray-900">
                              {selectedQty}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase return quantity"
                              onClick={() =>
                                setReturnItems((prev) => ({
                                  ...prev,
                                  [it.itemKey]: Math.min(it.maxQty, selectedQty + 1),
                                }))
                              }
                              className="w-7 h-7 flex items-center justify-center text-gray-600 hover:text-gray-900"
                            >
                              <FiPlus className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-700">Quick reason presets</p>
            <div className="flex flex-wrap gap-1.5">
              {RETURN_REASONS.map((preset) => {
                const active = reason === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReason(preset)}
                    className={cx(
                      'px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors',
                      active
                        ? 'bg-gray-900 border-gray-900 text-white'
                        : 'bg-white border-gray-200 text-gray-700 hover:border-gray-400',
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <Textarea
            label="Details & Reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Describe what happened with the item..."
          />

          <ReturnPhotoPicker files={returnPhotos} onChange={setReturnPhotos} onError={(msg) => toast.error(msg)} />
        </div>
      </Sheet>
    </CustomerPortalLayout>
  );
};

/* ---------------- Public Tracking Page ---------------- */

export const TrackOrderPage = () => {
  const { orderId } = useParams();
  const user = useAuthStore((s) => s.user);
  const { fetchOrderById, fetchPublicTrackingOrder } = useOrderStore();
  const { order, resolving, lastError } = useResolvedOrder(orderId, { publicFallback: true });

  const status = customerOrderStatus(order || {});
  const isLive = ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery'].includes(status);

  const refreshTrackOrder = async () => {
    const found = await fetchOrderById(orderId, { silent: true });
    if (!found) await fetchPublicTrackingOrder(orderId, { silent: true });
  };

  useRealtimeStream(
    'user',
    (evt) => {
      if (matchesRealtimeOrder(evt, order || orderId)) {
        refreshTrackOrder().catch(() => null);
      }
    },
    { enabled: Boolean(user?.id && isLive && (order?.id || orderId)) },
  );

  usePublicOrderTrackingStream(
    order?.id || orderId,
    () => {
      refreshTrackOrder().catch(() => null);
    },
    Boolean(!user?.id && isLive && (order?.id || orderId)),
  );

  useEffect(() => {
    if (!isLive) return undefined;
    const t = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      await refreshTrackOrder();
    }, 60000);
    return () => clearInterval(t);
  }, [isLive, orderId, fetchOrderById, fetchPublicTrackingOrder]);

  if (resolving) return <Spinner label="Locating your shipment..." />;
  if (!order) {
    return (
      <>
        <PageHeader title="Track Shipment" showShopActions={false} />
        <Container narrow className="py-12">
          <NotFound
            title="Order not found"
            body={lastError || 'Check the order tracking number and try again.'}
            to={user?.id ? '/orders' : '/'}
            action={user?.id ? 'Your Orders' : 'Go to Homepage'}
          />
        </Container>
      </>
    );
  }

  const addr = order.shippingAddress || {};
  const hasAddr = addr.name || addr.address || addr.city;
  const rawTrackStatus = String(order.status || '').toLowerCase();
  const shippedTrackGroups = (order.vendorItems || []).filter(
    (g) => String(g?.status || '').toLowerCase() === 'shipped',
  );
  const trackGroupOtps = shippedTrackGroups.filter((g) => g.deliveryCode);
  const trackOtp =
    (rawTrackStatus === 'shipped' || shippedTrackGroups.length > 0) && trackGroupOtps.length === 0
      ? order.deliveryCode
      : null;
  const hasDeliveryInfo = (order.vendorItems || []).some(
    (g) =>
      g.shipment?.awb ||
      g.deliveryMethod === 'manual' ||
      g.deliveryBoyId ||
      g.manualDelivery?.deliveryBoyName ||
      g.manualDelivery?.partnerName,
  );

  return (
    <>
      <PageHeader
        title="Track Shipment"
        subtitle={`Order #${order.id || orderId}`}
        actions={<OrderStamp status={status} />}
        showShopActions={false}
      />
      <Container className="pt-4 lg:pt-0 pb-14 max-w-5xl">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start">
          <div className="lg:col-span-2 space-y-4 min-w-0">
            <Card className="p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-gray-100">
                <div>
                  <p className="text-xs text-gray-500">
                    Placed {formatDate(order.date, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                  <p className="mt-1 text-lg sm:text-xl font-bold text-gray-900">
                    {STATUS_SUBTITLE[status] || 'Tracking available'}
                  </p>
                </div>
                {isLive && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Live updates</span>
                  </span>
                )}
              </div>
              <div className="mt-5">
                <OrderTimeline status={status} history={order.statusHistory} placedAt={order.date} />
              </div>
              {order.trackingNumber && (
                <p className="mt-5 text-xs text-gray-500 break-all">
                  Tracking AWB: <span className="font-mono text-gray-900 font-bold">{order.trackingNumber}</span>
                </p>
              )}
            </Card>

            {hasDeliveryInfo && status !== 'cancelled' && (
              <Card className="p-4 sm:p-6 space-y-3">
                <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <FiTruck className="text-primary-600" />
                  <span>Delivery &amp; Courier Details</span>
                </h2>
                <CourierTracking order={order} />
              </Card>
            )}
          </div>

          <div className="space-y-4 min-w-0">
            {trackGroupOtps.length > 0 ? (
              trackGroupOtps.map((g) => (
                <OtpHighlightBanner
                  key={g.vendorId}
                  code={g.deliveryCode}
                  title={`Delivery OTP · ${g.vendorName || 'Seller'}`}
                  hint="Share when this package arrives."
                />
              ))
            ) : (
              trackOtp && (
                <OtpHighlightBanner
                  code={trackOtp}
                  title="Delivery OTP"
                  hint="Share with rider when parcel arrives."
                />
              )
            )}

            {hasAddr && (
              <Card className="p-4 sm:p-5">
                <h2 className="text-sm font-bold text-gray-900 mb-2 flex items-center gap-2">
                  <FiMapPin className="text-amber-500" />
                  <span>Shipping Destination</span>
                </h2>
                <AddressSummary address={addr} />
              </Card>
            )}

            {user?.id && (
              <Button as={Link} to={`/orders/${order.id || orderId}`} variant="outlined" block>
                View Complete Order Details
              </Button>
            )}
          </div>
        </div>
      </Container>
    </>
  );
};

/* ---------------- Confirmation ---------------- */

export const OrderConfirmationPage = () => {
  const { orderId } = useParams();
  const { order, resolving } = useResolvedOrder(orderId);

  if (resolving) return <Spinner label="Confirming your order..." />;

  return (
    <>
      <PageHeader title="Order Confirmed" backTo="/" showShopActions={false} />
      <Container narrow className="pt-8 lg:pt-12 pb-16">
        <div className="text-center">
          <span className="mx-auto w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <FiCheck className="text-3xl" aria-hidden />
          </span>
          <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-gray-900">Order Confirmed!</h1>
          <p className="mt-2 text-xs sm:text-sm text-gray-500 break-words">
            Order <span className="font-mono font-bold text-gray-900 break-all">#{order?.id || orderId}</span>
            {order?.shippingAddress?.email || order?.userId?.email ? ' · Confirmation sent to your email.' : ''}
          </p>
        </div>

        {/* Simple Next Steps Guide */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
          {[
            ['1. Seller confirms', 'Your items are verified and prepared for dispatch.'],
            ['2. Live tracking', 'Follow packing and transit progress in My Orders.'],
            ['3. Safe handover', 'Use your 6-digit Delivery OTP when the parcel arrives.'],
          ].map(([stepTitle, stepBody]) => (
            <div key={stepTitle} className="rounded-2xl bg-white border border-gray-200/90 p-3.5">
              <p className="text-xs font-bold text-gray-900">{stepTitle}</p>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">{stepBody}</p>
            </div>
          ))}
        </div>

        {order && (
          <Card className="mt-5 p-4 sm:p-6 rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-gray-100">
              <h2 className="text-sm font-bold text-gray-900">
                {(order.items || []).length} {(order.items || []).length === 1 ? 'item' : 'items'} ordered
              </h2>
              <OrderStamp status={customerOrderStatus(order)} />
            </div>
            <ul className="divide-y divide-gray-100">
              {(order.items || []).map((it, i) => (
                <ItemRow key={it.id || i} item={it} />
              ))}
            </ul>
            <div className="pt-4 mt-4 border-t border-gray-100 grid sm:grid-cols-2 gap-6">
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Delivering to</h3>
                <AddressSummary address={order.shippingAddress || {}} />
              </div>
              <Totals order={order} />
            </div>
          </Card>
        )}

        <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
          <Button as={Link} to={`/orders/${order?.id || orderId}`} size="lg">
            Track Order in Account
          </Button>
          <Button as={Link} to="/" size="lg" variant="outlined">
            Continue Shopping
          </Button>
        </div>
      </Container>
    </>
  );
};
