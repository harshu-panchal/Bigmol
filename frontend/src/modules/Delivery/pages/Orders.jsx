import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { FiPackage, FiMapPin, FiClock, FiCheckCircle, FiXCircle, FiNavigation, FiPhone } from 'react-icons/fi';
import { useNavigate, useSearchParams } from 'react-router-dom';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import toast from 'react-hot-toast';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import OtpModal from '../components/OtpModal';

const DeliveryOrders = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    orders,
    ordersPagination,
    isLoadingOrders,
    isUpdatingOrderStatus,
    fetchOrders,
    respondToOrder,
    pickups,
    isLoadingPickups,
    fetchPickups,
    sendPickupOtp,
  } = useDeliveryAuthStore();
  const initialTab = searchParams.get('tab') || 'all';
  const validTabs = ['all', 'pending', 'to-pickup', 'in-transit', 'completed', 'pickups'];
  const [filter, setFilter] = useState(validTabs.includes(initialTab) ? initialTab : 'all'); // all, pending, to-pickup, in-transit, completed, pickups
  const [loadFailed, setLoadFailed] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpMode, setOtpMode] = useState('delivery'); // 'delivery' | 'seller_pickup' | 'pickup'
  const [rejectTargetId, setRejectTargetId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const PAGE_SIZE = 20;

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && validTabs.includes(paramTab) && paramTab !== filter) {
      setFilter(paramTab);
      setCurrentPage(1);
    }
  }, [searchParams]);

  const getBackendStatusFilter = (value) => {
    if (value === 'all') return undefined;
    if (value === 'pending') return 'pending_acceptance';
    if (value === 'to-pickup') return 'open';
    if (value === 'in-transit') return 'shipped';
    if (value === 'completed') return 'delivered';
    return undefined;
  };

  const loadOrders = async (page = currentPage, activeFilter = filter) => {
    try {
      setLoadFailed(false);
      if (activeFilter === 'pickups') {
        await fetchPickups({ page, limit: PAGE_SIZE });
      } else {
        await fetchOrders({
          page,
          limit: PAGE_SIZE,
          status: getBackendStatusFilter(activeFilter),
        });
      }
    } catch {
      setLoadFailed(true);
      // Error toast handled by API interceptor.
    }
  };

  useEffect(() => {
    loadOrders(currentPage, filter);
  }, [fetchOrders, fetchPickups, currentPage, filter]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending-acceptance':
      case 'pending':
        return 'bg-yellow-100 text-yellow-800 border-yellow-300';
      case 'assigned':
      case 'processing':
        return 'bg-purple-100 text-purple-800 border-purple-300';
      case 'in-transit':
      case 'picked_up':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'completed':
        return 'bg-green-100 text-green-800 border-green-300';
      case 'cancelled':
        return 'bg-red-100 text-red-800 border-red-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'pending-acceptance':
        return 'Pending Accept';
      case 'assigned':
        return 'Pickup Assigned';
      case 'picked_up':
        return 'Picked Up';
      case 'processing':
        return 'To Pickup';
      case 'in-transit':
        return 'Out for Delivery';
      case 'completed':
        return 'Delivered';
      default:
        return String(status || '').replace('_', ' ').replace('-', ' ');
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'pending-acceptance':
      case 'pending':
        return <FiClock className="text-yellow-600" />;
      case 'processing':
        return <FiPackage className="text-purple-600" />;
      case 'in-transit':
        return <FiNavigation className="text-blue-600" />;
      case 'completed':
        return <FiCheckCircle className="text-green-600" />;
      case 'cancelled':
        return <FiXCircle className="text-red-600" />;
      default:
        return <FiPackage className="text-gray-600" />;
    }
  };

  const handleAcceptAssignment = async (orderId) => {
    try {
      await respondToOrder(orderId, 'accept');
      toast.success('Order accepted! Collect from seller using the pickup OTP.');
      loadOrders(currentPage, filter);
    } catch {
      // Error toast handled by API interceptor.
    }
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!rejectTargetId) return;
    try {
      await respondToOrder(rejectTargetId, 'reject', rejectReason.trim());
      toast.success('Order declined.');
      setRejectTargetId(null);
      setRejectReason('');
      loadOrders(currentPage, filter);
    } catch {
      // Error toast handled by API interceptor.
    }
  };

  const handleSellerPickupOtp = (orderId) => {
    setSelectedOrderId(orderId);
    setOtpMode('seller_pickup');
    setIsOtpModalOpen(true);
  };

  const handleCompleteOrder = (orderId) => {
    setSelectedOrderId(orderId);
    setOtpMode('delivery');
    setIsOtpModalOpen(true);
  };

  const handleCompletePickup = async (pickupId) => {
    try {
      await sendPickupOtp(pickupId);
      toast.success('Return pickup OTP sent to customer');
      setSelectedOrderId(pickupId);
      setOtpMode('pickup');
      setIsOtpModalOpen(true);
    } catch {
      // Error toast handled by API interceptor.
    }
  };

  const handlePreviousPage = () => {
    setCurrentPage((prev) => Math.max(1, prev - 1));
  };

  const handleNextPage = () => {
    setCurrentPage((prev) => Math.min(Number(ordersPagination?.pages || 1), prev + 1));
  };

  return (
    <PageTransition>
      <div className="px-4 py-6 space-y-5 max-w-4xl mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between gap-3"
        >
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
            <p className="text-xs text-gray-500">Accept deliveries, enter Seller Pickup OTP, and verify Customer Delivery OTP</p>
          </div>
          <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white border border-gray-200 text-gray-700 tabular-nums flex-shrink-0">
            {filter === 'pickups' ? `${pickups.length} pickups` : `${Number(ordersPagination?.total || orders.length)} orders`}
          </span>
        </motion.div>

        {/* Underline Filter Tabs */}
        <div className="border-b border-gray-200/90 overflow-x-auto scrollbar-hide">
          <div className="flex items-center gap-6 w-max">
            {[
              ['all', 'All'],
              ['pending', 'Pending'],
              ['to-pickup', 'To Pickup'],
              ['in-transit', 'Out for Delivery'],
              ['completed', 'Completed'],
              ['pickups', 'Returns'],
            ].map(([tab, label]) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  onClick={() => {
                    setFilter(tab);
                    setCurrentPage(1);
                    setSearchParams(tab === 'all' ? {} : { tab }, { replace: true });
                  }}
                  className={`pb-3 border-b-2 text-[13.5px] whitespace-nowrap transition-colors -mb-px ${
                    active
                      ? 'border-gray-900 text-gray-900 font-semibold'
                      : 'border-transparent text-gray-500 hover:text-gray-900 font-medium'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Orders List */}
        {(filter === 'pickups' ? isLoadingPickups : isLoadingOrders) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((skeleton) => (
              <div key={skeleton} className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 animate-pulse">
                <div className="h-4 w-32 bg-gray-200 rounded" />
                <div className="h-12 w-full bg-gray-100 rounded-xl" />
                <div className="h-12 w-full bg-gray-100 rounded-xl" />
                <div className="h-9 w-full bg-gray-200 rounded-xl" />
              </div>
            ))}
          </div>
        ) : loadFailed ? (
          <div className="bg-white rounded-2xl border border-gray-200 text-center py-12 px-4">
            <FiXCircle className="text-red-400 text-5xl mx-auto mb-3" />
            <p className="text-gray-700 font-medium mb-3">Could not load items.</p>
            <button
              onClick={() => loadOrders(currentPage, filter)}
              className="px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        ) : (filter === 'pickups' ? pickups : orders).length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 text-center py-12 px-4">
            <FiPackage className="text-gray-300 text-5xl mx-auto mb-3" />
            <p className="text-gray-700 font-semibold">No orders in this tab</p>
            <p className="text-xs text-gray-500 mt-1">Assigned deliveries will show up here automatically.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(filter === 'pickups' ? pickups : orders).map((item, index) => {
              const isCod = String(item.paymentMethod || '').toLowerCase() === 'cod';
              const itemCount = Array.isArray(item.items)
                ? item.items.length
                : (typeof item.items === 'number' ? item.items : (item.itemCount || 0));
              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.04 }}
                  onClick={() => filter !== 'pickups' && navigate(`/delivery/orders/${item.id}`)}
                  className="bg-white rounded-2xl p-4 border border-gray-200 hover:border-primary-300 transition-colors cursor-pointer flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    {/* Order Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          {getStatusIcon(item.status)}
                          <p className="font-bold text-gray-900 truncate">
                            {filter === 'pickups' ? `Return · ${item.orderId || item.id}` : item.id}
                          </p>
                          {filter !== 'pickups' && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                isCod
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {isCod ? 'COD' : 'Prepaid'}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-gray-800">{item.customer}</p>
                        {item.phone && (
                          <a
                            href={`tel:${item.phone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-xs text-primary-600 hover:underline mt-0.5"
                          >
                            <FiPhone className="text-[11px]" />
                            {item.phone}
                          </a>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold border flex-shrink-0 ${getStatusColor(
                          item.status
                        )}`}
                      >
                        {getStatusLabel(item.status)}
                      </span>
                    </div>

                    {/* Pickup & Delivery Addresses (no map) */}
                    <div className="space-y-2">
                      {filter !== 'pickups' && item.pickupContacts?.[0] && (
                        <div className="flex items-start gap-2.5 p-2.5 bg-purple-50/70 border border-purple-100 rounded-xl text-xs">
                          <FiPackage className="text-purple-600 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-purple-950 truncate">
                              1. Pickup: {item.pickupContacts[0].vendorName}
                            </p>
                            <p className="text-purple-800 line-clamp-2">
                              {item.pickupContacts[0].address || 'Pickup address with seller'}
                            </p>
                          </div>
                        </div>
                      )}
                      <div className="flex items-start gap-2.5 p-2.5 bg-[#f4f3f0] border border-gray-200/70 rounded-xl">
                        <FiMapPin className="text-primary-600 mt-0.5 flex-shrink-0 text-sm" />
                        <div className="min-w-0">
                          {filter !== 'pickups' ? (
                            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">2. Drop-off</p>
                          ) : (
                            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">1. Pickup from Customer</p>
                          )}
                          <p className="text-xs sm:text-sm text-gray-700 line-clamp-2">{item.address || 'Address unavailable'}</p>
                        </div>
                      </div>
                      {filter === 'pickups' && item.vendorName && (
                        <div className="flex items-start gap-2.5 p-2.5 bg-purple-50/70 border border-purple-100 rounded-xl text-xs">
                          <FiPackage className="text-purple-600 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-purple-950 truncate">
                              2. Return to: {item.vendorName}
                            </p>
                            {item.vendorAddress && (
                              <p className="text-purple-800 line-clamp-2">{item.vendorAddress}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-gray-100">
                    {/* Order Details */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-gray-500 font-medium">
                        {itemCount} item{itemCount !== 1 ? 's' : ''}
                      </span>
                      <p className="font-bold text-primary-600 tabular-nums">
                        {filter === 'pickups' ? 'Return Pickup' : formatPrice(item.amount)}
                      </p>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap gap-2">
                      {filter !== 'pickups' && item.status === 'pending-acceptance' && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAcceptAssignment(item.id);
                            }}
                            disabled={isUpdatingOrderStatus}
                            className="flex-1 gradient-green text-white py-2.5 px-3 rounded-xl font-semibold text-xs sm:text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            {isUpdatingOrderStatus ? 'Wait...' : 'Accept'}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRejectTargetId(item.id);
                              setRejectReason('');
                            }}
                            disabled={isUpdatingOrderStatus}
                            className="flex-1 bg-red-50 text-red-700 border border-red-200 py-2.5 px-3 rounded-xl font-semibold text-xs sm:text-sm hover:bg-red-100 disabled:opacity-60"
                          >
                            Not Accept
                          </button>
                        </>
                      )}
                      {filter !== 'pickups' && item.status === 'processing' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSellerPickupOtp(item.id);
                          }}
                          disabled={isUpdatingOrderStatus}
                          className="flex-1 gradient-green text-white py-2.5 px-3 rounded-xl font-semibold text-xs sm:text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          Seller Pickup OTP
                        </button>
                      )}
                      {filter !== 'pickups' && item.status === 'in-transit' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCompleteOrder(item.id);
                          }}
                          disabled={isUpdatingOrderStatus}
                          className="flex-1 gradient-green text-white py-2.5 px-3 rounded-xl font-semibold text-xs sm:text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          Delivery OTP
                        </button>
                      )}
                      {filter === 'pickups' && item.status === 'assigned' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCompletePickup(item.id);
                          }}
                          disabled={isUpdatingOrderStatus}
                          className="flex-1 gradient-green text-white py-2.5 rounded-xl font-semibold text-xs sm:text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          Verify Pickup OTP
                        </button>
                      )}
                      {filter !== 'pickups' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/delivery/orders/${item.id}`);
                          }}
                          className="flex-1 bg-gray-100 text-gray-800 py-2.5 px-3 rounded-xl font-semibold text-xs sm:text-sm hover:bg-gray-200"
                        >
                          Details
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {!isLoadingOrders && !loadFailed && Number(ordersPagination?.pages || 1) > 1 && (
          <div className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-4 py-3">
            <button
              onClick={handlePreviousPage}
              disabled={currentPage <= 1}
              className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <span className="text-sm text-gray-600">
              Page {currentPage} of {Number(ordersPagination?.pages || 1)}
            </span>
            <button
              onClick={handleNextPage}
              disabled={currentPage >= Number(ordersPagination?.pages || 1)}
              className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        )}

        <OtpModal
          isOpen={isOtpModalOpen}
          orderId={selectedOrderId}
          mode={otpMode}
          onClose={() => setIsOtpModalOpen(false)}
          onSuccess={() => loadOrders(currentPage, filter)}
        />

        {rejectTargetId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setRejectTargetId(null)}>
            <form
              onSubmit={handleConfirmReject}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4"
            >
              <h3 className="text-lg font-bold text-gray-800">Decline Order</h3>
              <p className="text-sm text-gray-600">
                Tell the seller/admin why you cannot take order <strong>{rejectTargetId}</strong> (optional).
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
                  onClick={() => setRejectTargetId(null)}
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

export default DeliveryOrders;

