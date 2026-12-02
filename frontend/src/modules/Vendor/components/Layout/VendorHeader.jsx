import { useEffect, useState } from "react";
import { FiMenu, FiBell, FiLogOut, FiShoppingBag } from "react-icons/fi";
import { useLocation, useNavigate } from "react-router-dom";
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import { useVendorNotificationStore } from "../../store/vendorNotificationStore";
import toast from "react-hot-toast";
import Button from "../../../Admin/components/Button";
import { ThemeToggle } from "../../../../shared/theme/panelTheme";
import VendorNotificationWindow from "./VendorNotificationWindow";

const VendorHeader = ({ onMenuClick }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { vendor, logout } = useVendorAuthStore();
  const { unreadCount, fetchNotifications } = useVendorNotificationStore();
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    fetchNotifications(1, false);
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchNotifications(1, true);
    }, 60000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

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
    return pageNames[path] || path.charAt(0).toUpperCase() + path.slice(1);
  };

  const pageName = getPageName(location.pathname);
  const storeName = vendor?.storeName || vendor?.name || "Vendor Store";

  return (
    <header
      className="bg-white border-b border-gray-200 relative lg:fixed lg:top-0 lg:left-64 lg:right-0 lg:bg-white/95 lg:backdrop-blur-sm z-30"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
      }}>
      <div className="h-16 flex items-center justify-between gap-3 px-4 lg:px-8">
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

        {/* Right: Notifications & Logout */}
        <div className="flex items-center gap-1 flex-shrink-0">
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
    </header>
  );
};

export default VendorHeader;
