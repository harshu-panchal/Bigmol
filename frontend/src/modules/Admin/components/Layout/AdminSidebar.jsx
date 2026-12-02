import { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  FiHome,
  FiShoppingBag,
  FiRotateCcw,
  FiPackage,
  FiGrid,
  FiTag,
  FiUsers,
  FiTruck,
  FiPercent,
  FiBell,
  FiMessageCircle,
  FiFileText,
  FiBarChart2,
  FiSettings,
  FiShield,
  FiChevronDown,
  FiX,
  FiLogOut,
  FiZap,
} from "react-icons/fi";
import { Store } from "lucide-react";
import { useAdminAuthStore } from "../../store/adminStore";
import adminMenu from "../../config/adminMenu.json";
import toast from "react-hot-toast";

// Icon mapping for menu items
const iconMap = {
  Dashboard: FiHome,
  Orders: FiShoppingBag,
  "Return Requests": FiRotateCcw,
  Products: FiPackage,
  Categories: FiGrid,
  Brands: FiTag,
  Customers: FiUsers,
  "Delivery Management": FiTruck,
  Vendors: Store,
  Promotions: FiPercent,
  Notifications: FiBell,
  "Support Desk": FiMessageCircle,
  Reports: FiFileText,
  "Analytics & Finance": FiBarChart2,
  Settings: FiSettings,
  Policies: FiShield,
};

// Logical menu groupings for superior information architecture
const MENU_SECTIONS = [
  {
    category: "Main",
    items: ["Dashboard"],
  },
  {
    category: "Commerce & Catalog",
    items: [
      "Orders",
      "Return Requests",
      "Products",
      "Categories",
      "Brands",
      "Vendors",
      "Delivery Management",
    ],
  },
  {
    category: "Marketing & Relations",
    items: ["Promotions", "Customers", "Support Desk", "Notifications"],
  },
  {
    category: "Intelligence & Config",
    items: ["Reports", "Analytics & Finance", "Settings", "Policies"],
  },
];

// Helper function to convert child name to route path
const getChildRoute = (parentRoute, childName) => {
  const routeMap = {
    "/admin/orders": {
      "All Orders": "/admin/orders/all-orders",
      "Order Tracking": "/admin/orders/order-tracking",
    },
    "/admin/products": {
      "Manage Products": "/admin/products/manage-products",
      "Add Product": "/admin/products/add-product",
      "Tax & Pricing": "/admin/products/tax-pricing",
      "Product Ratings": "/admin/products/product-ratings",
    },
    "/admin/categories": {
      "Manage Categories": "/admin/categories/manage-categories",
      "Category Order": "/admin/categories/category-order",
    },
    "/admin/brands": {
      "Manage Brands": "/admin/brands/manage-brands",
    },
    "/admin/customers": {
      "View Customers": "/admin/customers/view-customers",
      Addresses: "/admin/customers/addresses",
      Transactions: "/admin/customers/transactions",
    },
    "/admin/delivery": {
      "Delivery Boys": "/admin/delivery/delivery-boys",
      "Cash Collection": "/admin/delivery/cash-collection",
      "Assign Delivery": "/admin/delivery/assign-delivery",
    },
    "/admin/vendors": {
      "Manage Vendors": "/admin/vendors/manage-vendors",
      "Pending Approvals": "/admin/vendors/pending-approvals",
      "Commission Rates": "/admin/vendors/commission-rates",
      "Seller Payouts": "/admin/vendors/payouts",
      "Vendor Analytics": "/admin/vendors/vendor-analytics",
    },
    "/admin/promotions": {
      "Campaigns & Sales": "/admin/promotions/campaigns",
      "Free Delivery": "/admin/promotions/delivery",
      "Banners & Sliders": "/admin/promotions/banners",
      "Promo Codes": "/admin/promotions/coupons",
    },
    "/admin/notifications": {
      "All Notifications": "/admin/notifications",
      "Push Notifications": "/admin/notifications/push-notifications",
      "Custom Messages": "/admin/notifications/custom-messages",
    },
    "/admin/support": {
      "Live Chat": "/admin/support/live-chat",
      "Ticket Types": "/admin/support/ticket-types",
      Tickets: "/admin/support/tickets",
    },
    "/admin/reports": {
      "Sales Report": "/admin/reports/sales-report",
      "Inventory Report": "/admin/reports/inventory-report",
      "Shipping Report": "/admin/reports/shipping-report",
    },
    "/admin/finance": {
      "Revenue Overview": "/admin/finance/revenue-overview",
      "Profit & Loss": "/admin/finance/profit-loss",
      "Order Trends": "/admin/finance/order-trends",
      "Payment Breakdown": "/admin/finance/payment-breakdown",
      "Tax Reports": "/admin/finance/tax-reports",
      "Refund Reports": "/admin/finance/refund-reports",
    },
    "/admin/settings": {
      General: "/admin/settings/general",
      "Payment & Shipping": "/admin/settings/payment-shipping",
      Orders: "/admin/settings/orders-customers",
      "Products & Inventory": "/admin/settings/products-inventory",
      "Content & Features": "/admin/settings/content-features",
      "Emails, Alerts & SEO": "/admin/settings/notifications-seo",
    },
    "/admin/policies": {
      "Privacy Policy": "/admin/policies/privacy-policy",
      "Refund Policy": "/admin/policies/refund-policy",
      "Terms & Conditions": "/admin/policies/terms-conditions",
    },
  };

  return routeMap[parentRoute]?.[childName] || parentRoute;
};

