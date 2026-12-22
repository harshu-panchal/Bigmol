import { useCallback, useEffect, useRef, useState } from "react";
import { FiMenu, FiBell, FiLogOut, FiShoppingBag, FiVolume2, FiVolumeX } from "react-icons/fi";
import { useLocation, useNavigate } from "react-router-dom";
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import { useVendorNotificationStore } from "../../store/vendorNotificationStore";
import toast from "react-hot-toast";
import Button from "../../../Admin/components/Button";
import { ThemeToggle } from "../../../../shared/theme/panelTheme";
import { useRealtimeStream } from "../../../../shared/utils/realtime";
import {
  claimOrderAlert,
  emitIncomingOrder,
  getOrderAlertKey,
  isNewVendorOrderNotification,
  isOrderSoundEnabled,
  markOrderAlertSeen,
  playOrderAlertSound,
  setOrderSoundEnabled,
  setupOrderSoundUnlock,
  startOrderAlertLoop,
  stopOrderAlertSound,
  subscribeIncomingOrder,
  subscribeOrderSoundSetting,
} from "../../utils/orderAlertSound";
import VendorNotificationWindow from "./VendorNotificationWindow";
import IncomingOrderPopup from "./IncomingOrderPopup";

const NEW_ORDER_REALTIME_TYPES = new Set(["order_created", "payment_captured"]);

