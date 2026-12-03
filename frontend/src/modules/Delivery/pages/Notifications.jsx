import { useEffect, useMemo, useState } from 'react';
import { FiBell, FiCheck, FiChevronRight, FiInbox, FiRefreshCw, FiTrash2 } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import PageTransition from '../../../shared/components/PageTransition';
import { useRealtimeStream } from '../../../shared/utils/realtime';
import { useDeliveryNotificationStore } from '../store/deliveryNotificationStore';

const formatDateTime = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const DeliveryNotifications = () => {
  const navigate = useNavigate();
  const {
    notifications,
    unreadCount,
    isLoading,
    page,
    hasMore,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
    removeNotification,
  } = useDeliveryNotificationStore();

  const [tab, setTab] = useState('all'); // 'all' | 'unread'
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'unread'

  useEffect(() => {
    fetchNotifications(1);
  }, [fetchNotifications]);

  useRealtimeStream(
    'delivery',
    () => {
      fetchNotifications(1, true);
    },
    { enabled: true, events: ['order:update', 'return:update', 'cash:update'] }
  );

  const visibleNotifications = useMemo(() => {
    const list = tab === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;
    const copy = [...list];
    const ts = (n) => new Date(n?.createdAt || 0).getTime() || 0;
    if (sortBy === 'oldest') {
      copy.sort((a, b) => ts(a) - ts(b));
    } else if (sortBy === 'unread') {
      copy.sort((a, b) => Number(Boolean(a?.isRead)) - Number(Boolean(b?.isRead)) || ts(b) - ts(a));
    } else {
      copy.sort((a, b) => ts(b) - ts(a));
    }
    return copy;
  }, [notifications, tab, sortBy]);

  const handleNotificationClick = (notification) => {
    if (notification?._id && !notification.isRead) markAsRead(notification._id);
    const data = notification?.data || {};
    const orderId = String(data?.orderId || '').trim();
    if (orderId) {
      navigate(`/delivery/orders/${orderId}`);
    }
  };

  return (
    <PageTransition>
      <div className="px-3.5 sm:px-4 py-4 sm:py-6 space-y-4 max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Alerts &amp; Dispatches</h1>
            <p className="text-xs text-gray-500 mt-0.5 tabular-nums">
              {notifications.length} loaded · {unreadCount} unread notices
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchNotifications(1)}
              className="h-9 px-3 rounded-xl bg-white border border-gray-200 text-gray-700 text-xs font-semibold hover:bg-gray-50 inline-flex items-center gap-1.5"
            >
              <FiRefreshCw className={isLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="h-9 px-3.5 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800"
              >
                Mark all read
              </button>
            )}
          </div>
        </div>

        {/* Sticky Filter & Sort Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white p-2 rounded-2xl border border-gray-200/90">
          <div className="grid grid-cols-2 gap-1 bg-[#F4F3F0] p-1 rounded-xl flex-1 sm:flex-none sm:w-56">
            {[
              ['all', 'All', notifications.length],
              ['unread', 'Unread', unreadCount || 0],
            ].map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                  tab === key ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <span>{label}</span>
                <span className="tabular-nums opacity-80">({count})</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="delivery-notif-sort" className="text-xs font-medium text-gray-500 hidden xs:inline">
              Sort
            </label>
            <select
              id="delivery-notif-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-800 focus:border-gray-900 focus:outline-none"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="unread">Unread first</option>
            </select>
          </div>
        </div>

        {/* Alerts Feed */}
        {isLoading && notifications.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((item) => (
              <div key={item} className="bg-white rounded-2xl p-4 border border-gray-200 animate-pulse space-y-2">
                <div className="h-4 w-40 bg-gray-200 rounded" />
                <div className="h-3 w-full bg-gray-100 rounded" />
              </div>
            ))}
          </div>
        ) : visibleNotifications.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center border border-gray-200">
            <FiInbox className="mx-auto mb-3 text-4xl text-gray-300" />
            <p className="text-gray-800 font-semibold text-sm">
              {tab === 'unread' ? 'All caught up' : 'No alerts yet'}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              New order requests, return pickups, and cash settlement notices appear here live.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleNotifications.map((notification, idx) => {
              const hasOrderLink = Boolean(notification?.data?.orderId);
              const unread = !notification?.isRead;
              return (
                <div
                  key={notification?._id || `${idx}-${notification?.createdAt || ''}`}
                  onClick={() => handleNotificationClick(notification)}
                  className={`rounded-2xl border p-3.5 sm:p-4 flex items-start justify-between gap-3 transition-colors ${
                    unread
                      ? 'bg-amber-50/50 border-amber-200'
                      : 'bg-white border-gray-200/90 hover:border-gray-300'
                  } ${hasOrderLink ? 'cursor-pointer' : ''}`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        unread ? 'bg-gray-900 text-white' : 'bg-[#F4F3F0] text-gray-500'
                      }`}
                    >
                      <FiBell className="w-4 h-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        {unread ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            <span>Unread</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-gray-400">Read</span>
                        )}
                        <span className="text-[11px] text-gray-500 tabular-nums">
                          {formatDateTime(notification?.createdAt)}
                        </span>
                      </div>

                      <h3
                        className={`mt-1 text-sm break-words ${
                          unread ? 'text-gray-900 font-bold' : 'text-gray-800 font-semibold'
                        }`}
                      >
                        {notification?.title || 'Dispatch Alert'}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-gray-600 mt-0.5 break-words leading-relaxed">
                        {notification?.message || '-'}
                      </p>

                      {hasOrderLink && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 mt-2">
                          <span>Open Order #{notification.data.orderId}</span>
                          <FiChevronRight className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-1.5 flex-shrink-0">
                    {unread && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          markAsRead(notification?._id);
                        }}
                        className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center"
                        title="Mark as read"
                        aria-label="Mark as read"
                      >
                        <FiCheck className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeNotification(notification?._id);
                      }}
                      className="w-9 h-9 rounded-xl bg-white border border-gray-200 text-gray-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 flex items-center justify-center"
                      title="Delete notification"
                      aria-label="Delete notification"
                    >
                      <FiTrash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {hasMore && notifications.length > 0 && (
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => fetchNotifications(Number(page || 1) + 1)}
              disabled={isLoading}
              className="h-10 px-5 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-gray-800 text-xs font-semibold disabled:opacity-50"
            >
              {isLoading ? 'Loading...' : 'Load older alerts'}
            </button>
          </div>
        )}
      </div>
    </PageTransition>
  );
};

export default DeliveryNotifications;
