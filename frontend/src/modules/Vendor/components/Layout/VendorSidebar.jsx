import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  FiHome,
  FiPackage,
  FiShoppingBag,
  FiBarChart2,
  FiDollarSign,
  FiSettings,
  FiUser,
  FiChevronDown,
  FiX,
  FiMapPin,
  FiMessageCircle,
  FiRefreshCw,
  FiStar,
  FiFileText,
  FiTag,
  FiBell,
  FiTruck,
  FiUsers,
  FiMessageSquare,
  FiTrendingUp,
} from "react-icons/fi";
import { useVendorAuthStore } from "../../store/vendorAuthStore";
import vendorMenu from "../../config/vendorMenu.json";

// Icon mapping for menu items
const iconMap = {
  Dashboard: FiHome,
  Products: FiPackage,
  Orders: FiShoppingBag,
  "Return Requests": FiRefreshCw,
  "Product Reviews": FiStar,
  "Pickup Locations": FiMapPin,
  Chat: FiMessageCircle,
  Promotions: FiTag,
  Campaigns: FiTag,
  Notifications: FiBell,
  "Delivery Charges": FiTruck,
  "Delivery Boys": FiUsers,
  Customers: FiUsers,
  "Support Tickets": FiMessageSquare,
  "Inventory Reports": FiBarChart2,
  "Performance & Analytics": FiTrendingUp,
  Earnings: FiDollarSign,
  Settings: FiSettings,
  Profile: FiUser,
};

// Helper function to convert child name to route path
const getChildRoute = (parentRoute, childName) => {
  const routeMap = {
    "/vendor/products": {
      "Manage Products": "/vendor/products/manage-products",
      "Add Product": "/vendor/products/add-product",
    },
    "/vendor/orders": {
      "All Orders": "/vendor/orders/all-orders",
      "Order Tracking": "/vendor/orders/order-tracking",
    },
    "/vendor/earnings": {
      Overview: "/vendor/earnings/overview",
      "Earnings History": "/vendor/earnings/commission-history",
      Payouts: "/vendor/earnings/settlement-history",
    },
    "/vendor/settings": {
      "Store Settings": "/vendor/settings/store",
      "Payment Settings": "/vendor/settings/payment",
      "Shipping Settings": "/vendor/settings/shipping",
    },
  };

  return routeMap[parentRoute]?.[childName] || parentRoute;
};

