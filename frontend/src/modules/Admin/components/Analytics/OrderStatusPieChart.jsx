import { useMemo } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { FiCheckCircle, FiClock, FiTruck, FiXCircle, FiPackage } from 'react-icons/fi';

const STATUS_CONFIG = {
  pending: {
    label: 'Pending',
    color: '#f59e0b',
    bg: 'bg-amber-500',
    lightBg: 'bg-amber-50 text-amber-700 border-amber-200/80',
    icon: FiClock,
  },
  processing: {
    label: 'Processing',
    color: '#0284c7',
    bg: 'bg-sky-600',
    lightBg: 'bg-sky-50 text-sky-700 border-sky-200/80',
    icon: FiPackage,
  },
  shipped: {
    label: 'Shipped',
    color: '#8b5cf6',
    bg: 'bg-purple-500',
    lightBg: 'bg-purple-50 text-purple-700 border-purple-200/80',
    icon: FiTruck,
  },
  delivered: {
    label: 'Delivered',
    color: '#10b981',
    bg: 'bg-emerald-500',
    lightBg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    icon: FiCheckCircle,
  },
  cancelled: {
    label: 'Cancelled',
    color: '#ef4444',
    bg: 'bg-rose-500',
    lightBg: 'bg-rose-50 text-rose-700 border-rose-200/80',
    icon: FiXCircle,
  },
  returned: {
    label: 'Returned',
    color: '#f97316',
    bg: 'bg-orange-500',
    lightBg: 'bg-orange-50 text-orange-700 border-orange-200/80',
    icon: FiClock,
  },
};

const OrderStatusPieChart = ({ data = [] }) => {
  const { chartData, totalOrders } = useMemo(() => {
    if (!Array.isArray(data) || data.length === 0) {
      return { chartData: [], totalOrders: 0 };
    }
    let total = 0;
    const formatted = data
      .filter((item) => Number(item.count || 0) > 0)
      .map((item) => {
        const count = Number(item.count || 0);
        total += count;
        const config = STATUS_CONFIG[item.status] || {
          label: String(item.status || 'Other'),
          color: '#6b7280',
          bg: 'bg-gray-500',
          lightBg: 'bg-gray-50 text-gray-700 border-gray-200',
          icon: FiPackage,
        };
        return {
          name: config.label,
          statusKey: item.status,
          value: count,
          color: config.color,
          bg: config.bg,
          lightBg: config.lightBg,
          icon: config.icon,
        };
      });
    return { chartData: formatted, totalOrders: total };
  }, [data]);

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const item = payload[0].payload;
      const pct = totalOrders > 0 ? ((item.value / totalOrders) * 100).toFixed(1) : 0;
      return (
        <div className="bg-white p-3 rounded-xl shadow-xl border border-gray-200 text-xs">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
            <span className="font-semibold text-gray-900">{item.name}</span>
          </div>
          <p className="text-gray-600">
            <span className="font-bold text-gray-900">{item.value}</span> orders ({pct}%)
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-200/90 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-gray-900">
              Order Fulfillment Health
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Live status distribution across all processed orders
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">
            {totalOrders} Total
          </span>
        </div>

        {totalOrders === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <FiPackage className="w-10 h-10 mb-2 opacity-50" />
            <p className="text-sm font-medium">No order data available yet.</p>
          </div>
        ) : (
          <div className="relative w-full h-[220px] flex items-center justify-center">
            {/* Center Total Counter */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-black tracking-tight text-gray-900">
                {totalOrders}
              </span>
              <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                Orders
              </span>
            </div>

            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={68}
                  outerRadius={92}
                  paddingAngle={3}
                  dataKey="value"
                  strokeWidth={0}
                  animationDuration={800}
                >
                  {chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Status Breakdown Legend Grid */}
      {chartData.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-4 border-t border-gray-100 mt-2">
          {chartData.map((item) => {
            const pct = totalOrders > 0 ? Math.round((item.value / totalOrders) * 100) : 0;
            return (
              <div
                key={item.name}
                className="flex items-center justify-between p-2 rounded-lg bg-gray-50 border border-gray-100 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-gray-700 font-medium truncate">
                    {item.name}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0 ml-1">
                  <span className="font-bold text-gray-900">{item.value}</span>
                  <span className="text-[10px] text-gray-400">({pct}%)</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default OrderStatusPieChart;
