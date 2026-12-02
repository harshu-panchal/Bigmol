import { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { FiTrendingUp, FiShoppingBag, FiLayers, FiCalendar } from 'react-icons/fi';
import { IndianRupee } from 'lucide-react';
import { formatDate, filterByDateRange, getDateRange, formatCurrency } from '../../utils/adminHelpers';

const PerformanceAnalyticsHub = ({ data = [], period = 'month' }) => {
  const [activeTab, setActiveTab] = useState('revenue'); // 'revenue' | 'orders' | 'combined'

  const filteredData = useMemo(() => {
    const range = getDateRange(period);
    const filtered = filterByDateRange(data, range.start, range.end);
    return filtered.map((item) => ({
      ...item,
      dateLabel: formatDate(item.date, { month: 'short', day: 'numeric' }),
    }));
  }, [data, period]);

  // Compute summary stats for the active filtered dataset
  const metrics = useMemo(() => {
    if (!filteredData.length) {
      return { totalRevenue: 0, totalOrders: 0, peakRevenue: 0, avgRevenue: 0, peakDate: 'N/A' };
    }
    let totalRev = 0;
    let totalOrd = 0;
    let peakRev = 0;
    let peakDate = '';

    filteredData.forEach((d) => {
      totalRev += Number(d.revenue || 0);
      totalOrd += Number(d.orders || 0);
      if (Number(d.revenue || 0) > peakRev) {
        peakRev = Number(d.revenue || 0);
        peakDate = d.dateLabel || d.bucket;
      }
    });

    const avgRev = Math.round(totalRev / filteredData.length);
    return {
      totalRevenue: totalRev,
      totalOrders: totalOrd,
      peakRevenue: peakRev,
      avgRevenue: avgRev,
      peakDate: peakDate || 'N/A',
    };
  }, [filteredData]);

  // Glassmorphic Custom Tooltip
  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white p-3.5 rounded-xl shadow-xl border border-gray-200 text-xs sm:text-sm min-w-[160px]">
          <p className="font-semibold text-gray-900 mb-2 border-b border-gray-100 pb-1 flex items-center gap-1.5">
            <FiCalendar className="text-gray-400" />
            <span>{label}</span>
          </p>
          <div className="space-y-1.5">
            {payload.map((entry, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-gray-500">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: entry.color }}
                  />
                  {entry.name}:
                </span>
                <span className="font-bold text-gray-900">
                  {entry.name.includes('Revenue') || entry.name.includes('₹')
                    ? formatCurrency(entry.value)
                    : `${entry.value} orders`}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-200/90 shadow-sm">
      {/* Header with Title and Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-gray-900">
              Performance Trends
            </h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 font-semibold border border-primary-200/50">
              Live Flow
            </span>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Visual breakdown of sales velocity and checkout volume over time
          </p>
        </div>

        {/* View Mode Pills */}
        <div className="flex items-center bg-gray-100 p-1 rounded-xl self-start sm:self-auto border border-gray-200/60">
          <button
            onClick={() => setActiveTab('revenue')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 ${
              activeTab === 'revenue'
                ? 'bg-white text-indigo-600 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Revenue</span>
          </button>

          <button
            onClick={() => setActiveTab('orders')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 ${
              activeTab === 'orders'
                ? 'bg-white text-sky-600 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FiShoppingBag className="w-3.5 h-3.5" />
            <span>Orders</span>
          </button>

          <button
            onClick={() => setActiveTab('combined')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 ${
              activeTab === 'combined'
                ? 'bg-white text-purple-600 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FiLayers className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Comparison</span>
          </button>
        </div>
      </div>

      {/* KPI Highlight Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 bg-gray-50 rounded-xl border border-gray-100 mb-6 text-xs sm:text-sm">
        <div>
          <span className="text-gray-500 block text-[11px] uppercase font-medium">
            Selected Revenue
          </span>
          <span className="text-sm sm:text-base font-bold text-gray-900">
            {formatCurrency(metrics.totalRevenue)}
          </span>
        </div>

        <div>
          <span className="text-gray-500 block text-[11px] uppercase font-medium">
            Volume Sold
          </span>
          <span className="text-sm sm:text-base font-bold text-gray-900">
            {metrics.totalOrders} orders
          </span>
        </div>

        <div>
          <span className="text-gray-500 block text-[11px] uppercase font-medium">
            Period Peak
          </span>
          <span className="text-sm sm:text-base font-bold text-indigo-600">
            {formatCurrency(metrics.peakRevenue)}
          </span>
          {metrics.peakDate !== 'N/A' && (
            <span className="text-[10px] text-gray-400 block font-normal">on {metrics.peakDate}</span>
          )}
        </div>

        <div>
          <span className="text-gray-500 block text-[11px] uppercase font-medium">
            Pacing Average
          </span>
          <span className="text-sm sm:text-base font-bold text-gray-900">
            {formatCurrency(metrics.avgRevenue)} / interval
          </span>
        </div>
      </div>

      {/* Main Chart Area */}
      <div className="w-full h-[280px] sm:h-[320px]">
        {filteredData.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400">
            <FiCalendar className="w-8 h-8 mb-2 opacity-50" />
            <p className="text-sm font-medium">No sales recorded for this timeframe yet.</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {activeTab === 'revenue' ? (
              <AreaChart data={filteredData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="hubRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => (val >= 1000 ? `₹${(val / 1000).toFixed(0)}k` : `₹${val}`)}
                  width={55}
                />
                <Tooltip content={<CustomTooltip />} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue"
                  stroke="#6366f1"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#hubRevenueGrad)"
                />
              </AreaChart>
            ) : activeTab === 'orders' ? (
              <BarChart data={filteredData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                  width={40}
                />
                <Tooltip content={<CustomTooltip />} />
                <Bar
                  dataKey="orders"
                  name="Orders"
                  fill="#0ea5e9"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={40}
                />
              </BarChart>
            ) : (
              <ComposedChart data={filteredData} margin={{ top: 10, right: 15, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="compRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  yAxisId="left"
                  stroke="#8b5cf6"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val) => (val >= 1000 ? `₹${(val / 1000).toFixed(0)}k` : `₹${val}`)}
                  width={55}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#0ea5e9"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                  width={30}
                />
                <Tooltip content={<CustomTooltip />} />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue (₹)"
                  stroke="#8b5cf6"
                  strokeWidth={2}
                  fill="url(#compRevenueGrad)"
                />
                <Bar
                  yAxisId="right"
                  dataKey="orders"
                  name="Orders"
                  fill="#0ea5e9"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  opacity={0.85}
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

export default PerformanceAnalyticsHub;
