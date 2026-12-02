import { useEffect, useMemo, useState } from "react";
import { FiBell, FiCheck, FiInbox, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import PageTransition from "../../../shared/components/PageTransition";
import { useDeliveryNotificationStore } from "../store/deliveryNotificationStore";

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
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

  const [tab, setTab] = useState("all"); // 'all' | 'unread'
  const [sortBy, setSortBy] = useState("newest"); // 'newest' | 'oldest' | 'unread'

  useEffect(() => {
    fetchNotifications(1);
  }, [fetchNotifications]);

  const visibleNotifications = useMemo(() => {
    let list = tab === "unread" ? notifications.filter((n) => !n.isRead) : notifications;
    const copy = [...list];
    const ts = (n) => new Date(n?.createdAt || 0).getTime() || 0;
    if (sortBy === "oldest") {
      copy.sort((a, b) => ts(a) - ts(b));
    } else if (sortBy === "unread") {
      copy.sort((a, b) => Number(Boolean(a?.isRead)) - Number(Boolean(b?.isRead)) || ts(b) - ts(a));
    } else {
      copy.sort((a, b) => ts(b) - ts(a));
    }
    return copy;
  }, [notifications, tab, sortBy]);

  const handleNotificationClick = (notification) => {
    if (notification?._id && !notification.isRead) markAsRead(notification._id);
    const data = notification?.data || {};
    const orderId = String(data?.orderId || "").trim();
    if (orderId) {
      navigate(`/delivery/orders/${orderId}`);
    }
  };

  return (
    <PageTransition>
      <div className="px-4 py-5 sm:py-6 space-y-5 max-w-4xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Alerts &amp; Updates</h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5 tabular-nums">
              {notifications.length} total · {unreadCount} unread dispatch notices
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchNotifications(1)}
              className="h-9 px-3 rounded-xl bg-white border border-gray-200 text-gray-700 text-xs font-semibold hover:bg-gray-50 inline-flex items-center gap-1.5"
              type="button"
            >
              <FiRefreshCw className={isLoading ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
            {unreadCount > 0 && (
              <button
                onClick={markAllAsRead}
                className="h-9 px-3.5 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800"
                type="button"
              >
                Mark all read
              </button>
            )}
          </div>
        </div>

        {/* Underline Tabs + Sort Control */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200/90">
          <div className="flex items-center gap-6">
            {[
              ["all", "All", notifications.length],
              ["unread", "Unread", unreadCount || 0],
            ].map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 pb-3 border-b-2 text-[13.5px] whitespace-nowrap transition-colors -mb-px ${
                  tab === key
                    ? "border-gray-900 text-gray-900 font-semibold"
                    : "border-transparent text-gray-500 hover:text-gray-900 font-medium"
                }`}
              >
                <span>{label}</span>
                <span className={`text-xs tabular-nums ${tab === key ? "text-gray-900" : "text-gray-400"}`}>
                  ({count})
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pb-2.5">
            <label htmlFor="delivery-notif-sort" className="text-xs font-medium text-gray-500">
              Sort by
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

        {isLoading && notifications.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-gray-200 text-sm text-gray-600">
            Loading alerts...
          </div>
        ) : visibleNotifications.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center border border-gray-200">
            <FiInbox className="mx-auto mb-3 text-4xl text-gray-300" />
            <p className="text-gray-800 font-semibold text-sm">
              {tab === "unread" ? "No unread alerts" : "No notifications yet"}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              New delivery assignments and dispatch updates will appear here.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200/90 divide-y divide-gray-100 overflow-hidden">
            {visibleNotifications.map((notification, idx) => (
              <div
                key={notification?._id || `${idx}-${notification?.createdAt || ""}`}
                onClick={() => handleNotificationClick(notification)}
                className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                  !notification?.isRead ? "bg-amber-50/35" : "bg-white hover:bg-gray-50/70"
                } ${notification?.data?.orderId ? "cursor-pointer" : ""}`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${
                      !notification?.isRead ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    <FiBell className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {!notification?.isRead && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          New
                        </span>
                      )}
                      <span className="text-[11px] text-gray-500 ml-auto tabular-nums">
                        {formatDateTime(notification?.createdAt)}
                      </span>
                    </div>
                    <h3 className={`mt-0.5 text-sm break-words ${notification?.isRead ? "text-gray-800 font-medium" : "text-gray-900 font-semibold"}`}>
                      {notification?.title || "Notification"}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-gray-600 mt-0.5 break-words leading-relaxed">
                      {notification?.message || "-"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!notification?.isRead && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        markAsRead(notification?._id);
                      }}
                      className="w-8 h-8 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 flex items-center justify-center"
                      title="Mark as read"
                      type="button"
                    >
                      <FiCheck className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removeNotification(notification?._id);
                    }}
                    className="w-8 h-8 rounded-lg bg-white border border-gray-200 text-gray-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 flex items-center justify-center"
                    title="Delete notification"
                    type="button"
                  >
                    <FiTrash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {hasMore && notifications.length > 0 && (
          <div className="pt-1 flex justify-center">
            <button
              onClick={() => fetchNotifications(Number(page || 1) + 1)}
              disabled={isLoading}
              className="h-10 px-5 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-gray-800 text-xs font-semibold disabled:opacity-50"
              type="button"
            >
              {isLoading ? "Loading..." : "Load older alerts"}
            </button>
          </div>
        )}
      </div>
    </PageTransition>
  );
};

export default DeliveryNotifications;
