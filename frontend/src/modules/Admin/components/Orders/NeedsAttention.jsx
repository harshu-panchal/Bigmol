import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiAlertCircle, FiCheckCircle, FiChevronRight } from 'react-icons/fi';
import { getOrdersNeedingAttention } from '../../services/adminService';
import { formatCurrency, formatDateTime } from '../../utils/adminHelpers';
import { useRealtimeStream } from '../../../../shared/utils/realtime';

/**
 * Operator inbox: orders that are stuck somewhere in the flow
 * (seller not accepting, no rider, stuck in transit, refunds to settle, unpaid).
 */
const NeedsAttention = () => {
  const navigate = useNavigate();
  const [queues, setQueues] = useState([]);
  const [open, setOpen] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAttentionQueues = useCallback(async ({ initial = false } = {}) => {
    try {
      const res = await getOrdersNeedingAttention();
      const list = res?.data?.queues || [];
      setQueues(list);
      if (initial) {
        setOpen(list.find((q) => q.count > 0 && q.key !== 'awaiting_payment')?.key || null);
      }
    } catch {
      if (initial) setQueues([]);
    } finally {
      if (initial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAttentionQueues({ initial: true });
  }, [loadAttentionQueues]);

  useRealtimeStream(
    'admin',
    () => {
      loadAttentionQueues({ initial: false });
    },
    { enabled: true, events: ['order:update', 'return:update'] },
  );

  if (loading) return null;
  const actionable = queues.filter((q) => q.key !== 'awaiting_payment');
  const total = actionable.reduce((n, q) => n + q.count, 0);
  const active = queues.find((q) => q.key === open);

  return (
    <section className="bg-white rounded-xl border border-gray-200 shadow-sm">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-200">
        <h2 className="font-semibold text-gray-900 flex items-center gap-2">
          {total > 0 ? <FiAlertCircle className="text-amber-600" /> : <FiCheckCircle className="text-green-600" />}
          Needs attention
        </h2>
        <span className="text-sm text-gray-500">{total > 0 ? `${total} order${total === 1 ? '' : 's'}` : 'All clear'}</span>
      </div>

      <div className="flex flex-wrap gap-2 px-4 py-3">
        {queues.map((q) => (
          <button
            key={q.key}
            type="button"
            onClick={() => setOpen(open === q.key ? null : q.key)}
            className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${
              open === q.key
                ? 'bg-gray-900 text-white border-gray-900'
                : q.count > 0 && q.key !== 'awaiting_payment'
                  ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {q.label} <span className="font-semibold tabular-nums">{q.count}</span>
          </button>
        ))}
      </div>

      {active && (
        <div className="border-t border-gray-200">
          <p className="px-4 pt-3 text-xs text-gray-500">{active.hint}</p>
          {active.orders.length === 0 ? (
            <p className="px-4 py-4 text-sm text-gray-500">Nothing here.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {active.orders.map((o) => (
                <li key={o._id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/orders/${o.orderId}`)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-gray-50"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-800">{o.orderId}</p>
                      <p className="text-xs text-gray-500 truncate">
                        {o.shippingAddress?.name || 'Customer'} · {(o.vendorItems || []).map((v) => v.vendorName).filter(Boolean).join(', ') || 'Seller'} · {formatDateTime(o.createdAt)}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-gray-800 tabular-nums">{formatCurrency(o.total)}</span>
                    <FiChevronRight className="text-gray-400" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {active.count > active.orders.length && (
            <p className="px-4 py-2 text-xs text-gray-500">Showing the oldest {active.orders.length} of {active.count}.</p>
          )}
        </div>
      )}
    </section>
  );
};

export default NeedsAttention;
