import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FiDollarSign,
  FiTrendingUp,
  FiClock,
  FiChevronLeft,
  FiCalendar,
  FiPieChart,
  FiActivity,
  FiCheckCircle,
  FiRefreshCw,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import { useRealtimeStream } from '../../../shared/utils/realtime';
import { useDeliveryAuthStore } from '../store/deliveryStore';

const PERIODS = [
  ['today', 'Today'],
  ['week', 'Week'],
  ['month', 'Month'],
  ['all', 'All Time'],
];

const Earnings = () => {
  const navigate = useNavigate();
  const { earnings, fetchEarnings } = useDeliveryAuthStore();
  const [period, setPeriod] = useState('today');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      await fetchEarnings(period);
      if (active) setIsLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, [period, fetchEarnings]);

  useRealtimeStream(
    'delivery',
    () => {
      fetchEarnings(period);
    },
    { enabled: true, events: ['order:update', 'cash:update'] }
  );

  const weeklyTarget = 50;
  const totalDeliveries = Number(earnings?.totalDeliveries || 0);
  const goalPercent = Math.min(100, Math.round((totalDeliveries / weeklyTarget) * 100));
  const pendingCash = Number(earnings?.pendingCash || 0);

  const statCards = [
    {
      label: 'Deliveries',
      value: totalDeliveries,
      icon: FiActivity,
      color: 'text-primary-600',
      bg: 'bg-primary-50',
    },
    {
      label: 'Payout Earned',
      value: formatPrice(earnings?.totalEarnings || 0),
      icon: FiDollarSign,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
    {
      label: 'COD in Hand',
      value: formatPrice(pendingCash),
      icon: FiClock,
      color: 'text-amber-700',
      bg: 'bg-amber-50',
    },
    {
      label: 'Settled Cash',
      value: formatPrice(earnings?.settledCash || 0),
      icon: FiCheckCircle,
      color: 'text-orange-600',
      bg: 'bg-orange-50',
    },
  ];

  return (
    <PageTransition>
      <div className="px-3.5 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-5 max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-10 h-10 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors"
              aria-label="Go back"
            >
              <FiChevronLeft className="text-xl text-gray-700" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-gray-900 truncate">Earnings &amp; COD</h1>
              <p className="text-xs text-gray-500 truncate">Delivery payouts and cash reconciliation</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              fetchEarnings(period).finally(() => setIsLoading(false));
            }}
            aria-label="Refresh earnings"
            className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center flex-shrink-0"
          >
            <FiRefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Period Tabs */}
        <div className="grid grid-cols-4 gap-1 p-1 bg-white border border-gray-200/90 rounded-2xl">
          {PERIODS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`h-10 px-2 text-xs sm:text-sm font-semibold rounded-xl transition-colors ${
                period === key ? 'bg-primary-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Wallet Hero Summary */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden bg-gradient-to-br from-white via-[#F6F8FE] to-[#E8EEFC] border border-primary-200/80 rounded-3xl p-5 sm:p-6 text-gray-900 space-y-4 shadow-[0_10px_28px_-14px_rgba(48,73,194,0.2)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-primary-600/10 blur-2xl"
          />

          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-primary-700 font-semibold">
                {PERIODS.find(([k]) => k === period)?.[1]} Net Payout
              </p>
              <p className="text-3xl sm:text-4xl font-bold text-gray-900 tabular-nums mt-1">
                {isLoading ? '...' : formatPrice(earnings?.totalEarnings || 0)}
              </p>
            </div>
            {pendingCash > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold tabular-nums">
                <FiClock className="w-3.5 h-3.5" />
                <span>COD due: {formatPrice(pendingCash)}</span>
              </span>
            )}
          </div>

          <div className="relative pt-3 border-t border-primary-200/60">
            <div className="flex items-center justify-between text-xs text-gray-600 mb-2 tabular-nums">
              <span>Target: {weeklyTarget} Deliveries</span>
              <span className="font-semibold text-primary-800">
                {totalDeliveries} / {weeklyTarget} ({goalPercent}%)
              </span>
            </div>
            <div className="h-2.5 w-full bg-primary-100 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${goalPercent}%` }}
                className="h-full bg-gradient-to-r from-primary-600 to-emerald-500 rounded-full"
              />
            </div>
          </div>
        </motion.div>

        {/* 2x2 Metrics Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          {statCards.map((card, idx) => (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="bg-white p-4 rounded-2xl border border-gray-200/90 flex flex-col justify-between h-full"
            >
              <div className={`${card.bg} ${card.color} w-9 h-9 rounded-xl flex items-center justify-center mb-2.5`}>
                <card.icon className="text-base" />
              </div>
              <div>
                <p className="text-gray-500 text-xs font-medium mb-1">{card.label}</p>
                <p className="text-lg sm:text-xl font-bold text-gray-900 tabular-nums truncate">
                  {isLoading ? '...' : card.value}
                </p>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Settlement Guidelines */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 space-y-3">
          <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
            <FiTrendingUp className="text-primary-600" />
            <span>Payment &amp; Settlement Rules</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              {
                icon: FiPieChart,
                title: 'Per-Delivery Credit',
                text: 'Delivery fees are added immediately after customer OTP verification.',
              },
              {
                icon: FiDollarSign,
                title: 'COD Cash Custody',
                text: 'Count exact cash collected before tapping Complete Delivery.',
              },
              {
                icon: FiCalendar,
                title: 'Admin Reconciliation',
                text: 'Pending COD cash is settled weekly or during hub handovers.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 p-3 bg-[#F4F3F0] rounded-xl border border-gray-200/70"
              >
                <div className="bg-white p-2 rounded-lg text-primary-600 border border-gray-200/80 flex-shrink-0">
                  <item.icon className="text-sm" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900">{item.title}</p>
                  <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{item.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageTransition>
  );
};

export default Earnings;
