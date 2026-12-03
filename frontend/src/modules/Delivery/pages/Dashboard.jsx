import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  FiArrowRight,
  FiCheckCircle,
  FiClock,
  FiDollarSign,
  FiMapPin,
  FiNavigation,
  FiPackage,
  FiPhone,
  FiRefreshCw,
  FiTrendingUp,
  FiTruck,
  FiUser,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import { useRealtimeStream } from '../../../shared/utils/realtime';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import {
  DUTY_STATES,
  buildMapsSearchUrl,
  getDutyStateMeta,
  getOrderStatusMeta,
} from '../utils/deliveryUi';

const DeliveryDashboard = () => {
  const { deliveryBoy, updateStatus, fetchProfile, fetchDashboardSummary, isUpdatingStatus } =
    useDeliveryAuthStore();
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

  const applySummary = useCallback((summary) => {
    setRecentOrders(summary?.recentOrders || []);
    setStats({
      totalOrders: Number(summary?.totalOrders || 0),
      completedToday: Number(summary?.completedToday || 0),
      openOrders: Number(summary?.openOrders || 0),
      pendingAcceptanceCount: Number(summary?.pendingAcceptanceCount || 0),
      earnings: Number(summary?.earnings || 0),
      cashInHand: Number(summary?.cashInHand || 0),
    });
  }, []);

  const loadDashboardData = useCallback(async () => {
    try {
      setLoadFailed(false);
      setIsDashboardLoading(true);
      const summary = await fetchDashboardSummary();
      if (!deliveryBoy?._id) {
        fetchProfile().catch(() => {});
      }
      applySummary(summary);
    } catch {
      setLoadFailed(true);
      applySummary(null);
    } finally {
      setIsDashboardLoading(false);
    }
  }, [fetchDashboardSummary, fetchProfile, deliveryBoy?._id, applySummary]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  useRealtimeStream(
    'delivery',
    () => {
      fetchDashboardSummary().then(applySummary).catch(() => {});
    },
    { enabled: true }
  );

  const handleStatusChange = async (newStatus) => {
    if (isUpdatingStatus || deliveryBoy?.status === newStatus) return;
    try {
      await updateStatus(newStatus);
      toast.success(`Shift status changed to ${newStatus}`);
    } catch {
      // Error toast already handled by API interceptor.
    }
  };

  const currentDuty = deliveryBoy?.status || 'offline';
  const dutyMeta = getDutyStateMeta(currentDuty);
  const displayOrders = recentOrders.length > 0 ? recentOrders : [];
  const pendingAcceptanceCount = Number(
    stats.pendingAcceptanceCount || displayOrders.filter((o) => o.status === 'pending-acceptance').length
  );

  const statCards = [
    {
      icon: FiClock,
      label: 'Active Queue',
      hint: 'Pickups & deliveries',
      value: stats.openOrders,
      badgeBg: 'bg-orange-50',
      iconColor: 'text-orange-600',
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
      hint: 'Payout breakdown',
      value: formatPrice(stats.earnings),
      badgeBg: 'bg-primary-50',
      iconColor: 'text-primary-600',
      onClick: () => navigate('/delivery/earnings'),
    },
    {
      icon: FiDollarSign,
      label: 'Cash in Hand',
      hint: 'COD to settle',
      value: formatPrice(stats.cashInHand),
      badgeBg: 'bg-amber-50',
      iconColor: 'text-amber-700',
      onClick: () => navigate('/delivery/earnings'),
    },
  ];

  return (
    <PageTransition>
      <div className="px-3.5 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-5 max-w-4xl mx-auto">
        {/* Rider Duty Hero */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden bg-gradient-to-br from-white via-[#F6F8FE] to-[#E8EEFC] border border-primary-200/80 rounded-3xl p-4 sm:p-6 text-gray-900 space-y-4 shadow-[0_10px_28px_-14px_rgba(48,73,194,0.2)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-primary-600/10 blur-2xl"
          />

          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${dutyMeta.badgeClass}`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${dutyMeta.dotClass} ${
                      currentDuty === 'available' ? 'animate-pulse' : ''
                    }`}
                  />
                  <span>Shift · {dutyMeta.label}</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-900 truncate">
                Hello, {deliveryBoy?.name?.split(' ')[0] || 'Partner'}
              </h1>
              <p className="text-xs sm:text-sm text-gray-600 mt-1 leading-relaxed">
                {dutyMeta.hint}
              </p>
            </div>

            <button
              type="button"
              onClick={loadDashboardData}
              disabled={isDashboardLoading}
              aria-label="Refresh dashboard"
              className="h-9 px-3 rounded-xl bg-white/95 hover:bg-primary-50 border border-primary-200/80 text-xs font-semibold text-primary-700 inline-flex items-center gap-1.5 flex-shrink-0 active:scale-95 transition-all shadow-sm"
            >
              <FiRefreshCw className={`w-3.5 h-3.5 ${isDashboardLoading ? 'animate-spin' : ''}`} />
              <span className="hidden xs:inline">Refresh</span>
            </button>
          </div>

          {/* 1-Tap Duty Switcher */}
          <div className="relative pt-3.5 border-t border-primary-200/60 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between gap-3">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-white/90 border border-primary-100 w-full sm:w-auto shadow-sm">
              {DUTY_STATES.map((state) => {
                const isSelected = currentDuty === state.key;
                return (
                  <button
                    key={state.key}
                    type="button"
                    disabled={isUpdatingStatus}
                    onClick={() => handleStatusChange(state.key)}
                    className={`h-10 sm:h-9 px-2.5 sm:px-3.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-60 ${
                      isSelected
                        ? state.activePillClass
                        : 'text-gray-600 hover:text-gray-900 hover:bg-[#F4F3F0]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                        isSelected ? 'bg-white' : state.dotClass
                      }`}
                    />
                    <span>{state.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
              <span className="inline-flex items-center gap-1.5">
                <FiTruck className="text-primary-600" />
                <span className="font-medium text-gray-800">{deliveryBoy?.vehicleType || 'Bike'}</span>
                {deliveryBoy?.vehicleNumber && (
                  <span className="px-2 py-0.5 rounded-md bg-white/90 border border-primary-100 font-mono text-[11px] text-gray-800">
                    {deliveryBoy.vehicleNumber}
                  </span>
                )}
              </span>
              <span className="text-gray-300">·</span>
              <span className="tabular-nums font-semibold px-2.5 py-0.5 rounded-full bg-primary-50 border border-primary-200/80 text-primary-800">
                {isDashboardLoading ? '...' : stats.totalOrders} total jobs
              </span>
            </div>
          </div>
        </motion.section>

        {/* Urgent Pending Assignment Alert */}
        {!isDashboardLoading && pendingAcceptanceCount > 0 && (
          <button
            type="button"
            onClick={() => navigate('/delivery/orders?tab=pending')}
            className="w-full text-left bg-amber-50 hover:bg-amber-100/80 border border-amber-300 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 transition-colors active:scale-[0.99]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 font-bold text-base tabular-nums">
                {pendingAcceptanceCount}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-amber-950 truncate">
                  {pendingAcceptanceCount === 1
                    ? '1 delivery waiting for acceptance'
                    : `${pendingAcceptanceCount} deliveries waiting for acceptance`}
                </p>
                <p className="text-xs text-amber-800 mt-0.5 truncate">
                  Tap to review pickup stop and accept
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-950 px-3 h-9 rounded-xl bg-white border border-amber-300 flex-shrink-0">
              <span>Review</span>
              <FiArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        )}

        {/* 2x2 KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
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
                className="text-left bg-white border border-gray-200/90 hover:border-gray-400 rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between h-full transition-colors group active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-2 w-full mb-2.5">
                  <span
                    className={`w-9 h-9 ${stat.badgeBg} ${stat.iconColor} rounded-xl flex items-center justify-center flex-shrink-0`}
                  >
                    <Icon className="text-lg" />
                  </span>
                  <FiArrowRight className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-700 transition-colors" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg sm:text-2xl font-bold text-gray-900 tabular-nums truncate">
                    {isDashboardLoading ? (
                      <span className="inline-block h-6 w-16 rounded bg-gray-100 animate-pulse" />
                    ) : (
                      stat.value
                    )}
                  </p>
                  <p className="text-xs font-semibold text-gray-800 mt-0.5">{stat.label}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5 truncate">{stat.hint}</p>
                </div>
              </motion.button>
            );
          })}
        </section>

        {/* Horizontal App Quick Shortcuts */}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-0.5">
          {[
            { label: 'All Orders', icon: FiPackage, to: '/delivery/orders' },
            { label: 'To Pickup', icon: FiClock, to: '/delivery/orders?tab=to-pickup' },
            { label: 'Returns', icon: FiRefreshCw, to: '/delivery/orders?tab=pickups' },
            { label: 'Earnings & COD', icon: FiTrendingUp, to: '/delivery/earnings' },
            { label: 'Profile', icon: FiUser, to: '/delivery/profile' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => navigate(item.to)}
              className="h-10 px-3.5 rounded-xl bg-white border border-gray-200/90 hover:border-gray-900 text-xs font-semibold text-gray-800 inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 transition-colors"
            >
              <item.icon className="w-3.5 h-3.5 text-gray-500" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Active Dispatch Queue */}
        <section className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900">Active Dispatch Queue</h2>
              <p className="text-xs text-gray-500">Tap an order to view stops, call contacts, or verify OTP</p>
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
                className="text-xs sm:text-sm font-semibold text-primary-700 hover:underline inline-flex items-center gap-1"
              >
                <span>View all</span>
                <FiArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {isDashboardLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((item) => (
                <div key={item} className="border border-gray-200 rounded-2xl p-4 space-y-2.5 animate-pulse">
                  <div className="h-4 w-36 bg-gray-200 rounded" />
                  <div className="h-10 w-full bg-gray-100 rounded-xl" />
                  <div className="h-10 w-full bg-gray-100 rounded-xl" />
                </div>
              ))}
            </div>
          ) : displayOrders.length === 0 ? (
            <div className="text-center py-10 px-4">
              <div className="w-12 h-12 rounded-2xl bg-[#F4F3F0] text-gray-400 flex items-center justify-center mx-auto mb-3">
                <FiPackage className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-gray-800">No active dispatches yet</p>
              <p className="text-xs text-gray-500 mt-1 max-w-xs mx-auto">
                Keep shift status on Available to receive incoming seller pickups and customer deliveries.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayOrders.map((order, index) => {
                const isCod = String(order.paymentMethod || '').toLowerCase() === 'cod';
                const statusMeta = getOrderStatusMeta(order.status);
                const dropMapUrl = buildMapsSearchUrl(order.address);
                return (
                  <motion.div
                    key={order.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.03 }}
                    onClick={() => navigate(`/delivery/orders/${order.id}`)}
                    className="border border-gray-200/90 hover:border-gray-900/40 rounded-2xl p-3.5 sm:p-4 transition-colors cursor-pointer bg-[#FAFAF8]/60 hover:bg-white space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-bold text-gray-900">#{order.id}</span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border tabular-nums ${
                              isCod
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {isCod ? `COD · Collect ${formatPrice(order.amount)}` : 'Prepaid'}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-gray-800 mt-1">
                          {order.customer}
                        </p>
                      </div>
                      <span className={`stamp ${statusMeta.badgeClass} flex-shrink-0`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    {/* Visual 2-Stop Route Timeline */}
                    <div className="relative pl-5 space-y-2.5 text-xs sm:text-[13px]">
                      <span className="absolute left-[6.5px] top-2 bottom-2 w-px bg-gray-200" aria-hidden />
                      {order.pickupContacts?.[0]?.vendorName && (
                        <div className="relative flex items-start gap-2">
                          <span
                            className="absolute -left-5 top-1 w-3.5 h-3.5 rounded-full bg-orange-100 border-2 border-orange-600"
                            aria-hidden
                          />
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-orange-700 block">
                              1. Seller Pickup
                            </span>
                            <span className="font-semibold text-gray-900 truncate block">
                              {order.pickupContacts[0].vendorName}
                            </span>
                          </div>
                        </div>
                      )}
                      <div className="relative flex items-start gap-2">
                        <span
                          className="absolute -left-5 top-1 w-3.5 h-3.5 rounded-full bg-emerald-100 border-2 border-emerald-600"
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                            {order.pickupContacts?.[0]?.vendorName ? '2. Customer Drop' : 'Customer Drop'}
                          </span>
                          <span className="text-gray-700 line-clamp-2 flex items-start gap-1">
                            <FiMapPin className="w-3.5 h-3.5 text-gray-400 mt-0.5 flex-shrink-0" />
                            <span>{order.address || 'Address unavailable'}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-gray-200/70 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        {order.phone && (
                          <a
                            href={`tel:${order.phone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="h-8 px-2.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:border-gray-400 font-semibold inline-flex items-center gap-1"
                          >
                            <FiPhone className="w-3 h-3" />
                            <span>Call</span>
                          </a>
                        )}
                        {dropMapUrl && (
                          <a
                            href={dropMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="h-8 px-2.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:border-gray-400 font-semibold inline-flex items-center gap-1"
                          >
                            <FiNavigation className="w-3 h-3" />
                            <span>Map</span>
                          </a>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 font-semibold text-primary-700 ml-auto">
                        <span>{order.itemCount || 0} item{(order.itemCount || 0) !== 1 ? 's' : ''} · Open</span>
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
