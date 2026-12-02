import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  FiArrowLeft,
  FiMapPin,
  FiPhone,
  FiPackage,
  FiCheckCircle,
  FiXCircle,
  FiUser,
  FiTrendingUp,
  FiKey,
} from 'react-icons/fi';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import toast from 'react-hot-toast';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import OtpModal from '../components/OtpModal';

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
  const [rejectReason, setRejectReason] = useState('');

  const loadOrder = async () => {
    try {
      setLoadFailed(false);
      const response = await fetchOrderById(id);
      setOrder(response);
    } catch {
      setLoadFailed(true);
      setOrder(null);
    }
  };

  useEffect(() => {
    loadOrder();
  }, [id, fetchOrderById]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending-acceptance':
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'processing':
        return 'bg-purple-100 text-purple-800';
      case 'in-transit':
        return 'bg-blue-100 text-blue-800';
      case 'completed':
        return 'bg-green-100 text-green-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'pending-acceptance':
        return 'Pending Acceptance';
      case 'processing':
        return 'Accepted · Pickup from Seller';
      case 'in-transit':
        return 'Out for Delivery';
      case 'completed':
        return 'Delivered';
      default:
        return String(status || '').replace('-', ' ');
    }
  };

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

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!order) return;
    try {
      await respondToOrder(order.id, 'reject', rejectReason.trim());
      toast.success('Order declined.');
      setRejectOpen(false);
      navigate('/delivery/orders');
    } catch {
      // Error toast handled by API interceptor.
    }
  };

  const handleSellerPickup = () => {
    setOtpMode('seller_pickup');
    setIsOtpModalOpen(true);
  };

  const handleCompleteOrder = () => {
    setOtpMode('delivery');
    setIsOtpModalOpen(true);
  };

  if (isLoadingOrder) {
    return (
      <PageTransition>
        <div className="px-4 py-6">
          <div className="animate-pulse space-y-4">
            <div className="h-8 bg-gray-200 rounded w-1/3"></div>
            <div className="h-64 bg-gray-200 rounded"></div>
          </div>
        </div>
      </PageTransition>
    );
  }

  if (!order) {
    return (
      <PageTransition>
        <div className="px-4 py-6 text-center space-y-3">
          <p className="text-gray-600">{loadFailed ? 'Unable to load order details' : 'Order not found'}</p>
          {loadFailed && (
            <button
              onClick={loadOrder}
              className="px-4 py-2 rounded-lg bg-primary-600 text-white text-sm font-semibold"
            >
              Retry
            </button>
          )}
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="px-4 py-6 space-y-5 max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 bg-white border border-gray-200 rounded-2xl p-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => navigate('/delivery/orders')}
              className="p-2 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 flex-shrink-0"
              aria-label="Back to orders"
            >
              <FiArrowLeft className="text-lg text-gray-700" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-gray-900 truncate">{order.id}</h1>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                    String(order.paymentMethod || '').toLowerCase() === 'cod'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {String(order.paymentMethod || '').toLowerCase() === 'cod' ? 'COD' : 'Prepaid'}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">{order.customer}</p>
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-semibold flex-shrink-0 ${getStatusColor(order.status)}`}>
            {getStatusLabel(order.status)}
          </span>
        </div>

        {/* Status Progress Stepper */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Delivery Progress</p>
          <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
            {[
              { label: 'Assigned', done: true },
              { label: 'Accepted', done: order.assignmentStatus === 'accepted' || ['in-transit', 'completed'].includes(order.status) },
              { label: 'Picked Up', done: ['in-transit', 'completed'].includes(order.status) },
              { label: 'Delivered', done: order.status === 'completed' },
            ].map((step) => (
              <div key={step.label} className="flex flex-col items-center gap-1.5">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                  step.done ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-400 border border-gray-200'
                }`}>
                  {step.done ? '✓' : '•'}
                </div>
                <span className={step.done ? 'font-semibold text-gray-900' : 'text-gray-400'}>{step.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Left Column: Route & Items */}
          <div className="lg:col-span-2 space-y-4">
            {/* Seller Pickup Details (no map) */}
            {(order.pickupContacts || []).length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200 space-y-3"
              >
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <FiPackage className="text-purple-600" />
                  1. Seller Pickup Details
                </h2>
                {order.pickupContacts.map((p) => (
                  <div key={p.vendorId} className="p-3.5 bg-purple-50/70 border border-purple-100 rounded-xl space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-gray-900">{p.vendorName}</p>
                      {p.sellerPickupVerifiedAt ? (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Picked Up</span>
                      ) : (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700">Pickup Pending</span>
                      )}
                    </div>
                    <p className="text-sm text-gray-700">{p.address || 'Contact seller for pickup address'}</p>
                    {p.phone && (
                      <a
                        href={`tel:${p.phone}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white border border-purple-200 text-purple-700 hover:bg-purple-50"
                      >
                        <FiPhone /> Call Seller ({p.phone})
                      </a>
                    )}
                  </div>
                ))}
              </motion.div>
            )}

            {/* Customer & Delivery Address */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <FiMapPin className="text-primary-600" />
                    2. Customer Delivery
                  </h2>
                  <p className="text-sm font-semibold text-gray-800 mt-2">{order.customer}</p>
                  {order.email && <p className="text-xs text-gray-500">{order.email}</p>}
                </div>
                {order.phone && (
                  <a
                    href={`tel:${order.phone}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-primary-50 border border-primary-100 text-primary-700 hover:bg-primary-100 flex-shrink-0"
                  >
                    <FiPhone /> Call Customer
                  </a>
                )}
              </div>

              <div className="p-3.5 bg-[#f4f3f0] rounded-xl border border-gray-200/70 space-y-1.5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Drop-off Address</p>
                <p className="text-sm text-gray-800">{order.address || 'Address unavailable'}</p>
                {order.phone && (
                  <p className="text-xs text-gray-600 font-medium">Phone: {order.phone}</p>
                )}
              </div>

              {order.instructions && (
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                  <p className="text-sm text-amber-900">
                    <span className="font-semibold">Delivery Note: </span>
                    {order.instructions}
                  </p>
                </div>
              )}
            </motion.div>

            {/* Order Items */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200"
            >
              <h2 className="text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
                <FiPackage className="text-gray-600" />
                Order Items ({order.items.length})
              </h2>
              <div className="divide-y divide-gray-100">
                {order.items.length === 0 && (
                  <p className="text-sm text-gray-500">No items available for this order.</p>
                )}
                {order.items.map((item, index) => (
                  <div key={index} className="flex items-center justify-between py-2.5 gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-gray-900 truncate">{item.name || 'Item'}</p>
                      <p className="text-xs text-gray-500">Quantity: {item.quantity || 0}</p>
                    </div>
                    <p className="font-semibold text-sm text-gray-900 tabular-nums flex-shrink-0">{formatPrice(item.price || 0)}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>

          {/* Right Column: Summary & Actions */}
          <div className="space-y-4 lg:sticky lg:top-20">
            {String(order.paymentMethod || '').toLowerCase() === 'cod' && order.status !== 'completed' && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                <p className="text-xs font-bold text-amber-800 uppercase tracking-wider">Cash on Delivery</p>
                <p className="text-xl font-bold text-amber-950 mt-1 tabular-nums">
                  Collect {formatPrice(order.total)}
                </p>
                <p className="text-xs text-amber-800 mt-1">
                  Confirm cash receipt from customer before verifying Delivery OTP.
                </p>
              </div>
            )}

            {/* Order Summary */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200">
              <h2 className="text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
                <FiTrendingUp className="text-primary-600" />
                Order Summary
              </h2>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between text-gray-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums font-medium text-gray-900">{formatPrice(order.amount)}</span>
                </div>
                <div className="flex items-center justify-between text-gray-600">
                  <span>Delivery Fee</span>
                  <span className="tabular-nums font-medium text-gray-900">{formatPrice(order.deliveryFee)}</span>
                </div>
                <div className="pt-2.5 border-t border-gray-200 flex items-center justify-between">
                  <span className="font-bold text-gray-900">Total</span>
                  <span className="font-bold text-primary-600 text-lg tabular-nums">{formatPrice(order.total)}</span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-3">
              {order.status === 'pending-acceptance' && (
                <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5">
                  <button
                    onClick={handleAcceptAssignment}
                    disabled={isUpdatingOrderStatus}
                    className="gradient-green text-white py-3.5 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <FiCheckCircle />
                    {isUpdatingOrderStatus ? 'Wait...' : 'Accept Order'}
                  </button>
                  <button
                    onClick={() => {
                      setRejectReason('');
                      setRejectOpen(true);
                    }}
                    disabled={isUpdatingOrderStatus}
                    className="bg-red-50 text-red-700 border border-red-200 py-3.5 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 hover:bg-red-100 disabled:opacity-60"
                  >
                    <FiXCircle />
                    Not Accept
                  </button>
                </div>
              )}

              {order.status === 'processing' && (
                <button
                  onClick={handleSellerPickup}
                  disabled={isUpdatingOrderStatus}
                  className="w-full gradient-green text-white py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <FiKey />
                  {isUpdatingOrderStatus ? 'Please wait...' : 'Verify Seller Pickup OTP'}
                </button>
              )}

              {order.status === 'in-transit' && (
                <button
                  onClick={handleCompleteOrder}
                  disabled={isUpdatingOrderStatus}
                  className="w-full gradient-green text-white py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <FiCheckCircle className="text-base" />
                  {isUpdatingOrderStatus ? 'Completing...' : 'Verify Customer Delivery OTP'}
                </button>
              )}

              <button
                onClick={() => order.phone && window.open(`tel:${order.phone}`, '_self')}
                disabled={!order.phone}
                className="w-full bg-white border border-gray-200 text-gray-800 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 hover:bg-gray-50 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <FiPhone />
                Call Customer
              </button>
            </div>
          </div>
        </div>

        <OtpModal
          isOpen={isOtpModalOpen}
          orderId={order.id}
          mode={otpMode}
          onClose={() => setIsOtpModalOpen(false)}
          onSuccess={() => loadOrder()}
        />

        {rejectOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setRejectOpen(false)}>
            <form
              onSubmit={handleConfirmReject}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4"
            >
              <h3 className="text-lg font-bold text-gray-800">Decline Order</h3>
              <p className="text-sm text-gray-600">
                Let the seller/admin know why you cannot take this order (optional).
              </p>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Too far, vehicle issue, busy"
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setRejectOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingOrderStatus}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {isUpdatingOrderStatus ? 'Declining...' : 'Confirm Decline'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </PageTransition>
  );
};

export default DeliveryOrderDetail;