const VendorSidebar = ({ isOpen, onClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const [expandedItems, setExpandedItems] = useState({});
  const [isMobile, setIsMobile] = useState(false);

  // Check if mobile on mount and resize
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Auto-close sidebar on mobile when route changes
  useEffect(() => {
    if (window.innerWidth < 1024) {
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Auto-expand menu items when their route is active
  useEffect(() => {
    const activeItem = vendorMenu.find((item) => {
      if (item.route === "/vendor/dashboard") {
        return location.pathname === "/vendor/dashboard";
      }
      const isChildRoute =
        location.pathname.startsWith(item.route) &&
        location.pathname !== item.route;
      return isChildRoute;
    });
    if (activeItem && activeItem.children && activeItem.children.length > 0) {
      setExpandedItems((prev) => {
        if (prev[activeItem.title]) {
          return prev;
        }
        return {
          [activeItem.title]: true,
        };
      });
    }
  }, [location.pathname]);

  // Check if a menu item is active
  const isActive = (route) => {
    if (route === "/vendor/dashboard") {
      return location.pathname === "/vendor/dashboard";
    }
    return location.pathname.startsWith(route);
  };

  // Toggle expanded state for menu items with children
  const toggleExpand = (title, closeOthers = true) => {
    setExpandedItems((prev) => {
      if (closeOthers) {
        return {
          [title]: !prev[title],
        };
      } else {
        return {
          ...prev,
          [title]: !prev[title],
        };
      }
    });
  };

  // Handle menu item click
  const handleMenuItemClick = (route, parentTitle = null) => {
    if (parentTitle) {
      setExpandedItems((prev) => {
        return {
          [parentTitle]: true,
        };
      });
    }
    navigate(route);
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  // Render menu item
  const renderMenuItem = (item) => {
    const Icon = iconMap[item.title] || FiPackage;
    const hasChildren = item.children && item.children.length > 0;
    const isExpanded = expandedItems[item.title];
    const active = isActive(item.route);

    return (
      <div key={item.route} className="mb-0.5">
        {/* Main Menu Item */}
        <button
          type="button"
          data-active={active && !hasChildren}
          className={`nav-row ${active && hasChildren ? "text-gray-900 font-medium" : ""}`}
          onClick={() => {
            if (hasChildren) {
              toggleExpand(item.title, true);
            } else {
              handleMenuItemClick(item.route);
            }
          }}>
          <Icon
            className={`text-[17px] flex-shrink-0 ${active ? "text-primary-700" : "text-gray-500"}`}
          />
          <span className="flex-1 truncate text-left">{item.title}</span>
          {hasChildren && (
            <motion.div
              animate={{ rotate: isExpanded ? 180 : 0 }}
              transition={{ duration: 0.2 }}>
              <FiChevronDown className="text-gray-400 text-sm" aria-hidden />
            </motion.div>
          )}
        </button>

        {/* Children Items */}
        <AnimatePresence>
          {hasChildren && isExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden">
              <div className="ml-[21px] my-0.5 pl-3 border-l border-gray-200 space-y-0.5">
                {item.children.map((child, index) => {
                  const childRoute = getChildRoute(item.route, child);
                  const isChildActive =
                    location.pathname === childRoute ||
                    (childRoute !== item.route &&
                      location.pathname.startsWith(childRoute));

                  return (
                    <button
                      type="button"
                      key={index}
                      onClick={() => handleMenuItemClick(childRoute, item.title)}
                      data-active={isChildActive}
                      className="nav-row h-8 text-[13px]">
                      {child}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  // Sidebar content
  const sidebarContent = (
    <div className="h-full w-full flex flex-col bg-gray-50 border-r border-gray-200">
      {/* Header Section */}
      <div className="h-16 px-4 flex items-center border-b border-gray-200">
        {/* Header with Close Button and Vendor Info */}
        <div className="flex items-center justify-between gap-3">
          {/* Vendor User Info */}
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="w-9 h-9 bg-primary-600 rounded-lg flex items-center justify-center flex-shrink-0 text-white text-sm font-semibold">
              {(vendor?.storeName || vendor?.name || "V").charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-gray-900 text-sm truncate">
                {vendor?.storeName || vendor?.name || "Vendor Store"}
              </h2>
              <p className="text-xs text-gray-500 truncate">
                {vendor?.email || "vendor@example.com"}
              </p>
            </div>
          </div>

          {/* Close Button - Mobile Only */}
          <button
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center hover:bg-gray-100 rounded-lg transition-colors flex-shrink-0 lg:hidden"
            aria-label="Close sidebar">
            <FiX className="text-lg text-gray-600" />
          </button>
        </div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 scrollbar-admin">
        {vendorMenu.map((item) => renderMenuItem(item))}
      </nav>
    </div>
  );

  return (
    <>
      {/* Mobile: Overlay Backdrop */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-gray-950/40 z-[9998] lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar - Mobile Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ duration: 0.25, ease: [0.05, 0.7, 0.1, 1] }}
            className="fixed left-0 top-0 bottom-0 w-72 max-w-[85vw] z-[10000] lg:hidden shadow-2xl">
            {sidebarContent}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar - Desktop Fixed */}
      <div className="hidden lg:flex fixed left-0 top-0 bottom-0 w-64 z-20">
        {sidebarContent}
      </div>
    </>
  );
};

export default VendorSidebar;
