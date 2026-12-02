import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FiEye, FiArrowUpRight, FiCopy, FiCheck, FiShoppingBag } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { formatCurrency, formatDateTime } from '../../utils/adminHelpers';

const STATUS_BADGES = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  processing: 'bg-sky-50 text-sky-700 border-sky-200',
  shipped: 'bg-purple-50 text-purple-700 border-purple-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

const RecentOrders = ({ orders = [], onViewOrder }) => {
  const navigate = useNavigate();
  const [copiedId, setCopiedId] = useState(null);

  const handleCopy = (e, id) => {
    e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success('Order ID copied');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getInitials = (name = 'Customer') => {
    return name
      .split(' ')
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  };

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 border border-gray-200/90 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-gray-900">
              Recent Transactions
            </h3>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Latest incoming purchases and orders
            </p>
          </div>
          <button
            onClick={() => navigate('/admin/orders')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline"
          >
            <span>All Orders</span>
            <FiArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <FiShoppingBag className="w-10 h-10 mb-2 opacity-50" />
            <p className="text-sm font-medium">No recent orders found.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.slice(0, 5).map((order, index) => {
              const orderId = order.orderId || order.id || order._id;
              const customerName = order.userId?.name || order.customer?.name || order.shippingAddress?.name || 'Customer';
              const orderDate = order.createdAt || order.date;
              const itemCount = Array.isArray(order.items)
                ? order.items.length
                : typeof order.items === 'number'
                ? order.items
                : 1;
              const status = order.status || 'pending';
              const badgeClass = STATUS_BADGES[status] || 'bg-gray-50 text-gray-700 border-gray-200';

              return (
                <motion.div
                  key={order._id || order.id || index}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  onClick={() => onViewOrder ? onViewOrder(order) : navigate(`/admin/orders/${order._id || orderId}`)}
                  className="group flex items-center justify-between p-3.5 rounded-xl bg-gray-50/80 hover:bg-gray-100/90 border border-gray-100 transition-all duration-150 cursor-pointer"
                >
                  {/* Left: Customer Avatar & Order ID */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-primary-100 text-primary-700 font-bold text-xs flex items-center justify-center flex-shrink-0 border border-primary-200/50">
                      {getInitials(customerName)}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs sm:text-sm text-gray-900 truncate">
                          {orderId}
                        </span>
                        <button
                          onClick={(e) => handleCopy(e, orderId)}
                          title="Copy Order ID"
                          className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-gray-600 transition-opacity"
                        >
                          {copiedId === orderId ? (
                            <FiCheck className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <FiCopy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-gray-500 mt-0.5 truncate">
                        <span className="font-medium truncate">{customerName}</span>
                        <span>•</span>
                        <span className="truncate">{itemCount} items</span>
                        <span>•</span>
                        <span className="truncate">{formatDateTime(orderDate)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Total Amount, Status Badge & Action */}
                  <div className="flex items-center gap-3 flex-shrink-0 ml-3">
                    <div className="text-right">
                      <p className="text-xs sm:text-sm font-extrabold text-gray-900">
                        {formatCurrency(order.total || 0)}
                      </p>
                      <span
                        className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border mt-0.5 ${badgeClass}`}
                      >
                        {status}
                      </span>
                    </div>

                    <div className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-400 group-hover:text-primary-600 group-hover:border-primary-300 transition-colors">
                      <FiEye className="w-4 h-4" />
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-gray-100 mt-4 text-center">
        <button
          onClick={() => navigate('/admin/orders')}
          className="text-xs font-semibold text-primary-600 hover:underline"
        >
          View order management feed →
        </button>
      </div>
    </div>
  );
};

export default RecentOrders;