const AdminSidebar = ({ isOpen, onClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { admin, logout } = useAdminAuthStore();
  const [expandedItems, setExpandedItems] = useState({});

  // Auto-close sidebar on mobile when route changes
  useEffect(() => {
    if (window.innerWidth < 1024) {
      onClose();
    }
  }, [location.pathname]);

  // Helper to check if location matches child or any legacy alias
  const isChildMatchingLocation = (parentRoute, childName, pathname) => {
    const childRoute = getChildRoute(parentRoute, childName);
    if (
      pathname === childRoute ||
      (childRoute !== parentRoute && pathname.startsWith(childRoute))
    ) {
      return true;
    }
    if (
      childName === "Campaigns & Sales" &&
      (pathname.startsWith("/admin/campaigns") || pathname === "/admin/promotions")
    )
      return true;
    if (
      childName === "Free Delivery" &&
      (pathname.startsWith("/admin/promotions/delivery") ||
        pathname.startsWith("/admin/promotions/free-shipping"))
    )
      return true;
    if (
      childName === "Banners & Sliders" &&
      (pathname.startsWith("/admin/offers") || pathname.startsWith("/admin/banners"))
    )
      return true;
    if (childName === "Promo Codes" && pathname.startsWith("/admin/promocodes"))
      return true;
    return false;
  };

  // Auto-expand menu items when their child route is active
  useEffect(() => {
    const activeItem = adminMenu.find((item) => {
      if (item.route === "/admin/dashboard") {
        return location.pathname === "/admin/dashboard";
      }
      const isDirectChild =
        location.pathname.startsWith(item.route) &&
        location.pathname !== item.route;
      const isChildMatch =
        item.children &&
        item.children.length > 0 &&
        item.children.some((child) =>
          isChildMatchingLocation(item.route, child, location.pathname)
        );
      return isDirectChild || isChildMatch;
    });

    if (activeItem && activeItem.children && activeItem.children.length > 0) {
      setExpandedItems((prev) => ({
        ...prev,
        [activeItem.title]: true,
      }));
    }
  }, [location.pathname]);

  // Check if a menu item is active
  const isActive = (item) => {
    if (item.route === "/admin/dashboard") {
      return location.pathname === "/admin/dashboard";
    }
    if (location.pathname.startsWith(item.route)) {
      return true;
    }
    if (item.children && item.children.length > 0) {
      return item.children.some((child) =>
        isChildMatchingLocation(item.route, child, location.pathname)
      );
    }
    return false;
  };

  // Toggle expanded state for menu items with children
  const toggleExpand = (title) => {
    setExpandedItems((prev) => ({
      ...prev,
      [title]: !prev[title],
    }));
  };

  const handleMenuItemClick = (route, parentTitle = null) => {
    if (parentTitle) {
      setExpandedItems((prev) => ({
        ...prev,
        [parentTitle]: true,
      }));
    }
    navigate(route);
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  const handleLogout = () => {
    logout();
    toast.success("Signed out successfully");
    navigate("/admin/login");
  };

  // Map adminMenu items by title for section grouping
  const menuByTitle = useMemo(() => {
    const map = {};
    adminMenu.forEach((item) => {
      map[item.title] = item;
    });
    return map;
  }, []);

  // Render individual menu item
  const renderMenuItem = (item) => {
    if (!item) return null;
    const Icon = iconMap[item.title] || FiPackage;
    const hasChildren = item.children && item.children.length > 0;
    const isExpanded = !!expandedItems[item.title];
    const active = isActive(item);

    return (
      <div key={item.route} className="mb-1">
        {/* Parent Row Button */}
        <button
          type="button"
          onClick={() => {
            if (hasChildren) {
              toggleExpand(item.title);
            } else {
              handleMenuItemClick(item.route);
            }
          }}
          className={`group flex items-center justify-between w-full h-9 px-3 rounded-xl text-xs font-semibold transition-all duration-150 ${
            active && !hasChildren
              ? "bg-primary-600 text-white shadow-sm"
              : active && hasChildren
              ? "bg-primary-50/80 text-primary-900 border border-primary-200/50"
              : "text-gray-600 hover:text-gray-900 hover:bg-gray-100/80"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon
              className={`text-base flex-shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                active && !hasChildren
                  ? "text-white"
                  : active && hasChildren
                  ? "text-primary-600"
                  : "text-gray-500 group-hover:text-gray-800"
              }`}
            />
            <span className="truncate">{item.title}</span>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {item.title === "Support Desk" && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                Live
              </span>
            )}
            {item.title === "Promotions" && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                %
              </span>
            )}
            {hasChildren && (
              <motion.div
                animate={{ rotate: isExpanded ? 180 : 0 }}
                transition={{ duration: 0.15 }}
                className="text-gray-400 group-hover:text-gray-600"
              >
                <FiChevronDown className="w-3.5 h-3.5" />
              </motion.div>
            )}
          </div>
        </button>

        {/* Children Submenu Dropdown */}
        <AnimatePresence>
          {hasChildren && isExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden"
            >
              <div className="ml-4 pl-3 my-1 border-l-2 border-gray-200/80 space-y-1">
                {item.children.map((child, index) => {
                  const childRoute = getChildRoute(item.route, child);
                  const isChildActive = isChildMatchingLocation(
                    item.route,
                    child,
                    location.pathname
                  );

                  return (
                    <button
                      type="button"
                      key={index}
                      onClick={() => handleMenuItemClick(childRoute, item.title)}
                      className={`flex items-center justify-between w-full h-8 px-2.5 rounded-lg text-xs font-medium transition-all duration-150 ${
                        isChildActive
                          ? "bg-primary-50 text-primary-700 font-bold border border-primary-200/60 shadow-sm"
                          : "text-gray-600 hover:text-gray-900 hover:bg-gray-100/70"
                      }`}
                    >
                      <span className="truncate">{child}</span>
                      {isChildActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-primary-600 flex-shrink-0" />
                      )}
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

  // Full Sidebar Component Content
  const sidebarContent = (
    <div className="h-full w-full flex flex-col bg-white border-r border-gray-200/90 shadow-sm select-none">
      {/* 1. Header Branding */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-gray-200/80 bg-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 bg-primary-600 text-white rounded-xl flex items-center justify-center font-black text-base shadow-sm flex-shrink-0">
            B
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-extrabold text-gray-900 text-sm tracking-tight truncate">
                BigMol
              </h2>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-gray-100 text-gray-700 border border-gray-200">
                HQ
              </span>
            </div>
            <p className="text-[11px] text-gray-500 font-medium truncate">
              Operations Control
            </p>
          </div>
        </div>

        {/* Mobile Close Button */}
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 rounded-lg text-gray-500 hover:text-gray-800 transition-colors lg:hidden"
          aria-label="Close navigation"
        >
          <FiX className="text-lg" />
        </button>
      </div>

      {/* Navigation Menu Sections */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4 scrollbar-admin">
        {MENU_SECTIONS.map((section, idx) => (
          <div key={section.category || idx}>
            <div className="px-2 mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                {section.category}
              </span>
            </div>
            <div className="space-y-0.5">
              {section.items.map((itemTitle) =>
                renderMenuItem(menuByTitle[itemTitle])
              )}
            </div>
          </div>
        ))}
      </nav>

      {/* 4. Footer Account Profile Card */}
      <div className="p-3 border-t border-gray-200/80 bg-gray-50/80">
        <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-gray-200/80 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary-100 text-primary-700 font-bold text-xs flex items-center justify-center flex-shrink-0 border border-primary-200/60">
              {admin?.name ? admin.name[0].toUpperCase() : "A"}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-gray-900 truncate">
                {admin?.name || "Super Admin"}
              </p>
              <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                Active Session
              </span>
            </div>
          </div>

          <button
            onClick={handleLogout}
            title="Sign out of Admin"
            className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors flex-shrink-0"
          >
            <FiLogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-gray-950/40 z-[9998] lg:hidden backdrop-blur-sm"
          />
        )}
      </AnimatePresence>

      {/* Mobile Slide-Out Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ duration: 0.22, ease: [0.05, 0.7, 0.1, 1] }}
            className="fixed left-0 top-0 bottom-0 w-72 max-w-[85vw] z-[10000] lg:hidden shadow-2xl"
          >
            {sidebarContent}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Fixed Sidebar */}
      <div className="hidden lg:flex fixed left-0 top-0 bottom-0 w-64 z-40">
        {sidebarContent}
      </div>
    </>
  );
};

export default AdminSidebar;
