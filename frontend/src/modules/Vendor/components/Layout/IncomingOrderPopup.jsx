import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiBell,
  FiCheck,
  FiClock,
  FiMapPin,
  FiPackage,
  FiVolume2,
  FiVolumeX,
  FiX,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { formatPrice } from '../../../../shared/utils/helpers';
import { withMediaWidth } from '../../../../shared/utils/mediaUrl';
import {
  getVendorOrderById,
  updateVendorOrderStatus,
} from '../../services/vendorService';

const REJECT_REASONS = [
  'Out of stock',
  'Store busy / closed',
  'Cannot deliver to address',
  'Incorrect price or listing',
];

const IncomingOrderPopup = ({
  queue = [],
  soundBlocked = false,
  soundEnabled = true,
  onRingBell,
  onToggleSound,
  onAccepted,
  onRejected,
  onLater,
}) => {
  const current = queue[0] || null;
  const activeOrderId = current?.orderId || current?.orderKey || '';

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(''); // '' | 'accept' | 'reject'
  const [rejectMode, setRejectMode] = useState(false);
  const [selectedReason, setSelectedReason] = useState(REJECT_REASONS[0]);
  const [customReason, setCustomReason] = useState('');

  useEffect(() => {
    setRejectMode(false);
    setSelectedReason(REJECT_REASONS[0]);
    setCustomReason('');
    setBusyAction('');
    setOrder(null);

    if (!activeOrderId) return undefined;

    let cancelled = false;
    setLoading(true);
    getVendorOrderById(activeOrderId)
      .then((res) => {
        if (cancelled) return;
        const doc = res?.data ?? res;
        if (doc && typeof doc === 'object') {
          setOrder(doc);
        }
      })
      .catch(() => {
        // Fallback: keep showing the order ID and summary from the incoming event.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeOrderId]);

  useEffect(() => {
    if (!current) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busyAction) {
        onLater?.(current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, busyAction, onLater]);

  if (typeof document === 'undefined') return null;

  const vendorGroup = Array.isArray(order?.vendorItems) ? order.vendorItems[0] : null;
  const items = Array.isArray(vendorGroup?.items) && vendorGroup.items.length
    ? vendorGroup.items
    : Array.isArray(order?.items)
      ? order.items
      : [];
  const itemCount = items.reduce((sum, it) => sum + (Number(it?.quantity) || 1), 0);
  const subtotal = Number(
    vendorGroup?.subtotal ??
      items.reduce((sum, it) => sum + (Number(it?.price) || 0) * (Number(it?.quantity) || 1), 0)
  );
  const paymentMethod = String(order?.paymentMethod || '').toLowerCase();
  const paymentStatus = String(order?.paymentStatus || '').toLowerCase();
  const isPaidOnline = ['paid', 'captured', 'completed', 'succeeded'].includes(paymentStatus);
  const paymentBadge = paymentMethod === 'cod'
    ? 'Cash on Delivery'
    : paymentMethod
      ? (isPaidOnline ? 'Paid Online' : 'Payment Pending')
      : '';
  const customerName = order?.shippingAddress?.name || order?.guestInfo?.name || '';
  const city = [order?.shippingAddress?.city, order?.shippingAddress?.state]
    .filter(Boolean)
    .join(', ');
  const vendorStatus = String(vendorGroup?.status || '').toLowerCase();
  const alreadyHandled = vendorStatus && vendorStatus !== 'pending';
  const displayOrderId = order?.orderId || activeOrderId;

  const handleAccept = async () => {
    if (!current || busyAction) return;
    setBusyAction('accept');
    try {
      await updateVendorOrderStatus(displayOrderId, 'processing');
      toast.success(`Order #${displayOrderId} accepted`);
      onAccepted?.(current, displayOrderId);
    } catch {
      // api.js already displays the error toast
      setBusyAction('');
    }
  };

  const handleConfirmReject = async () => {
    if (!current || busyAction) return;
    const reason = (customReason.trim() || selectedReason || '').trim();
    if (!reason) {
      toast.error('Please select or enter a reason to reject.');
      return;
    }
    setBusyAction('reject');
    try {
      await updateVendorOrderStatus(displayOrderId, 'cancelled', reason);
      toast.success(`Order #${displayOrderId} rejected`);
      onRejected?.(current, displayOrderId);
    } catch {
      // api.js already displays the error toast
      setBusyAction('');
    }
  };

  return createPortal(
    <AnimatePresence>
      {current && (
        <div
          className="fixed inset-0 z-[10050] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="incoming-order-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-gray-950/60 backdrop-blur-[2px]"
            onClick={() => {
              if (!busyAction) onLater?.(current);
            }}
          />

          <motion.div
            key={activeOrderId}
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
          >
            {/* Header with animated bell */}
            <div className="flex items-start justify-between gap-3 border-b border-emerald-100 bg-gradient-to-r from-emerald-600 to-emerald-500 px-5 py-4 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <motion.div
                  animate={
                    soundEnabled
                      ? { rotate: [0, -18, 18, -14, 14, -8, 8, 0] }
                      : { rotate: 0 }
                  }
                  transition={{
                    duration: 0.9,
                    repeat: soundEnabled ? Infinity : 0,
                    repeatDelay: 0.6,
                  }}
                  className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-white/20 ring-4 ring-white/15"
                >
                  <FiBell className="h-5 w-5 text-white" aria-hidden="true" />
                </motion.div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 id="incoming-order-title" className="text-base font-bold leading-tight">
                      New Order Arrived!
                    </h2>
                    {queue.length > 1 && (
                      <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                        1 of {queue.length}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-emerald-50 truncate font-mono">
                    #{displayOrderId}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleSound}
                aria-label={soundEnabled ? 'Mute bell sound' : 'Unmute bell sound'}
                title={soundEnabled ? 'Mute bell sound' : 'Unmute bell sound'}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
              >
                {soundEnabled ? <FiVolume2 className="h-4 w-4" /> : <FiVolumeX className="h-4 w-4" />}
              </button>
            </div>

            {/* Body */}
            <div className="px-5 py-4 space-y-4">
              {soundBlocked && soundEnabled && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <span>Browser muted auto-ring. Tap to play bell.</span>
                  <button
                    type="button"
                    onClick={onRingBell}
                    className="flex-shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                  >
                    Ring bell
                  </button>
                </div>
              )}

              {loading && !order ? (
                <div className="space-y-2.5 py-2">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-gray-100" />
                  <div className="h-14 w-full animate-pulse rounded-xl bg-gray-100" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-gray-100" />
                </div>
              ) : (
                <>
                  {(customerName || city || paymentBadge) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
                      <div className="min-w-0 space-y-0.5">
                        {customerName && (
                          <p className="font-semibold text-gray-900 truncate">{customerName}</p>
                        )}
                        {city && (
                          <p className="flex items-center gap-1 text-gray-500 truncate">
                            <FiMapPin className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
                            <span className="truncate">{city}</span>
                          </p>
                        )}
                      </div>
                      {paymentBadge && (
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            paymentMethod === 'cod'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {paymentBadge}
                        </span>
                      )}
                    </div>
                  )}

                  {items.length > 0 ? (
                    <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-gray-100 bg-gray-50/70 p-2.5">
                      {items.map((item, idx) => (
                        <div
                          key={`${item.productId || item.name}-${idx}`}
                          className="flex items-center gap-2.5 rounded-lg bg-white p-2 border border-gray-100"
                        >
                          <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-gray-100 flex items-center justify-center">
                            {item.image ? (
                              <img
                                src={withMediaWidth(item.image, 320)}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <FiPackage className="h-4 w-4 text-gray-400" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-gray-900 truncate">
                              {item.name || 'Product'}
                            </p>
                            <p className="text-[11px] text-gray-500 tabular-nums">
                              Qty {Number(item.quantity) || 1} × {formatPrice(item.price || 0)}
                            </p>
                          </div>
                          <p className="text-xs font-semibold text-gray-900 tabular-nums flex-shrink-0">
                            {formatPrice((Number(item.price) || 0) * (Number(item.quantity) || 1))}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    current?.summary && (
                      <div className="rounded-xl border border-gray-100 bg-gray-50 px-3.5 py-3 text-sm text-gray-700">
                        {current.summary}
                      </div>
                    )
                  )}

                  {subtotal > 0 && (
                    <div className="flex items-center justify-between rounded-xl bg-gray-50 px-3.5 py-2.5 border border-gray-100">
                      <span className="text-xs font-medium text-gray-600">
                        Total ({itemCount || items.length} {(itemCount || items.length) === 1 ? 'item' : 'items'})
                      </span>
                      <span className="text-base font-bold text-gray-900 tabular-nums">
                        {formatPrice(subtotal)}
                      </span>
                    </div>
                  )}

                  {alreadyHandled && (
                    <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                      This order is already marked <span className="font-semibold capitalize">{vendorStatus}</span>.
                    </p>
                  )}
                </>
              )}

              {/* Inline Reject Reason Selector */}
              {rejectMode && !alreadyHandled && (
                <div className="space-y-2.5 rounded-xl border border-red-100 bg-red-50/50 p-3">
                  <p className="text-xs font-semibold text-red-900">
                    Choose a reason to reject this order:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {REJECT_REASONS.map((reason) => {
                      const active = !customReason.trim() && selectedReason === reason;
                      return (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => {
                            setSelectedReason(reason);
                            setCustomReason('');
                          }}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-red-600 bg-red-600 text-white'
                              : 'border-red-200 bg-white text-red-800 hover:bg-red-50'
                          }`}
                        >
                          {reason}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder="Or write another reason..."
                    maxLength={200}
                    className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-gray-900 placeholder:text-gray-400 focus:border-red-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Action Buttons: Accept / Reject / Later */}
            <div className="border-t border-gray-100 bg-gray-50/80 px-5 py-3.5">
              {alreadyHandled ? (
                <button
                  type="button"
                  onClick={() => onLater?.(current)}
                  className="w-full rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 transition-colors"
                >
                  Close
                </button>
              ) : rejectMode ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => setRejectMode(false)}
                    className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50 transition-colors"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={handleConfirmReject}
                    className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 transition-colors"
                  >
                    {busyAction === 'reject' ? 'Rejecting…' : 'Confirm Reject'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={handleAccept}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                  >
                    <FiCheck className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                    <span>{busyAction === 'accept' ? 'Accepting…' : 'Accept'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => setRejectMode(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60 transition-colors"
                  >
                    <FiX className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => onLater?.(current)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-60 transition-colors"
                  >
                    <FiClock className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                    <span>Later</span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default IncomingOrderPopup;