const VendorHeader = ({ onMenuClick }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { vendor, logout } = useVendorAuthStore();
  const { unreadCount, fetchNotifications } = useVendorNotificationStore();
  const [showNotifications, setShowNotifications] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => isOrderSoundEnabled());
  const [incomingQueue, setIncomingQueue] = useState([]);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const seededOrdersRef = useRef(false);

  const enqueueIncomingOrder = useCallback((orderInfo) => {
    const orderKey = String(orderInfo?.orderKey || orderInfo?.orderId || "").trim();
    if (!orderKey) return;
    setIncomingQueue((prev) => {
      if (prev.some((item) => item.orderKey === orderKey)) return prev;
      return [
        ...prev,
        {
          orderKey,
          orderId: String(orderInfo?.orderId || orderKey).trim(),
          summary: String(orderInfo?.summary || "").trim(),
        },
      ];
    });
  }, []);

  const dismissIncomingOrder = useCallback((item) => {
    const key = String(item?.orderKey || item?.orderId || "").trim();
    setIncomingQueue((prev) => prev.filter((entry) => entry.orderKey !== key));
  }, []);

  const triggerNewOrderAlert = useCallback(
    (orderKey, orderId, summary = "") => {
      if (!claimOrderAlert(orderKey)) return;
      emitIncomingOrder({ orderKey, orderId, summary });
    },
    []
  );

  // Listen to claimed incoming orders (from SSE, polling fallback, or foreground FCM).
  useEffect(() => {
    return subscribeIncomingOrder((orderInfo) => {
      enqueueIncomingOrder(orderInfo);
    });
  }, [enqueueIncomingOrder]);

  // Loop the bell continuously while any incoming order popup awaits action.
  useEffect(() => {
    if (incomingQueue.length === 0) {
      stopOrderAlertSound();
      setSoundBlocked(false);
      return undefined;
    }
    if (!soundEnabled) {
      stopOrderAlertSound();
      setSoundBlocked(false);
      return undefined;
    }
    let cancelled = false;
    startOrderAlertLoop().then((res) => {
      if (!cancelled) setSoundBlocked(Boolean(res.blocked));
    });
    return () => {
      cancelled = true;
    };
  }, [incomingQueue.length, soundEnabled]);

  useEffect(() => () => stopOrderAlertSound(), []);

  useEffect(() => setupOrderSoundUnlock(), []);

  useEffect(() => subscribeOrderSoundSetting(setSoundEnabled), []);

  useEffect(() => {
    seededOrdersRef.current = false;
    setIncomingQueue([]);
    stopOrderAlertSound();
  }, [vendor?.id]);

  useEffect(() => {
    let active = true;

    const syncNotifications = async (silent) => {
      await fetchNotifications(1, silent);
      if (!active) return;
      const list = useVendorNotificationStore.getState().notifications || [];
      if (!seededOrdersRef.current) {
        // Seed existing notifications so login/page refresh never rings for old orders.
        for (const n of list) {
          if (isNewVendorOrderNotification(n)) {
            markOrderAlertSeen(getOrderAlertKey(n));
          }
        }
        seededOrdersRef.current = true;
        return;
      }
      for (const n of list) {
        if (isNewVendorOrderNotification(n)) {
          const key = getOrderAlertKey(n);
          triggerNewOrderAlert(key, n.data?.orderId || n.orderId, n.message || "");
        }
      }
    };

    syncNotifications(false);
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      syncNotifications(true);
    }, 60000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [fetchNotifications, triggerNewOrderAlert, vendor?.id]);

  useRealtimeStream(
    "vendor",
    (evt) => {
      if (!NEW_ORDER_REALTIME_TYPES.has(evt?.type)) return;
      if (String(evt?.status || "").toLowerCase() === "cancelled") return;
      const orderKey = getOrderAlertKey(evt);
      triggerNewOrderAlert(orderKey, evt?.orderId);
      fetchNotifications(1, true);
    },
    { enabled: Boolean(vendor?.id), events: ["order:update"] }
  );

  const handleRingBellClick = useCallback(async () => {
    const res = await startOrderAlertLoop({ force: true });
    setSoundBlocked(Boolean(res.blocked));
  }, []);

  const handlePopupAccepted = useCallback(
    (item, resolvedOrderId) => {
      stopOrderAlertSound();
      dismissIncomingOrder(item);
      fetchNotifications(1, true);
      if (resolvedOrderId) {
        navigate(`/vendor/orders/${resolvedOrderId}`);
      }
    },
    [dismissIncomingOrder, fetchNotifications, navigate]
  );

  const handlePopupRejected = useCallback(
    (item) => {
      stopOrderAlertSound();
      dismissIncomingOrder(item);
      fetchNotifications(1, true);
    },
    [dismissIncomingOrder, fetchNotifications]
  );

  const handlePopupLater = useCallback(
    (item) => {
      stopOrderAlertSound();
      dismissIncomingOrder(item);
      toast("Order saved in Pending Orders & Notifications", {
        id: `vendor-order-later:${item?.orderKey || "order"}`,
        duration: 3000,
      });
    },
    [dismissIncomingOrder]
  );

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setOrderSoundEnabled(next);
    if (next) {
      toast(
        (t) => (
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-gray-900">Order bell sound on</span>
            <button
              type="button"
              onClick={() => {
                toast.dismiss(t.id);
                playOrderAlertSound({ force: true });
              }}
              className="rounded-md bg-primary-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary-700"
            >
              Test
            </button>
          </div>
        ),
        { id: "vendor-order-sound-toggle", duration: 4000 }
      );
    } else {
      toast("Order bell sound muted", { id: "vendor-order-sound-toggle", duration: 2500 });
    }
  };

  const handleLogout = () => {
    logout();
    toast.success("Logged out");
    navigate("/vendor/login");
  };

  const toggleNotifications = () => {
    setShowNotifications(!showNotifications);
  };

  // Get page name from pathname
  const getPageName = (pathname) => {
    const path = pathname.split("/").pop() || "dashboard";
    const pageNames = {
      dashboard: "Dashboard",
      products: "Products",
      campaigns: "Campaigns & Promotions",
      promotions: "Campaigns & Promotions",
      orders: "Orders",
      "performance-metrics": "Performance & Analytics",
      earnings: "Earnings",
      settings: "Settings",
      profile: "Profile",
    };
    return pageNames[path] || path
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  };

  const pageName = getPageName(location.pathname);
  const storeName = vendor?.storeName || vendor?.name || "Vendor Store";

  return (
    <header className="bg-white border-b border-gray-200 relative lg:fixed lg:top-0 lg:left-64 lg:right-0 lg:bg-white/95 lg:backdrop-blur-sm z-30">
      <div className="h-14 lg:h-16 flex items-center justify-between gap-3 px-4 lg:px-8">
        {/* Left: Menu Button */}
        <div className="flex items-center gap-2 min-w-0">
          <Button
            onClick={onMenuClick}
            variant="icon"
            className="lg:hidden text-gray-700"
            icon={FiMenu}
            aria-label="Open navigation menu"
          />

          {/* Page Heading - Desktop Only */}
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-gray-900 truncate leading-6">{pageName}</h1>
            <p className="hidden sm:block text-xs text-gray-500 truncate leading-4">{storeName}</p>
          </div>
        </div>

        {/* Right: Sound Toggle, Theme, Notifications & Logout */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <Button
            onClick={handleToggleSound}
            variant="icon"
            className={soundEnabled ? "text-primary-600" : "text-gray-400"}
            icon={soundEnabled ? FiVolume2 : FiVolumeX}
            aria-label={soundEnabled ? "Mute order bell sound" : "Enable order bell sound"}
            aria-pressed={soundEnabled}
            title={soundEnabled ? "Order bell sound on" : "Order bell sound muted"}
          />

          <ThemeToggle />

          {/* Notifications */}
          <div className="relative">
            <Button
              data-notification-button
              onClick={toggleNotifications}
              variant="icon"
              className="text-gray-700"
              icon={FiBell}
              aria-label="Notifications"
            />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] leading-4 text-center font-medium tabular-nums pointer-events-none">{unreadCount > 9 ? "9+" : unreadCount}</span>
            )}

            {/* Notification Window - positioned relative to this container */}
            <VendorNotificationWindow
              isOpen={showNotifications}
              onClose={() => setShowNotifications(false)}
              position="right"
            />
          </div>

          {/* Logout Button */}
          <Button
            onClick={handleLogout}
            variant="ghost"
            icon={FiLogOut}
            size="sm"
            className="text-gray-600 [&>span]:hidden sm:[&>span]:inline">
            Log out
          </Button>
        </div>
      </div>
      <IncomingOrderPopup
        queue={incomingQueue}
        soundBlocked={soundBlocked}
        soundEnabled={soundEnabled}
        onRingBell={handleRingBellClick}
        onToggleSound={handleToggleSound}
        onAccepted={handlePopupAccepted}
        onRejected={handlePopupRejected}
        onLater={handlePopupLater}
      />
    </header>
  );
};

export default VendorHeader;
