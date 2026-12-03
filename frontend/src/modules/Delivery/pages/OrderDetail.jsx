import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FiArrowLeft,
  FiMapPin,
  FiPhone,
  FiPackage,
  FiCheckCircle,
  FiXCircle,
  FiTrendingUp,
  FiKey,
  FiNavigation,
  FiCopy,
  FiCheck,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import { matchesRealtimeOrder, useRealtimeStream } from '../../../shared/utils/realtime';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import OtpModal from '../components/OtpModal';
import DeclineOrderSheet from '../components/DeclineOrderSheet';
import {
  buildMapsSearchUrl,
  copyDeliveryText,
  getOrderStatusMeta,
} from '../utils/deliveryUi';

const DeliveryOrderDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    fetchOrderById,
    respondToOrder,
    isLoadingOrder,
    isUpdatingOrderStatus,
  } = useDeliveryAuthStore();

  const [order, setOrder] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpMode, setOtpMode] = useState('delivery'); // 'seller_pickup' | 'delivery'
  const [rejectOpen, setRejectOpen] = useState(false);

  const loadOrder = useCallback(async () => {
    try {
      setLoadFailed(false);
      const response = await fetchOrderById(id);
      setOrder(response);
    } catch {
      setLoadFailed(true);
      setOrder(null);
    }
  }, [fetchOrderById, id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  useRealtimeStream(
    'delivery',
    (evt) => {
      if (evt.eventName === 'order:update' && matchesRealtimeOrder(evt, order || id)) {
        fetchOrderById(id)
          .then((fresh) => {
            if (fresh) setOrder(fresh);
          })
          .catch(() => {});
      }
    },
    { enabled: Boolean(id), events: ['order:update'] }
  );

  const handleAcceptAssignment = async () => {
    if (!order || order.status !== 'pending-acceptance') return;
    try {
      const updated = await respondToOrder(order.id, 'accept');
      setOrder(updated);
      toast.success('Order accepted! Collect from seller with pickup OTP.');
    } catch {
      // Error toast handled by API interceptor.
    }
  };

  const handleConfirmReject = async (reason) => {
    if (!order) return;
    try {
      await respondToOrder(order.id, 'reject', reason);
      toast.success('Order declined.');
      setRejectOpen(false);
      navigate('/delivery/orders');
    } catch {
      // Error toast handled by API interceptor.
    }
  };

  if (isLoadingOrder) {
    return (
      <PageTransition>
        <div className="px-4 py-6 max-w-4xl mx-auto space-y-4 animate-pulse">
          <div className="h-16 bg-white border border-gray-200 rounded-2xl" />
          <div className="h-24 bg-white border border-gray-200 rounded-2xl" />
          <div className="h-56 bg-white border border-gray-200 rounded-2xl" />
        </div>
      </PageTransition>
    );
  }

  if (!order) {
    return (
      <PageTransition>
        <div className="px-4 py-12 max-w-md mx-auto text-center space-y-3 bg-white mt-6 rounded-2xl border border-gray-200">
          <p className="text-gray-700 font-semibold">
            {loadFailed ? 'Unable to load order details' : 'Order not found'}
          </p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/delivery/orders')}
              className="h-10 px-4 rounded-xl bg-gray-100 text-gray-800 text-sm font-semibold"
            >
              Back to Orders
            </button>
            {loadFailed && (
              <button
                type="button"
                onClick={loadOrder}
                className="h-10 px-4 rounded-xl bg-primary-600 text-white text-sm font-semibold"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      </PageTransition>
    );
  }

  const isCod = String(order.paymentMethod || '').toLowerCase() === 'cod';
  const statusMeta = getOrderStatusMeta(order.status);
  const dropMapUrl = buildMapsSearchUrl(order.address);
  const hasMobileStickyAction = ['pending-acceptance', 'processing', 'in-transit'].includes(order.status);

  const steps = [
    { label: 'Assigned', done: true },
    {
      label: 'Accepted',
      done: order.assignmentStatus === 'accepted' || ['processing', 'in-transit', 'completed'].includes(order.status),
    },
    { label: 'Picked Up', done: ['in-transit', 'completed'].includes(order.status) },
    { label: 'Delivered', done: order.status === 'completed' },
  ];

  const renderPrimaryActions = (isMobileDock = false) => (
    <>
      {order.status === 'pending-acceptance' && (
        <div className={isMobileDock ? 'flex items-center gap-2.5 flex-1' : 'grid grid-cols-2 lg:grid-cols-1 gap-2.5'}>
          <button
            type="button"
            onClick={handleAcceptAssignment}
            disabled={isUpdatingOrderStatus}
            className="flex-1 h-12 gradient-primary text-white px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <FiCheckCircle />
            <span>{isUpdatingOrderStatus ? 'Wait...' : 'Accept Order'}</span>
          </button>
          <button
            type="button"
            onClick={() => setRejectOpen(true)}
            disabled={isUpdatingOrderStatus}
            className="h-12 px-4 bg-red-50 text-red-700 border border-red-200 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 hover:bg-red-100 disabled:opacity-60"
          >
            <FiXCircle />
            <span>Decline</span>
          </button>
        </div>
      )}

      {order.status === 'processing' && (
        <button
          type="button"
          onClick={() => {
            setOtpMode('seller_pickup');
            setIsOtpModalOpen(true);
          }}
          disabled={isUpdatingOrderStatus}
          className="flex-1 w-full h-12 bg-orange-600 hover:bg-orange-700 text-white px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <FiKey />
          <span>{isUpdatingOrderStatus ? 'Wait...' : 'Verify Seller Pickup OTP'}</span>
        </button>
      )}

      {order.status === 'in-transit' && (
        <button
          type="button"
          onClick={() => {
            setOtpMode('delivery');
            setIsOtpModalOpen(true);
          }}
          disabled={isUpdatingOrderStatus}
          className="flex-1 w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <FiCheckCircle />
          <span>{isUpdatingOrderStatus ? 'Completing...' : 'Verify Delivery OTP'}</span>
        </button>
      )}
    </>
  );

  return (
    <PageTransition>
      <div className={`px-3.5 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-5 max-w-4xl mx-auto ${hasMobileStickyAction ? 'pb-24 lg:pb-6' : ''}`}>
        {/* Compact Order Header */}
        <div className="bg-white border border-gray-200/90 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/delivery/orders')}
              className="w-10 h-10 bg-[#F4F3F0] hover:bg-gray-200 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors"
              aria-label="Back to orders"
            >
              <FiArrowLeft className="text-lg text-gray-800" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-mono text-base sm:text-lg font-bold text-gray-900 truncate">
                  #{order.id}
                </h1>
                <button
                  type="button"
                  onClick={() => copyDeliveryText(order.id, 'Order ID')}
                  aria-label="Copy order ID"
                  className="p-1 rounded-md text-gray-400 hover:text-gray-800 hover:bg-gray-100"
                >
                  <FiCopy className="w-3.5 h-3.5" />
                </button>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                    isCod
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {isCod ? 'COD' : 'Prepaid'}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5 truncate">{order.customer}</p>
            </div>
          </div>

          <span className={`stamp ${statusMeta.badgeClass} flex-shrink-0`}>
            {statusMeta.label}
          </span>
        </div>

        {/* High-Visibility COD Cash Callout on Mobile & Desktop */}
        {isCod && order.status !== 'completed' && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
                Cash on Delivery Collection
              </p>
              <p className="text-xs text-amber-900 mt-0.5">
                Collect exact cash from customer before verifying Delivery OTP.
              </p>
            </div>
            <p className="text-xl sm:text-2xl font-bold text-amber-950 tabular-nums flex-shrink-0">
              {formatPrice(order.total)}
            </p>
          </div>
        )}

        {/* Connected 4-Step Delivery Milestone Bar */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90">
          <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-3.5">
            Delivery Progress · {statusMeta.detailLabel}
          </p>
          <div className="grid grid-cols-4 gap-1 sm:gap-2 relative">
            {steps.map((step, idx) => (
              <div key={step.label} className="relative flex flex-col items-center text-center gap-1.5">
                {idx < steps.length - 1 && (
                  <span
                    className={`hidden xs:block absolute top-3.5 left-[55%] w-[90%] h-[2px] ${
                      steps[idx + 1].done ? 'bg-primary-600' : 'bg-gray-200'
                    }`}
                    aria-hidden
                  />
                )}
                <div
                  className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                    step.done
                      ? 'bg-primary-600 text-white'
                      : 'bg-[#F4F3F0] text-gray-400 border border-gray-200'
                  }`}
                >
                  {step.done ? <FiCheck className="w-3.5 h-3.5" /> : idx + 1}
                </div>
                <span
                  className={`text-[11px] leading-tight ${
                    step.done ? 'font-semibold text-gray-900' : 'text-gray-400 font-medium'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-start">
          {/* Left Column: Route Stops & Items */}
          <div className="lg:col-span-2 space-y-4">
            {/* Stop 1: Seller Pickup Contacts */}
            {(order.pickupContacts || []).length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-orange-100 text-orange-700 text-xs font-bold flex items-center justify-center">
                      1
                    </span>
                    <span>Seller Pickup Stop</span>
                  </h2>
                </div>

                {order.pickupContacts.map((p) => {
                  const sellerMapUrl = buildMapsSearchUrl(p.address);
                  return (
                    <div
                      key={p.vendorId}
                      className="p-3.5 bg-orange-50/70 border border-orange-200/80 rounded-xl space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-gray-900 truncate">{p.vendorName}</p>
                          <p className="text-xs sm:text-sm text-gray-700 mt-1 leading-relaxed">
                            {p.address || 'Contact seller for exact pickup address'}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full flex-shrink-0 ${
                            p.sellerPickupVerifiedAt
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-orange-100 text-orange-800'
                          }`}
                        >
                          {p.sellerPickupVerifiedAt ? 'Picked Up' : 'Pickup Pending'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {p.phone && (
                          <a
                            href={`tel:${p.phone}`}
                            className="h-9 px-3 rounded-lg bg-white border border-orange-200 text-xs font-semibold text-orange-800 hover:bg-orange-50 inline-flex items-center gap-1.5"
                          >
                            <FiPhone className="w-3.5 h-3.5" />
                            <span>Call Seller ({p.phone})</span>
                          </a>
                        )}
                        {sellerMapUrl && (
                          <a
                            href={sellerMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 px-3 rounded-lg bg-white border border-orange-200 text-xs font-semibold text-gray-800 hover:bg-gray-50 inline-flex items-center gap-1.5"
                          >
                            <FiNavigation className="w-3.5 h-3.5" />
                            <span>Directions</span>
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}

            {/* Stop 2: Customer Delivery */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 }}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center justify-center">
                      2
                    </span>
                    <span>Customer Drop-off</span>
                  </h2>
                  <p className="text-sm font-bold text-gray-900 mt-2.5">{order.customer}</p>
                  {order.email && <p className="text-xs text-gray-500 mt-0.5 truncate">{order.email}</p>}
                </div>
              </div>

              <div className="p-3.5 bg-[#F4F3F0] rounded-xl border border-gray-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1">
                    <FiMapPin className="text-emerald-600" />
                    <span>Delivery Address</span>
                  </p>
                  {order.address && (
                    <button
                      type="button"
                      onClick={() => copyDeliveryText(order.address, 'Address')}
                      className="text-[11px] font-semibold text-primary-700 hover:underline inline-flex items-center gap-1"
                    >
                      <FiCopy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                  )}
                </div>
                <p className="text-sm text-gray-800 leading-relaxed">
                  {order.address || 'Address unavailable'}
                </p>
                {order.phone && (
                  <p className="text-xs text-gray-600 font-semibold">Phone: {order.phone}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {order.phone && (
                  <a
                    href={`tel:${order.phone}`}
                    className="h-10 px-3.5 rounded-xl bg-primary-50 border border-primary-200 text-xs font-semibold text-primary-700 hover:bg-primary-100 inline-flex items-center gap-1.5"
                  >
                    <FiPhone className="w-3.5 h-3.5" />
                    <span>Call Customer</span>
                  </a>
                )}
                {dropMapUrl && (
                  <a
                    href={dropMapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 px-3.5 rounded-xl bg-white border border-gray-200 text-xs font-semibold text-gray-800 hover:border-gray-400 inline-flex items-center gap-1.5"
                  >
                    <FiNavigation className="w-3.5 h-3.5" />
                    <span>Navigate in Maps</span>
                  </a>
                )}
              </div>

              {order.instructions && (
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                  <p className="text-xs sm:text-sm text-amber-900">
                    <span className="font-bold">Customer Note: </span>
                    {order.instructions}
                  </p>
                </div>
              )}
            </motion.div>

            {/* Items Checklist */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 }}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90"
            >
              <h2 className="text-sm sm:text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
                <FiPackage className="text-gray-600" />
                <span>Package Contents ({order.items.length})</span>
              </h2>
              <div className="divide-y divide-gray-100">
                {order.items.length === 0 ? (
                  <p className="text-sm text-gray-500">No items listed for this order.</p>
                ) : (
                  order.items.map((item, index) => (
                    <div key={index} className="flex items-center justify-between py-2.5 gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-gray-900 truncate">
                          {item.name || 'Item'}
                        </p>
                        <p className="text-xs text-gray-500 tabular-nums">Qty: {item.quantity || 0}</p>
                      </div>
                      <p className="font-semibold text-sm text-gray-900 tabular-nums flex-shrink-0">
                        {formatPrice(item.price || 0)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>

          {/* Right Column: Payout Summary & Desktop Actions */}
          <div className="space-y-4 lg:sticky lg:top-20">
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90">
              <h2 className="text-sm sm:text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
                <FiTrendingUp className="text-primary-600" />
                <span>Order Summary</span>
              </h2>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between text-gray-600">
                  <span>Order Subtotal</span>
                  <span className="tabular-nums font-medium text-gray-900">{formatPrice(order.amount)}</span>
                </div>
                <div className="flex items-center justify-between text-gray-600">
                  <span>Delivery Fee</span>
                  <span className="tabular-nums font-medium text-gray-900">{formatPrice(order.deliveryFee)}</span>
                </div>
                <div className="pt-2.5 border-t border-gray-200 flex items-center justify-between">
                  <span className="font-bold text-gray-900">Grand Total</span>
                  <span className="font-bold text-primary-700 text-lg tabular-nums">
                    {formatPrice(order.total)}
                  </span>
                </div>
              </div>
            </div>

            {/* Desktop Action Stack */}
            <div className="hidden lg:block space-y-2.5">
              {renderPrimaryActions(false)}
              {order.phone && (
                <a
                  href={`tel:${order.phone}`}
                  className="w-full h-11 bg-white border border-gray-200 text-gray-800 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 hover:bg-gray-50"
                >
                  <FiPhone />
                  <span>Call Customer</span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Action Bar Anchored Cleanly Above BottomNavBar */}
      {hasMobileStickyAction && (
        <div
          className="fixed left-0 right-0 z-[9995] lg:hidden bg-white/95 backdrop-blur-md border-t border-gray-200 px-3.5 py-2.5 shadow-lg"
          style={{ bottom: 'calc(62px + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="max-w-4xl mx-auto flex items-center gap-2.5">
            {renderPrimaryActions(true)}
            {order.phone && (
              <a
                href={`tel:${order.phone}`}
                aria-label="Call customer"
                className="w-12 h-12 rounded-xl bg-[#F4F3F0] border border-gray-200 text-gray-800 flex items-center justify-center flex-shrink-0 active:scale-95 transition-transform"
              >
                <FiPhone className="text-lg" />
              </a>
            )}
          </div>
        </div>
      )}

      <OtpModal
        isOpen={isOtpModalOpen}
        orderId={order.id}
        mode={otpMode}
        onClose={() => setIsOtpModalOpen(false)}
        onSuccess={loadOrder}
      />

      <DeclineOrderSheet
        isOpen={rejectOpen}
        orderId={order.id}
        isSubmitting={isUpdatingOrderStatus}
        onClose={() => setRejectOpen(false)}
        onConfirm={handleConfirmReject}
      />
    </PageTransition>
  );
};

export default DeliveryOrderDetail;
