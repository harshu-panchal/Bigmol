import { useState, useEffect } from "react";
import { Outlet, useNavigate, useLocation, Link } from "react-router-dom";
import { FiLogOut, FiTruck, FiPackage, FiHome, FiUser, FiMenu, FiBell, FiTrendingUp, FiX } from "react-icons/fi";
import { useDeliveryAuthStore } from "../../store/deliveryStore";
import { useDeliveryNotificationStore } from "../../store/deliveryNotificationStore";
import { motion, AnimatePresence } from "framer-motion";
import toast from "react-hot-toast";
import DeliveryBottomNav from "./DeliveryBottomNav";
import { appLogo } from "../../../../data/logos";

const DeliveryLayout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { deliveryBoy, logout } = useDeliveryAuthStore();
  const { unreadCount, fetchNotifications } = useDeliveryNotificationStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);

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
    toast.success("Logged out successfully");
    navigate("/delivery/login");
  };

  const menuItems = [
    { icon: FiHome, label: "Dashboard", path: "/delivery/dashboard" },
    { icon: FiPackage, label: "Orders", path: "/delivery/orders" },
    { icon: FiTrendingUp, label: "Earnings", path: "/delivery/earnings" },
    { icon: FiBell, label: "Notifications", path: "/delivery/notifications" },
    { icon: FiUser, label: "Profile", path: "/delivery/profile" },
  ];

  const getStatusColor = (status) => {
    switch (status) {
      case "available":
        return "bg-emerald-500";
      case "busy":
        return "bg-amber-500";
      case "offline":
      default:
        return "bg-gray-400";
    }
  };

  const getStatusBadgeClasses = (status) => {
    switch (status) {
      case "available":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "busy":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "offline":
      default:
        return "bg-gray-100 text-gray-600 border-gray-200";
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F3]">
      {/* Header: natural scroll on mobile (< md), fixed top bar on desktop (>= md) */}
      <header
        className="relative md:fixed md:top-0 md:left-0 md:right-0 z-50 bg-white border-b border-gray-200/90"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between px-4 h-14 md:h-16 gap-3">
          {/* Left: Hamburger + Brand */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-xl hover:bg-gray-100 text-gray-700"
              aria-label="Open menu">
              <FiMenu className="text-xl" />
            </button>
            <Link
              to="/delivery/dashboard"
              className="flex items-center gap-2.5 flex-shrink-0">
              {appLogo.src ? (
                <img
                  src={appLogo.src}
                  alt={appLogo.alt}
                  className="h-5 sm:h-6 w-auto object-contain origin-left"
                  onError={(e) => {
                    e.target.style.display = "none";
                    const parent = e.target.parentElement;
                    if (parent && !parent.querySelector(".logo-text-fallback")) {
                      const fallback = document.createElement("span");
                      fallback.className = "logo-text-fallback text-primary-600 font-bold text-sm sm:text-lg";
                      fallback.textContent = "LOGO";
                      parent.appendChild(fallback);
                    }
                  }}
                />
              ) : (
                <span className="logo-text-fallback text-primary-600 font-bold text-sm sm:text-lg">
                  LOGO
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-100 text-xs font-semibold">
                <FiTruck className="text-xs" />
                Delivery
              </span>
            </Link>
          </div>

          {/* Center/Right: Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                location.pathname === item.path ||
                (item.path === "/delivery/orders" && location.pathname.startsWith("/delivery/orders/"));
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`relative flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-primary-50 text-primary-700 font-semibold"
                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                  }`}>
                  <Icon className="text-base" />
                  <span>{item.label}</span>
                  {item.path === "/delivery/notifications" && unreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Status Pill + Desktop Logout */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              to="/delivery/dashboard"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold capitalize ${getStatusBadgeClasses(
                deliveryBoy?.status
              )}`}>
              <span className={`w-2 h-2 rounded-full ${getStatusColor(deliveryBoy?.status)}`} />
              <span>{deliveryBoy?.status || "offline"}</span>
            </Link>
            <button
              onClick={handleLogout}
              title="Logout"
              className="hidden md:inline-flex items-center justify-center p-2 rounded-xl text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors"
              aria-label="Logout">
              <FiLogOut className="text-lg" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 bg-black/50 z-40"
            />
            <motion.div
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", damping: 26, stiffness: 220 }}
              className="fixed left-0 top-0 bottom-0 w-72 bg-white border-r border-gray-200 z-50 flex flex-col">
              {/* Sidebar Header */}
              <div className="p-4 border-b border-gray-200">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 gradient-green rounded-2xl flex items-center justify-center flex-shrink-0">
                      <FiTruck className="text-white text-lg" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-semibold text-gray-900 truncate">
                        {deliveryBoy?.name || "Delivery Partner"}
                      </h2>
                      <p className="text-xs text-gray-500 truncate">
                        {deliveryBoy?.email}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setSidebarOpen(false)}
                    className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                    aria-label="Close menu">
                    <FiX className="text-lg" />
                  </button>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold capitalize ${getStatusBadgeClasses(
                    deliveryBoy?.status
                  )}`}>
                  <span className={`w-2 h-2 rounded-full ${getStatusColor(deliveryBoy?.status)}`} />
                  {deliveryBoy?.status || "offline"}
                </span>
              </div>

              {/* Navigation Menu */}
              <nav className="p-2.5 flex-1 overflow-y-auto space-y-1">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    location.pathname === item.path ||
                    (item.path === "/delivery/orders" && location.pathname.startsWith("/delivery/orders/"));
                  return (
                    <button
                      key={item.path}
                      onClick={() => {
                        navigate(item.path);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                        isActive
                          ? "bg-primary-50 text-primary-700 font-semibold"
                          : "text-gray-700 hover:bg-gray-100 font-medium"
                      }`}>
                      <Icon className="text-lg" />
                      <span>{item.label}</span>
                      {item.path === "/delivery/notifications" && unreadCount > 0 && (
                        <span className="ml-auto min-w-[20px] px-1.5 py-0.5 rounded-full bg-red-500 text-white text-xs font-semibold text-center">
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Logout Button */}
              <div className="p-3 border-t border-gray-200 mt-auto">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors">
                  <FiLogOut className="text-lg" />
                  <span>Logout</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto md:pt-16 pb-[calc(76px+env(safe-area-inset-bottom,0px))] md:pb-10">
        <Outlet />
      </main>

      {/* Bottom Navigation */}
      <DeliveryBottomNav />
    </div>
  );
};

export default DeliveryLayout;
