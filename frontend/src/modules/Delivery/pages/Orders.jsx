import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  FiPackage,
  FiMapPin,
  FiNavigation,
  FiPhone,
  FiRefreshCw,
  FiXCircle,
  FiCheckCircle,
  FiKey,
  FiChevronRight,
} from 'react-icons/fi';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import { useRealtimeStream } from '../../../shared/utils/realtime';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import OtpModal from '../components/OtpModal';
import DeclineOrderSheet from '../components/DeclineOrderSheet';
import { buildMapsSearchUrl, getOrderStatusMeta } from '../utils/deliveryUi';

const FILTER_TABS = [
  ['all', 'All'],
  ['pending', 'Pending'],
  ['to-pickup', 'To Pickup'],
  ['in-transit', 'In Transit'],
  ['completed', 'Completed'],
  ['pickups', 'Returns'],
];
const VALID_TABS = FILTER_TABS.map(([t]) => t);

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
  const [filter, setFilter] = useState(VALID_TABS.includes(initialTab) ? initialTab : 'all');
  const [loadFailed, setLoadFailed] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
  const [otpMode, setOtpMode] = useState('delivery'); // 'delivery' | 'seller_pickup' | 'pickup'
  const [rejectTargetId, setRejectTargetId] = useState(null);
  const PAGE_SIZE = 20;

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab && VALID_TABS.includes(paramTab) && paramTab !== filter) {
      setFilter(paramTab);
      setCurrentPage(1);
    }
  }, [searchParams, filter]);

  const getBackendStatusFilter = (value) => {
    if (value === 'all') return undefined;
    if (value === 'pending') return 'pending_acceptance';
    if (value === 'to-pickup') return 'open';
    if (value === 'in-transit') return 'shipped';
    if (value === 'completed') return 'delivered';
    return undefined;
  };

  const loadOrders = useCallback(
    async (page = currentPage, activeFilter = filter) => {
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
      }
    },
    [fetchOrders, fetchPickups, currentPage, filter]
  );

  useEffect(() => {
    loadOrders(currentPage, filter);
  }, [loadOrders, currentPage, filter]);

  useRealtimeStream(
    'delivery',
    () => {
      loadOrders(currentPage, filter);
    },
    { enabled: true }
  );

  const handleAcceptAssignment = async (orderId) => {
    try {
      await respondToOrder(orderId, 'accept');
      toast.success('Order accepted! Collect from seller using the pickup OTP.');
      loadOrders(currentPage, filter);
    } catch {
      // Error toast handled by API interceptor.
    }
  };

  const handleConfirmReject = async (reason) => {
    if (!rejectTargetId) return;
    try {
      await respondToOrder(rejectTargetId, 'reject', reason);
      toast.success('Order declined.');
      setRejectTargetId(null);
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

  const activeList = filter === 'pickups' ? pickups : orders;
  const loading = filter === 'pickups' ? isLoadingPickups : isLoadingOrders;
  const totalCount =
    filter === 'pickups' ? pickups.length : Number(ordersPagination?.total || orders.length);

  return (
    <PageTransition>
      <div className="px-3.5 sm:px-4 py-4 sm:py-6 space-y-4 max-w-4xl mx-auto">
        {/* Page Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Orders &amp; Pickups</h1>
            <p className="text-xs text-gray-500 truncate">
              Accept deliveries, verify seller pickup, and complete drops
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white border border-gray-200 text-gray-800 tabular-nums">
              {totalCount} {filter === 'pickups' ? 'pickups' : 'orders'}
            </span>
            <button
              type="button"
              onClick={() => loadOrders(currentPage, filter)}
              aria-label="Refresh orders"
              className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center"
            >
              <FiRefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sticky Filter Pill Bar below header on mobile */}
        <div className="sticky top-[calc(56px+env(safe-area-inset-top,0px))] z-30 md:static bg-[#F4F3F0]/95 backdrop-blur-md -mx-3.5 sm:-mx-4 px-3.5 sm:px-4 py-2 border-y border-gray-200/70 md:border-y-0 md:bg-transparent md:backdrop-blur-none md:py-0">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
            {FILTER_TABS.map(([tab, label]) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setFilter(tab);
                    setCurrentPage(1);
                    setSearchParams(tab === 'all' ? {} : { tab }, { replace: true });
                  }}
                  className={`h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors border flex-shrink-0 ${
                    active
                      ? 'bg-primary-600 border-primary-600 text-white shadow-sm'
                      : 'bg-white border-gray-200 text-gray-600 hover:text-gray-900 hover:border-gray-300'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Cards List */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {[1, 2, 3, 4].map((skeleton) => (
              <div key={skeleton} className="bg-white rounded-2xl p-4 border border-gray-200 space-y-3 animate-pulse">
                <div className="h-4 w-32 bg-gray-200 rounded" />
                <div className="h-14 w-full bg-gray-100 rounded-xl" />
                <div className="h-14 w-full bg-gray-100 rounded-xl" />
                <div className="h-11 w-full bg-gray-200 rounded-xl" />
              </div>
            ))}
          </div>
        ) : loadFailed ? (
          <div className="bg-white rounded-2xl border border-gray-200 text-center py-12 px-4 space-y-3">
            <FiXCircle className="text-red-400 text-5xl mx-auto" />
            <p className="text-gray-800 font-semibold text-sm">Could not load delivery list</p>
            <button
              type="button"
              onClick={() => loadOrders(currentPage, filter)}
              className="h-10 px-5 rounded-xl bg-primary-600 text-white text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        ) : activeList.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 text-center py-12 px-4">
            <FiPackage className="text-gray-300 text-5xl mx-auto mb-3" />
            <p className="text-gray-800 font-semibold text-sm">No items in this view</p>
            <p className="text-xs text-gray-500 mt-1">
              New assignments and return pickups appear here live.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {activeList.map((item, index) => {
              const isCod = String(item.paymentMethod || '').toLowerCase() === 'cod';
              const statusMeta = getOrderStatusMeta(item.status);
              const itemCount = Array.isArray(item.items)
                ? item.items.length
                : typeof item.items === 'number'
                  ? item.items
                  : item.itemCount || 0;
              const dropMapUrl = buildMapsSearchUrl(item.address);

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                  onClick={() => filter !== 'pickups' && navigate(`/delivery/orders/${item.id}`)}
                  className={`bg-white rounded-2xl p-4 border border-gray-200/90 hover:border-gray-400 transition-colors flex flex-col justify-between gap-3 ${
                    filter !== 'pickups' ? 'cursor-pointer' : ''
                  }`}
                >
                  <div className="space-y-3">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-mono font-bold text-sm text-gray-900 truncate">
                            {filter === 'pickups' ? `Return · #${item.orderId || item.id}` : `#${item.id}`}
                          </p>
                          {filter !== 'pickups' && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border tabular-nums ${
                                isCod
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {isCod ? `COD ${formatPrice(item.amount)}` : 'Prepaid'}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-gray-800 mt-1">{item.customer}</p>
                      </div>

                      <span className={`stamp ${statusMeta.badgeClass} flex-shrink-0`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    {/* Quick Phone & Maps Row */}
                    {(item.phone || dropMapUrl) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {item.phone && (
                          <a
                            href={`tel:${item.phone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="h-8 px-2.5 rounded-lg bg-[#FAFAF8] border border-gray-200 text-xs font-semibold text-primary-700 hover:bg-primary-50 inline-flex items-center gap-1.5"
                          >
                            <FiPhone className="w-3.5 h-3.5" />
                            <span>{item.phone}</span>
                          </a>
                        )}
                        {dropMapUrl && (
                          <a
                            href={dropMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="h-8 px-2.5 rounded-lg bg-[#FAFAF8] border border-gray-200 text-xs font-semibold text-gray-700 hover:border-gray-400 inline-flex items-center gap-1.5"
                          >
                            <FiNavigation className="w-3.5 h-3.5" />
                            <span>Open Map</span>
                          </a>
                        )}
                      </div>
                    )}

                    {/* 2-Stop Address Cards */}
                    <div className="space-y-2">
                      {filter !== 'pickups' && item.pickupContacts?.[0] && (
                        <div className="flex items-start gap-2.5 p-2.5 bg-orange-50/70 border border-orange-200/80 rounded-xl text-xs">
                          <FiPackage className="text-orange-600 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-orange-950 truncate">
                              1. Pickup · {item.pickupContacts[0].vendorName}
                            </p>
                            <p className="text-orange-900/80 line-clamp-2 mt-0.5">
                              {item.pickupContacts[0].address || 'Pickup address with seller'}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="flex items-start gap-2.5 p-2.5 bg-[#F4F3F0] border border-gray-200/80 rounded-xl">
                        <FiMapPin className="text-emerald-600 mt-0.5 flex-shrink-0 text-sm" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                            {filter !== 'pickups' ? '2. Customer Drop' : '1. Pickup from Customer'}
                          </p>
                          <p className="text-xs sm:text-[13px] text-gray-800 line-clamp-2 mt-0.5">
                            {item.address || 'Address unavailable'}
                          </p>
                        </div>
                      </div>

                      {filter === 'pickups' && item.vendorName && (
                        <div className="flex items-start gap-2.5 p-2.5 bg-orange-50/70 border border-orange-200/80 rounded-xl text-xs">
                          <FiPackage className="text-orange-600 mt-0.5 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-orange-950 truncate">
                              2. Return to · {item.vendorName}
                            </p>
                            {item.vendorAddress && (
                              <p className="text-orange-900/80 line-clamp-2 mt-0.5">{item.vendorAddress}</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Meta + Thumb-Friendly Action Row */}
                  <div className="space-y-3 pt-2.5 border-t border-gray-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-gray-500 font-medium">
                        {itemCount} item{itemCount !== 1 ? 's' : ''}
                      </span>
                      <span className="font-bold text-sm text-gray-900 tabular-nums">
                        {filter === 'pickups' ? 'Return Pickup' : formatPrice(item.amount)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {filter !== 'pickups' && item.status === 'pending-acceptance' && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAcceptAssignment(item.id);
                            }}
                            disabled={isUpdatingOrderStatus}
                            className="flex-1 h-11 gradient-primary text-white px-3 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                          >
                            <FiCheckCircle />
                            <span>{isUpdatingOrderStatus ? 'Wait...' : 'Accept'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRejectTargetId(item.id);
                            }}
                            disabled={isUpdatingOrderStatus}
                            className="h-11 px-3.5 bg-red-50 text-red-700 border border-red-200 rounded-xl font-semibold text-xs sm:text-sm hover:bg-red-100 disabled:opacity-60"
                          >
                            Decline
                          </button>
                        </>
                      )}

                      {filter !== 'pickups' && item.status === 'processing' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSellerPickupOtp(item.id);
                          }}
                          disabled={isUpdatingOrderStatus}
                          className="flex-1 h-11 bg-orange-600 hover:bg-orange-700 text-white px-3 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <FiKey />
                          <span>Seller Pickup OTP</span>
                        </button>
                      )}

                      {filter !== 'pickups' && item.status === 'in-transit' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCompleteOrder(item.id);
                          }}
                          disabled={isUpdatingOrderStatus}
                          className="flex-1 h-11 bg-emerald-600 hover:bg-emerald-700 text-white px-3 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <FiCheckCircle />
                          <span>Delivery OTP</span>
                        </button>
                      )}

                      {filter === 'pickups' && item.status === 'assigned' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCompletePickup(item.id);
                          }}
                          disabled={isUpdatingOrderStatus}
                          className="flex-1 h-11 bg-gray-900 hover:bg-gray-800 text-white px-3 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <FiKey />
                          <span>Verify Pickup OTP</span>
                        </button>
                      )}

                      {filter !== 'pickups' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/delivery/orders/${item.id}`);
                          }}
                          className="h-11 px-3.5 bg-[#F4F3F0] hover:bg-gray-200 text-gray-800 rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1"
                        >
                          <span>Details</span>
                          <FiChevronRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {!isLoadingOrders && !loadFailed && filter !== 'pickups' && Number(ordersPagination?.pages || 1) > 1 && (
          <div className="flex items-center justify-between bg-white rounded-2xl border border-gray-200 px-4 py-3">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              disabled={currentPage <= 1}
              className="h-9 px-3.5 rounded-xl bg-[#F4F3F0] text-gray-800 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <span className="text-xs font-semibold text-gray-600 tabular-nums">
              Page {currentPage} of {Number(ordersPagination?.pages || 1)}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.min(Number(ordersPagination?.pages || 1), prev + 1))}
              disabled={currentPage >= Number(ordersPagination?.pages || 1)}
              className="h-9 px-3.5 rounded-xl bg-[#F4F3F0] text-gray-800 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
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

        <DeclineOrderSheet
          isOpen={Boolean(rejectTargetId)}
          orderId={rejectTargetId}
          isSubmitting={isUpdatingOrderStatus}
          onClose={() => setRejectTargetId(null)}
          onConfirm={handleConfirmReject}
        />
      </div>
    </PageTransition>
  );
};

export default DeliveryOrders;
