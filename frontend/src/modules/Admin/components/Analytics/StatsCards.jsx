import { FiShoppingBag, FiUsers, FiTrendingUp, FiTrendingDown, FiPackage, FiClock } from 'react-icons/fi';
import { IndianRupee, Store } from 'lucide-react';
import { motion } from 'framer-motion';
import { formatCurrency } from '../../utils/adminHelpers';

const StatsCards = ({ stats = {} }) => {
  const {
    totalRevenue = 0,
    totalOrders = 0,
    totalProducts = 0,
    totalCustomers = 0,
    totalVendors = 0,
    pendingOrders = 0,
    revenueChange = 0,
    ordersChange = 0,
    customersChange = 0,
    productsChange = 0,
  } = stats;

  const aov = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

  const cards = [
    {
      id: 'revenue',
      title: 'Total Revenue',
      value: formatCurrency(totalRevenue),
      change: revenueChange,
      changeLabel: 'vs last period',
      subtext: `AOV: ${formatCurrency(aov)}`,
      icon: IndianRupee,
      iconBg: 'bg-indigo-50 text-indigo-600 border border-indigo-100',
      glowGradient: 'from-indigo-500/5 to-transparent',
    },
    {
      id: 'orders',
      title: 'Total Orders',
      value: totalOrders.toLocaleString(),
      change: ordersChange,
      changeLabel: 'vs last period',
      subtext: pendingOrders > 0 ? (
        <span className="inline-flex items-center gap-1.5 text-amber-600 font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
          {pendingOrders} awaiting fulfillment
        </span>
      ) : (
        <span className="text-gray-500">All orders up to date</span>
      ),
      icon: FiShoppingBag,
      iconBg: 'bg-sky-50 text-sky-600 border border-sky-100',
      glowGradient: 'from-sky-500/5 to-transparent',
    },
    {
      id: 'customers',
      title: 'Active Customers',
      value: totalCustomers.toLocaleString(),
      change: customersChange,
      changeLabel: 'vs last period',
      subtext: 'Registered buyers',
      icon: FiUsers,
      iconBg: 'bg-emerald-50 text-emerald-600 border border-emerald-100',
      glowGradient: 'from-emerald-500/5 to-transparent',
    },
    {
      id: 'vendors',
      title: 'Active Sellers',
      value: totalVendors.toLocaleString(),
      change: productsChange,
      changeLabel: 'catalog growth',
      subtext: `${totalProducts.toLocaleString()} live products`,
      icon: Store,
      iconBg: 'bg-amber-50 text-amber-600 border border-amber-100',
      glowGradient: 'from-amber-500/5 to-transparent',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
      {cards.map((card, index) => {
        const Icon = card.icon;
        const hasChange = Number.isFinite(card.change);
        const isPositive = hasChange ? card.change >= 0 : false;
        const isZero = hasChange && card.change === 0;

        return (
          <motion.div
            key={card.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.06, duration: 0.25 }}
            className="group relative bg-white rounded-2xl p-5 sm:p-6 border border-gray-200/90 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col justify-between h-full"
          >
            {/* Soft Ambient Radial Corner Accent */}
            <div
              className={`absolute top-0 right-0 -mr-12 -mt-12 w-32 h-32 bg-gradient-to-br ${card.glowGradient} rounded-full blur-2xl pointer-events-none group-hover:scale-110 transition-transform duration-500`}
            />

            {/* Top row: Label and Icon */}
            <div className="flex items-start justify-between gap-3 mb-3 relative z-10">
              <span className="text-xs sm:text-sm font-semibold text-gray-500 tracking-wider uppercase">
                {card.title}
              </span>
              <div
                className={`p-2.5 rounded-xl ${card.iconBg} flex items-center justify-center flex-shrink-0 shadow-sm transition-transform duration-200 group-hover:scale-105`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </div>

            {/* Main Value Display */}
            <div className="relative z-10 mb-3">
              <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-900">
                {card.value}
              </p>
            </div>

            {/* Footer row: Delta Indicator & Subtext */}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-gray-100 text-xs relative z-10">
              {hasChange && !isZero ? (
                <div
                  className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-md ${
                    isPositive
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                      : 'bg-rose-50 text-rose-700 border border-rose-200/80'
                  }`}
                >
                  {isPositive ? (
                    <FiTrendingUp className="w-3.5 h-3.5" />
                  ) : (
                    <FiTrendingDown className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isPositive ? '+' : ''}
                    {card.change}%
                  </span>
                </div>
              ) : (
                <span className="text-gray-400 font-medium">0% change</span>
              )}

              <div className="text-gray-500 font-medium truncate">
                {card.subtext}
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};

export default StatsCards;
