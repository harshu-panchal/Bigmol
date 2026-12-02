import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { 
  FiDollarSign, 
  FiTrendingUp, 
  FiClock, 
  FiChevronLeft, 
  FiCalendar, 
  FiPieChart,
  FiActivity,
  FiCheckCircle
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import PageTransition from '../../../shared/components/PageTransition';
import { formatPrice } from '../../../shared/utils/helpers';
import { useDeliveryAuthStore } from '../store/deliveryStore';

const Earnings = () => {
  const navigate = useNavigate();
  const { earnings, fetchEarnings } = useDeliveryAuthStore();
  const [period, setPeriod] = useState('today');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setIsLoading(true);
      await fetchEarnings(period);
      setIsLoading(false);
    };
    load();
  }, [period, fetchEarnings]);

  const weeklyTarget = 50;
  const totalDeliveries = Number(earnings.totalDeliveries || 0);
  const goalPercent = Math.min(100, Math.round((totalDeliveries / weeklyTarget) * 100));

  const statCards = [
    { 
      label: 'Deliveries', 
      value: totalDeliveries, 
      icon: FiActivity, 
      color: 'text-primary-600', 
      bg: 'bg-primary-50' 
    },
    { 
      label: 'Earnings', 
      value: formatPrice(earnings.totalEarnings), 
      icon: FiDollarSign, 
      color: 'text-emerald-600', 
      bg: 'bg-emerald-50' 
    },
    { 
      label: 'Pending Cash', 
      value: formatPrice(earnings.pendingCash), 
      icon: FiClock, 
      color: 'text-amber-600', 
      bg: 'bg-amber-50' 
    },
    { 
      label: 'Settled', 
      value: formatPrice(earnings.settledCash), 
      icon: FiCheckCircle, 
      color: 'text-purple-600', 
      bg: 'bg-purple-50' 
    },
  ];

  return (
    <PageTransition>
      <div className="px-4 py-6 space-y-5 max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="p-2 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl transition-colors"
              aria-label="Go back"
            >
              <FiChevronLeft className="text-xl text-gray-700" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Earnings & COD</h1>
              <p className="text-xs text-gray-500">Track delivery payouts and cash settlements</p>
            </div>
          </div>
        </div>

        {/* Period Selector Tabs */}
        <div className="flex p-1 bg-white border border-gray-200/90 rounded-2xl">
          {[
            ['today', 'Today'],
            ['week', 'This Week'],
            ['month', 'This Month'],
            ['all', 'All Time'],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setPeriod(key)}
              className={`flex-1 py-2.5 px-2 text-xs sm:text-sm font-semibold rounded-xl transition-all ${
                period === key ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Main Stats Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {statCards.map((card, idx) => (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05 }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200/90 flex flex-col justify-between h-full"
            >
              <div className={`${card.bg} ${card.color} w-10 h-10 rounded-xl flex items-center justify-center mb-3`}>
                <card.icon className="text-lg" />
              </div>
              <div>
                <p className="text-gray-500 text-xs font-medium mb-1">{card.label}</p>
                <p className="text-xl font-bold text-gray-900 tabular-nums">
                  {isLoading ? '...' : card.value}
                </p>
              </div>
            </motion.div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Performance Goal Card */}
          <div className="bg-gray-900 rounded-2xl p-6 text-white flex flex-col justify-between h-full">
            <div>
              <div className="flex items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className="bg-white/15 p-2 rounded-xl">
                    <FiTrendingUp className="text-xl" />
                  </div>
                  <h3 className="font-bold text-base">Delivery Milestone</h3>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/15 tabular-nums">
                  {totalDeliveries} / {weeklyTarget}
                </span>
              </div>
              <p className="text-gray-300 text-sm leading-relaxed mb-5">
                Your earnings are calculated per completed delivery. Cash collected on COD orders must be settled with the store/admin.
              </p>
            </div>
            <div>
              <div className="h-2.5 w-full bg-white/15 rounded-full overflow-hidden">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${goalPercent}%` }}
                  className="h-full bg-emerald-400 rounded-full"
                />
              </div>
              <div className="flex justify-between mt-3 text-xs text-gray-300 font-medium tabular-nums">
                <span>Target: {weeklyTarget} Deliveries</span>
                <span>{goalPercent}% Achieved</span>
              </div>
            </div>
          </div>

          {/* Payment Guidelines */}
          <div className="bg-white rounded-2xl p-5 border border-gray-200/90 space-y-3 h-full">
            <h3 className="text-base font-bold text-gray-900">Payment & Settlement Guidelines</h3>
            <div className="space-y-2.5">
              {[
                { icon: FiPieChart, text: 'Delivery fee is credited for every OTP-verified delivery.' },
                { icon: FiDollarSign, text: 'Collect exact COD cash before completing the delivery OTP.' },
                { icon: FiCalendar, text: 'Pending COD cash settlements are reconciled weekly.' }
              ].map((item, idx) => (
                <div key={idx} className="flex items-center gap-3 p-3 bg-[#F7F6F3] rounded-xl border border-gray-200/70">
                  <div className="bg-white p-2 rounded-lg text-primary-600 border border-gray-200/80 flex-shrink-0">
                    <item.icon className="text-sm" />
                  </div>
                  <p className="text-xs sm:text-sm text-gray-700 font-medium">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};

export default Earnings;
