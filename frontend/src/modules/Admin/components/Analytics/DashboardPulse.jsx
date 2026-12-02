import { useNavigate } from 'react-router-dom';
import {
  FiAlertCircle,
  FiArrowRight,
  FiPlusCircle,
  FiMessageSquare,
  FiPercent,
  FiTruck,
  FiDollarSign,
  FiFileText,
  FiZap,
} from 'react-icons/fi';

const DashboardPulse = ({ pendingOrders = 0, totalVendors = 0 }) => {
  const navigate = useNavigate();

  const quickActions = [
    {
      label: 'Add Product',
      icon: FiPlusCircle,
      route: '/admin/products',
      color: 'hover:text-indigo-600 hover:border-indigo-200',
    },
    {
      label: 'Live Support',
      icon: FiMessageSquare,
      route: '/admin/support/live-chat',
      color: 'hover:text-sky-600 hover:border-sky-200',
    },
    {
      label: 'Promotions',
      icon: FiPercent,
      route: '/admin/promotions/campaigns',
      color: 'hover:text-purple-600 hover:border-purple-200',
    },
    {
      label: 'Free Delivery',
      icon: FiTruck,
      route: '/admin/promotions/delivery',
      color: 'hover:text-emerald-600 hover:border-emerald-200',
    },
    {
      label: 'Seller Payouts',
      icon: FiDollarSign,
      route: '/admin/vendors/payouts',
      color: 'hover:text-amber-600 hover:border-amber-200',
    },
    {
      label: 'Sales Reports',
      icon: FiFileText,
      route: '/admin/reports/sales',
      color: 'hover:text-rose-600 hover:border-rose-200',
    },
  ];

  return (
    <div className="space-y-3">
      {/* Pending Orders Attention Alert (Only if pendingOrders > 0) */}
      {pendingOrders > 0 && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
              <FiAlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-gray-900">
                Fulfillment Attention Required
              </h4>
              <p className="text-xs text-amber-900/80">
                You have <strong className="font-bold underline">{pendingOrders} new order{pendingOrders > 1 ? 's' : ''}</strong> waiting to be reviewed and dispatched by vendors.
              </p>
            </div>
          </div>

          <button
            onClick={() => navigate('/admin/orders?status=pending')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-sm flex-shrink-0 self-start sm:self-auto"
          >
            <span>Review Pending Orders</span>
            <FiArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quick Access Action Pills Bar */}
      <div className="bg-white rounded-2xl p-3 sm:p-4 border border-gray-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-gray-700 flex-shrink-0">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <FiZap className="w-3.5 h-3.5 text-primary-600" />
          <span>Quick Actions</span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide py-0.5">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                onClick={() => navigate(action.route)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-200/80 text-xs font-semibold text-gray-700 hover:bg-white hover:shadow-sm transition-all duration-150 flex-shrink-0 ${action.color}`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default DashboardPulse;
