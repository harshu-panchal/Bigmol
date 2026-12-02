import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import {
  FiArrowRight,
  FiCheckCircle,
  FiClock,
  FiDollarSign,
  FiMapPin,
  FiPackage,
  FiRefreshCw,
  FiTrendingUp,
  FiTruck,
  FiUser,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import PageTransition from '../../../shared/components/PageTransition';
import toast from 'react-hot-toast';
import { formatPrice } from '../../../shared/utils/helpers';

const DUTY_STATES = [
  { key: 'available', label: 'Available', dot: 'bg-emerald-400', active: 'bg-emerald-500 text-white' },
  { key: 'busy', label: 'Busy', dot: 'bg-amber-400', active: 'bg-amber-500 text-white' },
  { key: 'offline', label: 'Offline', dot: 'bg-gray-400', active: 'bg-gray-700 text-white' },
];

const getDashboardStatusColor = (status) => {
  switch (status) {
    case 'pending-acceptance':
    case 'pending':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'processing':
      return 'bg-purple-50 text-purple-800 border-purple-200';
    case 'in-transit':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    default:
      return 'bg-gray-100 text-gray-700 border-gray-200';
  }
};

const getDashboardStatusLabel = (status) => {
  switch (status) {
    case 'pending-acceptance':
      return 'Pending Accept';
    case 'processing':
      return 'To Pickup';
    case 'in-transit':
      return 'Out for Delivery';
    case 'completed':
      return 'Delivered';
    default:
      return status;
  }
};

const DeliveryDashboard = () => {
  const { deliveryBoy, updateStatus, fetchProfile, fetchDashboardSummary, isUpdatingStatus } = useDeliveryAuthStore();
  const navigate = useNavigate();
  const [recentOrders, setRecentOrders] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isDashboardLoading, setIsDashboardLoading] = useState(true);
  const [stats, setStats] = useState({
    totalOrders: 0,
    completedToday: 0,
    openOrders: 0,
    pendingAcceptanceCount: 0,
    earnings: 0,
    cashInHand: 0,
  });

  const loadDashboardData = useCallback(async () => {
    try {
      setLoadFailed(false);
      setIsDashboardLoading(true);
      const summary = await fetchDashboardSummary();
      if (!deliveryBoy?._id) {
        fetchProfile().catch(() => {});
      }
      setRecentOrders(summary.recentOrders || []);
      setStats({
        totalOrders: Number(summary.totalOrders || 0),
        completedToday: Number(summary.completedToday || 0),
        openOrders: Number(summary.openOrders || 0),
        pendingAcceptanceCount: Number(summary.pendingAcceptanceCount || 0),
        earnings: Number(summary.earnings || 0),
        cashInHand: Number(summary.cashInHand || 0),
      });
    } catch {
      setLoadFailed(true);
      setRecentOrders([]);
      setStats({
        totalOrders: 0,
        completedToday: 0,
        openOrders: 0,
        pendingAcceptanceCount: 0,
        earnings: 0,
        cashInHand: 0,
      });
    } finally {
      setIsDashboardLoading(false);
    }
  }, [fetchDashboardSummary, fetchProfile, deliveryBoy?._id]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const handleStatusChange = async (newStatus) => {
    if (isUpdatingStatus || deliveryBoy?.status === newStatus) return;
    try {
      await updateStatus(newStatus);
      toast.success(`You are now ${newStatus}`);
    } catch {
      // Error toast already handled by API interceptor.
    }
  };

  const currentDuty = deliveryBoy?.status || 'offline';
  const dutyMeta = DUTY_STATES.find((d) => d.key === currentDuty) || DUTY_STATES[2];
  const displayOrders = recentOrders.length > 0 ? recentOrders : [];
  const pendingAcceptanceCount = Number(
    stats.pendingAcceptanceCount || displayOrders.filter((o) => o.status === 'pending-acceptance').length,
  );

  const statCards = [
    {
      icon: FiClock,
      label: 'Active Queue',
      hint: 'Pickups & deliveries',
      value: stats.openOrders,
      badgeBg: 'bg-amber-50',
      iconColor: 'text-amber-600',
      onClick: () => navigate('/delivery/orders?tab=to-pickup'),
    },
    {
      icon: FiCheckCircle,
      label: 'Delivered Today',
      hint: 'Completed runs',
      value: stats.completedToday,
      badgeBg: 'bg-emerald-50',
      iconColor: 'text-emerald-600',
      onClick: () => navigate('/delivery/orders?tab=completed'),
    },
    {
      icon: FiTrendingUp,
      label: 'Earnings',
      hint: 'View payout summary',
      value: formatPrice(stats.earnings),
      badgeBg: 'bg-blue-50',
      iconColor: 'text-blue-600',
      onClick: () => navigate('/delivery/earnings'),
    },
    {
      icon: FiDollarSign,
      label: 'Cash in Hand',
      hint: 'COD to settle',
      value: formatPrice(stats.cashInHand),
      badgeBg: 'bg-purple-50',
      iconColor: 'text-purple-600',
      onClick: () => navigate('/delivery/earnings'),
    },
  ];

  return (
    <PageTransition>
      <div className="px-4 py-5 sm:py-6 space-y-5 max-w-4xl mx-auto">
        {/* Duty & Shift Header Card */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-gray-900 rounded-2xl sm:rounded-3xl p-5 sm:p-6 text-white space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-200 mb-2">
                <span className={`w-2 h-2 rounded-full ${dutyMeta.dot} ${currentDuty === 'available' ? 'animate-pulse' : ''}`} />
                <span className="capitalize">On Duty · {dutyMeta.label}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
                Hello, {deliveryBoy?.name?.split(' ')[0] || 'Partner'}
              </h1>
              <p className="text-xs sm:text-sm text-gray-300 mt-0.5">
                {currentDuty === 'available'
                  ? 'Ready to receive nearby seller pickups and customer drops.'
                  : currentDuty === 'busy'
                    ? 'Marked as busy — finish active drops before taking more.'
                    : 'Switch to Available when you are ready for new dispatches.'}
              </p>
            </div>

            <button
              type="button"
              onClick={loadDashboardData}
              disabled={isDashboardLoading}
              aria-label="Refresh dashboard"
              className="self-start sm:self-center inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors flex-shrink-0"
            >
              <FiRefreshCw className={`w-3.5 h-3.5 ${isDashboardLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {/* 1-Tap Duty Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-white/10">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-white/10 sm:w-auto">
              {DUTY_STATES.map((state) => {
                const isSelected = currentDuty === state.key;
                return (
                  <button
                    key={state.key}
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={() => handleStatusChange(state.key)}
                    className={`h-9 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-60 ${
                      isSelected ? state.active : 'text-gray-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : state.dot}`} />
                    <span>{state.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-300">
              <span className="inline-flex items-center gap-1.5">
                <FiTruck className="text-gray-400" />
                <span>{deliveryBoy?.vehicleType || 'Bike'}</span>
                {deliveryBoy?.vehicleNumber && (
                  <span className="px-2 py-0.5 rounded-md bg-white/10 font-mono text-[11px] text-white">
                    {deliveryBoy.vehicleNumber}
                  </span>
                )}
              </span>
              <span className="text-gray-500">·</span>
              <span className="tabular-nums font-medium text-white">
                {isDashboardLoading ? '...' : stats.totalOrders} total assigned
              </span>
            </div>
          </div>
        </motion.section>

        {/* Pending Acceptance Banner */}
        {!isDashboardLoading && pendingAcceptanceCount > 0 && (
          <button
            type="button"
            onClick={() => navigate('/delivery/orders?tab=pending')}
            className="w-full text-left bg-amber-50 hover:bg-amber-100/80 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 font-bold tabular-nums">
                {pendingAcceptanceCount}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-amber-950">
                  {pendingAcceptanceCount === 1
                    ? '1 delivery request waiting for response'
                    : `${pendingAcceptanceCount} delivery requests waiting for response`}
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Review seller pickup location and accept or decline
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 px-3 py-2 rounded-xl bg-white border border-amber-200 flex-shrink-0">
              <span>Review</span>
              <FiArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {statCards.map((stat, index) => {
            const Icon = stat.icon;
            return (
              <motion.button
                key={stat.label}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
                onClick={stat.onClick}
                className="text-left bg-white border border-gray-200/90 hover:border-gray-300 rounded-2xl p-4 flex flex-col justify-between h-full transition-colors group"
              >
                <div className="flex items-center justify-between gap-2 w-full mb-3">
                  <span className={`w-9 h-9 ${stat.badgeBg} ${stat.iconColor} rounded-xl flex items-center justify-center flex-shrink-0`}>
                    <Icon className="text-lg" />
                  </span>
                  <FiArrowRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-700 transition-colors" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums truncate">
                    {isDashboardLoading ? (
                      <span className="inline-block h-6 w-16 rounded bg-gray-100 animate-pulse" />
                    ) : (
                      stat.value
                    )}
                  </p>
                  <p className="text-xs font-semibold text-gray-700 mt-1">{stat.label}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5 truncate">{stat.hint}</p>
                </div>
              </motion.button>
            );
          })}
        </section>

        {/* Quick Navigation Strip */}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
          {[
            { label: 'All Orders', icon: FiPackage, to: '/delivery/orders' },
            { label: 'To Pickup', icon: FiClock, to: '/delivery/orders?tab=to-pickup' },
            { label: 'Earnings & COD', icon: FiTrendingUp, to: '/delivery/earnings' },
            { label: 'Vehicle & Profile', icon: FiUser, to: '/delivery/profile' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => navigate(item.to)}
              className="h-9 px-3.5 rounded-xl bg-white border border-gray-200/90 hover:border-gray-900 text-xs font-semibold text-gray-800 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 transition-colors"
            >
              <item.icon className="w-3.5 h-3.5 text-gray-500" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Live Dispatch Queue */}
        <section className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900">Active Dispatch Queue</h2>
              <p className="text-xs text-gray-500">Tap any order to inspect route, seller pickup, or verify OTP</p>
            </div>
            <div className="flex items-center gap-3">
              {loadFailed && (
                <button
                  type="button"
                  onClick={loadDashboardData}
                  className="text-red-600 text-xs font-semibold hover:underline"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/delivery/orders')}
                className="text-xs sm:text-sm font-semibold text-gray-900 hover:underline inline-flex items-center gap-1"
              >
                <span>View all</span>
                <FiArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {isDashboardLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((item) => (
                <div key={item} className="border border-gray-200 rounded-xl p-4 space-y-2.5 animate-pulse">
                  <div className="h-4 w-32 bg-gray-200 rounded" />
                  <div className="h-10 w-full bg-gray-100 rounded-lg" />
                  <div className="h-10 w-full bg-gray-100 rounded-lg" />
                </div>
              ))}
            </div>
          ) : displayOrders.length === 0 ? (
            <div className="text-center py-10 px-4">
              <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto mb-3">
                <FiPackage className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-gray-800">No active dispatches yet</p>
              <p className="text-xs text-gray-500 mt-1">
                Stay marked as Available to receive upcoming pickups and deliveries.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayOrders.map((order, index) => {
                const isCod = String(order.paymentMethod || '').toLowerCase() === 'cod';
                return (
                  <motion.div
                    key={order.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.03 }}
                    onClick={() => navigate(`/delivery/orders/${order.id}`)}
                    className="border border-gray-200/90 hover:border-gray-900/40 rounded-2xl p-4 transition-colors cursor-pointer bg-white space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-bold text-gray-900">#{order.id}</span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                              isCod
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {isCod ? `COD · Collect ${formatPrice(order.amount)}` : 'Prepaid'}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-medium text-gray-700 mt-0.5">{order.customer}</p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border flex-shrink-0 ${getDashboardStatusColor(order.status)}`}>
                        {getDashboardStatusLabel(order.status)}
                      </span>
                    </div>

                    {/* Visual 2-Stop Route Timeline */}
                    <div className="relative pl-5 space-y-2.5 text-xs sm:text-[13px]">
                      <span className="absolute left-[7px] top-2 bottom-2 w-px bg-gray-200" aria-hidden />
                      {order.pickupContacts?.[0]?.vendorName && (
                        <div className="relative flex items-start gap-2">
                          <span className="absolute -left-5 top-1 w-3.5 h-3.5 rounded-full bg-purple-100 border-2 border-purple-600" aria-hidden />
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 block">Pickup Seller</span>
                            <span className="font-medium text-gray-900 truncate block">{order.pickupContacts[0].vendorName}</span>
                          </div>
                        </div>
                      )}
                      <div className="relative flex items-start gap-2">
                        <span className="absolute -left-5 top-1 w-3.5 h-3.5 rounded-full bg-emerald-100 border-2 border-emerald-600" aria-hidden />
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">Drop-off Address</span>
                          <span className="text-gray-700 line-clamp-2 flex items-start gap-1">
                            <FiMapPin className="w-3.5 h-3.5 text-gray-400 mt-0.5 flex-shrink-0" />
                            <span>{order.address || 'Address unavailable'}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-gray-100 text-xs">
                      <span className="text-gray-500 font-medium tabular-nums">
                        {order.itemCount || 0} {order.itemCount === 1 ? 'item' : 'items'} · {formatPrice(order.amount)}
                      </span>
                      <span className="font-semibold text-gray-900 inline-flex items-center gap-1">
                        <span>Open details</span>
                        <FiArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </PageTransition>
  );
};

export default DeliveryDashboard;
