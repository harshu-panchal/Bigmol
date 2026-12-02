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
} from 'react-icons/fi';
import { useOrderStore } from '../../shared/store/orderStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useCartStore } from '../../shared/store/useStore';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel } from '../../shared/utils/variant';
import { customerOrderStatus, formatDate, isAwaitingPayment } from '../lib/catalog';
import { payForOrder } from '../lib/razorpay';
import { Container } from '../layout/StoreLayout';
import CustomerPortalLayout from '../components/CustomerPortalLayout';
import OrderChat from '../components/OrderChat';
import { AddressSummary, CourierTracking, NotFound, OrderStamp, OrderTimeline } from '../components/Blocks';
import { Button, Card, EmptyState, PageHeader, PortalHeading, Select, Sheet, Skeleton, Spinner, Textarea, cx } from '../ui';
import { useStoreSettings } from '../lib/storeSettings';

const IN_PROGRESS_STATUSES = new Set(['awaiting_payment', 'pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery']);

const FILTERS = [
  ['all', 'All Orders'],
  ['in_progress', 'In Progress'],
  ['delivered', 'Delivered'],
  ['cancelled', 'Cancelled'],
  ['returned', 'Returned'],
];

const STATUS_SUBTITLE = {
  awaiting_payment: 'Complete payment to confirm your order',
  pending: 'Order received by seller',
  confirmed: 'Order confirmed by seller',
  processing: 'Seller is packing your items',
  shipped: 'Package is on the way',
  out_for_delivery: 'Out for delivery today',
  delivered: 'Delivered to your address',
  cancelled: 'This order was cancelled',
  returned: 'Return processed',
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
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(id).then(() => toast.success('Order ID copied')).catch(() => toast.success(`Order #${id}`));
    } else {
      toast.success(`Order #${id}`);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <CustomerPortalLayout activeKey="orders" pageTitle="Orders & Shipments">
      <div className="space-y-5">
        {/* Clean Page Header + Search */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <PortalHeading className="text-xl sm:text-2xl font-semibold text-gray-900 tracking-tight">
              Your Orders
            </PortalHeading>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5 tabular-nums">
              {all.length} {all.length === 1 ? 'order' : 'orders'} placed · Track deliveries, view invoices, or request returns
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

        {/* Underline Filter Tabs */}
        <div className="border-b border-gray-200/90 overflow-x-auto scrollbar-hide" role="group" aria-label="Filter orders by status">
          <div className="flex items-center gap-6 w-max">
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

        {isLoading && !all.length ? (
          <div className="space-y-4">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200/90 p-6">
            <EmptyState
              icon={FiPackage}
              title={searchQuery ? 'No matching orders found' : filter === 'all' ? 'No orders placed yet' : 'No orders in this category'}
              body={
                searchQuery
                  ? 'Check your order search term or clear the filter.'
                  : filter === 'all'
                    ? 'When you order, track your delivery progress and package arrivals here.'
                    : 'Try selecting another status tab or view all orders.'
              }
              action={
                searchQuery ? (
                  <Button variant="outlined" onClick={() => setSearchQuery('')}>Clear Search</Button>
                ) : filter === 'all' ? (
                  <Button as={Link} to="/home" variant="tonal">Explore Catalog</Button>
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
              const status = customerOrderStatus(o);
              const totalUnits = items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
              const payLabel = o.paymentMethod === 'cod' ? 'COD' : o.paymentMethod === 'emi' ? 'EMI' : 'Online';

              return (
                <article
                  key={id}
                  className="bg-white rounded-2xl border border-gray-200/90 hover:border-gray-300 transition-colors overflow-hidden min-w-0"
                >
                  {/* Structured Order Metadata Bar */}
                  <div className="px-4 sm:px-5 py-3 bg-[#FAF9F6] border-b border-gray-200/80 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider font-semibold text-gray-500">Order Placed</span>
                        <span className="font-medium text-gray-900">{formatDate(o.createdAt || o.date)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider font-semibold text-gray-500">Total</span>
                        <span className="font-semibold text-gray-900 tabular-nums">
                          {formatPrice(o.total || 0)}
                          <span className="text-gray-500 font-normal ml-1">· {payLabel}</span>
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider font-semibold text-gray-500">Items</span>
                        <span className="font-medium text-gray-900 tabular-nums">
                          {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-gray-500 hidden sm:inline">Order #</span>
                      <span className="font-mono text-xs font-semibold text-gray-800 break-all">{id}</span>
                      <button
                        type="button"
                        onClick={() => copyId(id)}
                        className="text-gray-400 hover:text-gray-800 p-1 rounded-md hover:bg-gray-200/60 flex-shrink-0 transition-colors"
                        aria-label="Copy Order ID"
                        title="Copy Order ID"
                      >
                        {copiedId === id ? <FiCheck className="w-3.5 h-3.5 text-emerald-600" /> : <FiCopy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Card Body: Status + Items (left) + Actions (right) */}
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-gray-100">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <OrderStamp status={status} />
                        <span className="text-xs sm:text-[13px] text-gray-600">
                          {STATUS_SUBTITLE[status] || 'Order update available'}
                        </span>
                      </div>
                      {status === 'shipped' && o.deliveryCode && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-200 text-[11px] font-semibold">
                          <FiShield className="w-3 h-3" aria-hidden />
                          OTP Ready
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="divide-y divide-gray-100">
                          {items.slice(0, 3).map((item, idx) => {
                            const qty = item.quantity || 1;
                            const variantText = formatVariantLabel(item.variant || {});
                            return (
                              <div key={item.id || idx} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-3.5 min-w-0">
                                <Link
                                  to={`/product/${item.productId || item.id}`}
                                  tabIndex={-1}
                                  aria-hidden="true"
                                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl bg-gray-100 overflow-hidden flex-shrink-0 border border-gray-200/70"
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
                                    className="text-sm sm:text-[15px] font-semibold text-gray-900 hover:text-primary-600 transition-colors line-clamp-2 break-words"
                                  >
                                    {item.name}
                                  </Link>
                                  <p className="text-xs text-gray-500 mt-1 break-words tabular-nums">
                                    {variantText ? `${variantText} · ` : ''}
                                    Qty: {qty} · {formatPrice(item.price || 0)}
                                    {qty > 1 ? ' each' : ''}
                                  </p>
                                  <p className="text-xs sm:text-sm font-semibold text-gray-900 tabular-nums mt-1 md:hidden">
                                    {formatPrice((item.price || 0) * qty)}
                                  </p>
                                </div>

                                <div className="hidden md:block text-right tabular-nums text-sm font-semibold text-gray-900 flex-shrink-0">
                                  {formatPrice((item.price || 0) * qty)}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {items.length > 3 && (
                          <Link
                            to={`/orders/${id}`}
                            className="inline-block text-xs font-semibold text-primary-700 hover:underline"
                          >
                            + {items.length - 3} more {items.length - 3 === 1 ? 'item' : 'items'} in this order
                          </Link>
                        )}
                      </div>

                      <div className="flex flex-row md:flex-col gap-2 md:w-44 flex-shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-gray-100">
                        <Link
                          to={`/orders/${id}`}
                          className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          <span>View order details</span>
                          <FiChevronRight className="w-3.5 h-3.5" aria-hidden />
                        </Link>
                        {status !== 'cancelled' && (
                          <Link
                            to={`/track-order/${id}`}
                            className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-white hover:bg-gray-50 text-gray-800 text-xs font-semibold border border-gray-300 transition-colors whitespace-nowrap"
                          >
                            <FiTruck className="w-3.5 h-3.5 text-gray-600" aria-hidden />
                            <span>Track package</span>
                          </Link>
                        )}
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

const ItemRow = ({ item }) => (
  <li className="flex gap-3 py-4 min-w-0">
    <Link to={`/product/${item.productId || item.id}`} tabIndex={-1} aria-hidden="true" className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-gray-100 flex-shrink-0 border border-gray-200/80">
      {item.image ? <img src={item.image} alt="" className="w-full h-full object-cover" /> : <FiShoppingBag className="m-4 text-gray-500" aria-hidden />}
    </Link>
    <div className="flex-1 min-w-0">
      <Link to={`/product/${item.productId || item.id}`} className="text-sm font-semibold text-gray-900 hover:text-primary-700 line-clamp-2 leading-tight break-words">
        {item.name}
      </Link>
      {formatVariantLabel(item.variant || {}) && <p className="text-xs text-gray-500 mt-1 break-words">{formatVariantLabel(item.variant || {})}</p>}
      <p className="text-xs text-gray-500 mt-1 tabular-nums">
        {item.quantity} × {formatPrice(item.price || 0)}
      </p>
    </div>
    <p className="text-sm font-bold text-gray-900 tabular-nums flex-shrink-0">{formatPrice((item.price || 0) * (item.quantity || 1))}</p>
  </li>
);

const Totals = ({ order }) => (
  <dl className="space-y-2 text-xs sm:text-sm tabular-nums">
    {order.subtotal != null && <div className="flex justify-between gap-2"><dt className="text-gray-500">Items Subtotal</dt><dd className="font-medium text-gray-900">{formatPrice(order.subtotal)}</dd></div>}
    {order.shipping != null && <div className="flex justify-between gap-2"><dt className="text-gray-500">Delivery Fee</dt><dd className="font-medium text-gray-900">{order.shipping ? formatPrice(order.shipping) : 'Free'}</dd></div>}
    {order.codCharge > 0 && <div className="flex justify-between gap-2"><dt className="text-gray-500">Cash on delivery fee</dt><dd className="font-medium text-gray-900">{formatPrice(order.codCharge)}</dd></div>}
    {order.discount > 0 && <div className="flex justify-between gap-2"><dt className="text-gray-500">Discount</dt><dd className="font-semibold text-emerald-600">−{formatPrice(order.discount)}</dd></div>}
    {order.tax != null && <div className="flex justify-between gap-2"><dt className="text-gray-500">Estimated GST</dt><dd className="font-medium text-gray-900">{formatPrice(order.tax)}</dd></div>}
    <div className="flex justify-between gap-2 pt-3 border-t border-gray-200 text-base">
      <dt className="font-bold text-gray-900">Total Amount</dt>
      <dd className="font-bold text-gray-900">{formatPrice(order.total || 0)}</dd>
    </div>
    <div className="flex justify-between gap-2 text-xs text-gray-500 pt-1">
      <dt>Payment Method</dt>
      <dd className="font-medium text-gray-800">
        {order.paymentMethod === 'cod' ? 'Cash on Delivery' : order.paymentMethod === 'emi' ? `EMI${order.emiDetails?.provider ? ` · ${order.emiDetails.provider}` : ''}` : 'Online payment'}
      </dd>
    </div>
  </dl>
);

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

const CANCEL_REASONS = [
  'Ordered by mistake',
  'Found a better price',
  'Delivery is taking too long',
  'Want to change items or address',
  'Other',
];

export const OrderDetailPage = () => {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { cancelOrder, requestReturn, fetchOrderById, fetchUserReturns } = useOrderStore();
  const addItem = useCartStore((s) => s.addItem);
  const { order, resolving } = useResolvedOrder(orderId);
  const cancelWindow = useStoreSettings((st) => st.settings.orders.cancellationTimeLimit);

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [cancelling, setCancelling] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnVendor, setReturnVendor] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [paying, setPaying] = useState(false);
  const [orderReturns, setOrderReturns] = useState([]);

  useEffect(() => {
    let active = true;
    const st = String(order?.status || '').toLowerCase();
    if (!user?.id || !order?.id || !['delivered', 'returned'].includes(st)) {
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
  }, [user?.id, order?.id, order?.status, fetchUserReturns]);

  if (resolving) {
    return (
      <CustomerPortalLayout activeKey="orders" pageTitle="Order Details">
        <div className="bg-white rounded-2xl sm:rounded-3xl p-8 border border-gray-200/90 flex justify-center py-16">
          <Spinner label="Loading order details..." />
        </div>
      </CustomerPortalLayout>
    );
  }

  if (!order) {
    return (
      <CustomerPortalLayout activeKey="orders" pageTitle="Order Details">
        <div className="bg-white rounded-2xl sm:rounded-3xl p-6 border border-gray-200/90">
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
  const vendors = Array.isArray(order.vendors) ? order.vendors : [];
  const groups = Array.isArray(order.vendorItems) && order.vendorItems.length > 0 ? order.vendorItems : null;
  const activeReturnVendorIds = new Set(
    orderReturns
      .filter((r) => r.status !== 'rejected')
      .map((r) => String(r.vendorId?._id || r.vendorId || '')),
  );
  const hasReturnableSeller = vendors.length > 0
    ? vendors.some((v) => !activeReturnVendorIds.has(String(v.id)))
    : activeReturnVendorIds.size === 0;
  const canCancel = ['pending', 'processing'].includes(rawStatus) && (cancelWindow === 0 || Date.now() - new Date(order.date).getTime() < cancelWindow * 60 * 1000);
  const canReturn = rawStatus === 'delivered' && hasReturnableSeller;
  const deliveryCode = rawStatus === 'shipped' ? order.deliveryCode : null;
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];

  const reorder = () => {
    let added = 0;
    items.forEach((it) => {
      if (addItem({ id: it.id, name: it.name, price: it.price, image: it.image, quantity: it.quantity, variant: it.variant || undefined })) added += 1;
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
    if (vendors.length > 1 && !returnVendor) return toast.error('Choose which seller’s items to return');
    setSubmitting(true);
    try {
      const vendorId = returnVendor || (vendors.length === 1 ? vendors[0].id : '');
      await requestReturn(order.id, { reason: reason.trim(), ...(vendorId ? { vendorId } : {}) });
      const updatedReturns = await fetchUserReturns({ orderId: order.id, limit: 20 }).catch(() => null);
      if (Array.isArray(updatedReturns)) setOrderReturns(updatedReturns);
      toast.success('Return requested');
      setReturnOpen(false);
      setReason('');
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
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  })();

  return (
    <CustomerPortalLayout activeKey="orders" pageTitle={`Order #${order.id}`}>
      <div className="space-y-4 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <Link to="/orders" className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-gray-600 hover:text-gray-900">
            <FiArrowLeft className="w-4 h-4" />
            <span>Back to All Orders</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <PortalHeading className="font-mono text-xs sm:text-sm font-bold text-gray-900 break-all">Order #{order.id}</PortalHeading>
            <OrderStamp status={status} />
          </div>
        </div>

        {awaitingPayment && (
          <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-amber-200 bg-amber-50/80 flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0">
              <FiClock className="w-5 h-5" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm sm:text-base font-bold text-gray-900">Awaiting Order Payment</p>
              <p className="text-xs sm:text-sm text-gray-600 mt-1 break-words">
                {order.paymentStatus === 'failed' ? 'The last payment attempt failed. ' : ''}
                Sellers will begin preparing your shipment immediately once payment is completed.
              </p>
              <Button className="mt-3.5" size="sm" icon={FiCreditCard} loading={paying} onClick={payNow}>
                Complete Payment {formatPrice(order.downPaymentAmount || order.total || 0)}
              </Button>
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-gray-100">
            <div>
              <p className="text-xs text-gray-500">Placed on {formatDate(order.date, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 mt-0.5">
                {status === 'delivered' ? 'Package Delivered' : status === 'shipped' ? 'On The Way To You' : status === 'cancelled' ? 'Order Cancelled' : status === 'processing' ? 'Being Packed by Seller' : 'Order Placed'}
              </h2>
            </div>
            {expectedBy && !['delivered', 'cancelled', 'returned'].includes(rawStatus) && (
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                Estimated Delivery: {expectedBy}
              </span>
            )}
          </div>

          <div className="py-1">
            <OrderTimeline status={status} history={history} placedAt={order.date} />
          </div>

          {rawStatus === 'cancelled' && order.cancellationReason && (
            <p className="text-xs text-gray-600 bg-gray-50 p-3 rounded-xl border border-gray-200/70 break-words">
              Cancellation Reason: <strong>{order.cancellationReason}</strong>
            </p>
          )}

          <div className="pt-1 flex flex-wrap gap-2">
            {!awaitingPayment && rawStatus !== 'cancelled' && (
              <Button as={Link} to={`/track-order/${order.id}`} variant="tonal" size="sm" icon={FiTruck}>
                Live Courier Tracking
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
                  setReturnVendor(vendors.length === 1 ? vendors[0].id : '');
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
          </div>
        </div>

        {deliveryCode && (
          <div className="rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-primary-200 bg-primary-50/80 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-primary-600 text-white flex items-center justify-center flex-shrink-0">
                <FiShield className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900">Secure Delivery OTP</p>
                <p className="text-xs text-gray-600 mt-0.5 break-words">Share with rider only after inspecting your parcel.</p>
              </div>
            </div>
            <span className="font-mono text-xl sm:text-2xl font-bold tracking-[0.2em] text-primary-700 bg-white px-4 py-2 rounded-xl border border-primary-200">
              {deliveryCode}
            </span>
          </div>
        )}

        {(order.vendorItems || []).some(
          (g) => g.shipment?.awb || g.deliveryMethod === 'manual' || g.deliveryBoyId || g.manualDelivery?.deliveryBoyName || g.manualDelivery?.partnerName,
        ) && rawStatus !== 'cancelled' && (
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
              <FiTruck className="text-primary-600" />
              <span>Delivery &amp; Transit Details</span>
            </h3>
            <CourierTracking order={order} />
          </div>
        )}

        {orderReturns.length > 0 && (
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-4">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
              <FiRefreshCw className="text-primary-600" />
              <span>Return Requests ({orderReturns.length})</span>
            </h3>
            <div className="space-y-3">
              {orderReturns.map((ret) => {
                const rider = ret.deliveryBoyId && typeof ret.deliveryBoyId === 'object' ? ret.deliveryBoyId : null;
                const sellerLabel = ret.vendorId?.storeName || vendors.find((v) => String(v.id) === String(ret.vendorId?._id || ret.vendorId))?.name;
                return (
                  <div key={ret.id || ret._id} className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-gray-900 break-words">
                          {sellerLabel ? `Return to ${sellerLabel}` : `Return #${String(ret.id || ret._id).slice(-6).toUpperCase()}`}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5 break-words">{ret.reason}</p>
                      </div>
                      <OrderStamp status={`return_${ret.status}`} />
                    </div>
                    {ret.status === 'rejected' && ret.rejectionReason && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 break-words">
                        Rejected: {ret.rejectionReason}
                      </p>
                    )}
                    {ret.pickupMethod === 'shiprocket' && ret.shipment?.awb ? (
                      <div className="rounded-xl p-3 border border-gray-200 bg-white space-y-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-gray-900 break-words">
                            {ret.shipment.courierName || 'Reverse Courier'} · <span className="font-mono break-all">{ret.shipment.awb}</span>
                          </span>
                          {ret.shipment.trackingUrl && (
                            <a href={ret.shipment.trackingUrl} target="_blank" rel="noreferrer" className="text-primary-700 font-semibold hover:underline">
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
                            <span>Pickup partner: <strong>{rider.name}</strong></span>
                            {rider.phone && <a href={`tel:${rider.phone}`} className="text-primary-700 font-semibold hover:underline">{rider.phone}</a>}
                          </div>
                        )}
                        {ret.status === 'pickup_assigned' && ret.pickupCode && (
                          <div className="rounded-xl p-3.5 border border-primary-200 bg-primary-50/80 flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-gray-900">Return Pickup OTP</p>
                              <p className="text-[11px] text-gray-600">Share this 6-digit code when handing back the item.</p>
                            </div>
                            <span className="font-mono text-lg sm:text-xl font-bold tracking-[0.2em] text-primary-700 bg-white px-3.5 py-1.5 rounded-xl border border-primary-200">
                              {ret.pickupCode}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 pt-2 border-t border-gray-200/70">
                      <span>Refund Amount: <strong className="text-gray-900">{formatPrice(ret.refundAmount || 0)}</strong></span>
                      <span>Refund Status: <strong className="capitalize text-gray-900">{ret.refundStatus || 'pending'}</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-4">
          <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
            <FiShoppingBag className="text-primary-600" />
            <span>Items in this Order ({items.length})</span>
          </h3>

          {groups ? (
            groups.map((g) => (
              <section key={g.vendorId} className="pt-2 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100">
                  <p className="text-xs font-bold text-gray-600 break-words">Sold by {g.vendorName || 'Seller'}</p>
                  {!awaitingPayment && <OrderStamp status={g.status} />}
                </div>
                {g.status === 'cancelled' && g.cancelReason && (
                  <p className="text-xs text-rose-600 mt-1 break-words">Cancelled: {g.cancelReason}</p>
                )}
                <ul className="divide-y divide-gray-100">
                  {g.items.map((it, i) => <ItemRow key={it.id || i} item={it} />)}
                </ul>
              </section>
            ))
          ) : (
            <ul className="divide-y divide-gray-100">
              {items.map((it, i) => <ItemRow key={it.id || i} item={it} />)}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
              <FiMapPin className="text-amber-500 flex-shrink-0" />
              <span>Delivered to</span>
            </h3>
            <AddressSummary address={order.shippingAddress || {}} />
          </div>

          <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
              <FiCreditCard className="text-primary-600 flex-shrink-0" />
              <span>Payment Breakdown</span>
            </h3>
            <Totals order={order} />
          </div>
        </div>

        {!awaitingPayment && <OrderChat orderId={order.id} />}
      </div>

      <Sheet
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Cancel this order?"
        footer={
          <div className="flex gap-3">
            <Button variant="outlined" size="lg" className="flex-1" onClick={() => setConfirmCancel(false)}>Keep Order</Button>
            <Button variant="dark" size="lg" loading={cancelling} className="flex-1 !bg-discount-600 hover:!bg-discount-700 text-white" onClick={doCancel}>Confirm Cancel</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-gray-600">Tell us why you need to cancel this order:</p>
          <Select label="Reason for cancellation" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>
            {CANCEL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </Select>
        </div>
      </Sheet>

      <Sheet
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        title="Request Return"
        footer={<Button size="lg" block loading={submitting} onClick={submitReturn}>Submit Return Request</Button>}
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-gray-600">Explain the issue with the delivered item (e.g. damaged, wrong size, or defective):</p>
          {vendors.length > 1 && (
            <Select label="Seller" value={returnVendor} onChange={(e) => setReturnVendor(e.target.value)}>
              <option value="">Select seller</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </Select>
          )}
          <Textarea label="Details & Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Please specify what happened with the item..." />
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
  const isLive = ['pending', 'processing', 'shipped'].includes(status);

  useEffect(() => {
    if (!isLive) return undefined;
    const t = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const found = await fetchOrderById(orderId, { silent: true });
      if (!found) await fetchPublicTrackingOrder(orderId, { silent: true });
    }, 15000);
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
            to={user?.id ? '/orders' : '/home'}
            action={user?.id ? 'Your Orders' : 'Go to Homepage'}
          />
        </Container>
      </>
    );
  }

  const addr = order.shippingAddress || {};
  const hasAddr = addr.name || addr.address || addr.city;
  const rawTrackStatus = String(order.status || '').toLowerCase();
  const trackOtp = rawTrackStatus === 'shipped' ? order.deliveryCode : null;
  const hasDeliveryInfo = (order.vendorItems || []).some(
    (g) => g.shipment?.awb || g.deliveryMethod === 'manual' || g.deliveryBoyId || g.manualDelivery?.deliveryBoyName || g.manualDelivery?.partnerName,
  );

  return (
    <>
      <PageHeader title="Track Shipment" subtitle={`Order #${order.id || orderId}`} actions={<OrderStamp status={status} />} showShopActions={false} />
      <Container className="pt-4 lg:pt-0 pb-14 max-w-5xl">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start">
          <div className="lg:col-span-2 space-y-4 min-w-0">
            <Card className="p-4 sm:p-7">
              <p className="text-xs text-gray-500">{formatDate(order.date, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              <p className="mt-1 text-lg sm:text-xl font-bold text-gray-900">
                {status === 'delivered' ? 'Package Delivered' : status === 'shipped' ? 'On The Way' : status === 'cancelled' ? 'Cancelled' : status === 'processing' ? 'Packing by Seller' : 'Order Placed'}
              </p>
              <div className="mt-6">
                <OrderTimeline status={status} history={order.statusHistory} placedAt={order.date} />
              </div>
              {order.trackingNumber && (
                <p className="mt-6 text-xs text-gray-500 break-all">
                  Tracking AWB: <span className="font-mono text-gray-900 font-bold">{order.trackingNumber}</span>
                </p>
              )}
            </Card>

            {hasDeliveryInfo && status !== 'cancelled' && (
              <Card className="p-4 sm:p-6">
                <h2 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
                  <FiTruck className="text-primary-600" />
                  <span>Delivery &amp; Courier Details</span>
                </h2>
                <CourierTracking order={order} />
              </Card>
            )}
          </div>

          <div className="space-y-4 min-w-0">
            {trackOtp && (
              <div className="rounded-2xl p-4 sm:p-5 border border-primary-200 bg-primary-50/80 space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-primary-600 text-white flex items-center justify-center flex-shrink-0">
                    <FiShield className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-gray-900">Delivery OTP</p>
                    <p className="text-xs text-gray-600">Share when parcel arrives</p>
                  </div>
                </div>
                <p className="font-mono text-2xl font-bold tracking-[0.2em] text-primary-700 bg-white px-4 py-2.5 rounded-xl border border-primary-200 text-center">
                  {trackOtp}
                </p>
              </div>
            )}

            {hasAddr && (
              <Card className="p-4 sm:p-6">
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
      <PageHeader title="Order Confirmed" backTo="/home" showShopActions={false} />
      <Container narrow className="pt-8 lg:pt-12 pb-16">
        <div className="text-center">
          <span className="mx-auto w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <FiCheck className="text-3xl" aria-hidden />
          </span>
          <h1 className="mt-5 text-2xl sm:text-3xl font-bold text-gray-900">Order Confirmed!</h1>
          <p className="mt-2 text-xs sm:text-sm text-gray-500 break-words">
            Order <span className="font-mono font-bold text-gray-900 break-all">#{order?.id || orderId}</span>
            {order?.shippingAddress?.email || order?.userId?.email ? ' · A confirmation email has been dispatched.' : ''}
          </p>
        </div>

        {order && (
          <Card className="mt-8 p-4 sm:p-6 rounded-2xl sm:rounded-3xl">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
              <h2 className="text-sm font-bold text-gray-900">{(order.items || []).length} {(order.items || []).length === 1 ? 'item' : 'items'} in order</h2>
              <OrderStamp status={customerOrderStatus(order)} />
            </div>
            <ul className="divide-y divide-gray-100">
              {(order.items || []).map((it, i) => <ItemRow key={it.id || i} item={it} />)}
            </ul>
            <div className="pt-4 border-t border-gray-100 grid sm:grid-cols-2 gap-6">
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Delivering to</h3>
                <AddressSummary address={order.shippingAddress || {}} />
              </div>
              <Totals order={order} />
            </div>
          </Card>
        )}

        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <Button as={Link} to={`/orders/${order?.id || orderId}`} size="lg">
            Track Package in Account
          </Button>
          <Button as={Link} to="/home" size="lg" variant="outlined">
            Continue Shopping
          </Button>
        </div>
      </Container>
    </>
  );
};
