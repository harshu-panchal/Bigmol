import { useState } from 'react';
import { FiMenu, FiBell, FiLogOut } from 'react-icons/fi';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuthStore } from '../../store/adminStore';
import { useNotificationStore } from '../../store/notificationStore';
import { useEffect } from 'react';
import toast from 'react-hot-toast';
import Button from '../Button';
import { ThemeToggle } from '../../../../shared/theme/panelTheme';
import NotificationWindow from './NotificationWindow';
import { appLogo } from '../../../../data/logos';

const AdminHeader = ({ onMenuClick }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAdminAuthStore();
  const { notifications, unreadCount, fetchNotifications } = useNotificationStore();
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    fetchNotifications(1, false);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchNotifications(1, true);
    }, 60000); // Silent background poll
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const handleLogout = () => {
    logout();
    toast.success('Logged out');
    navigate('/admin/login');
  };

  const toggleNotifications = () => {
    setShowNotifications(!showNotifications);
  };

  // Get page name from pathname
  const getPageName = (pathname) => {
    if (pathname.includes('/promotions/delivery') || pathname.includes('/promotions/free-shipping')) {
      return 'Free Delivery Campaigns';
    }
    const path = pathname.split('/').pop() || 'dashboard';
    const pageNames = {
      dashboard: 'Dashboard',
      products: 'Products',
      categories: 'Categories',
      brands: 'Brands',
      orders: 'Orders',
      customers: 'Customers',
      inventory: 'Inventory',
      promotions: 'Promotions',
      campaigns: 'Campaigns & Sales',
      banners: 'Banners & Sliders',
      coupons: 'Promo Codes',
      promocodes: 'Promo Codes',
      delivery: 'Delivery Management',
      'delivery-boys': 'Delivery Boys',
      'home-sliders': 'Banners & Sliders',
      'festival-offers': 'Festival Offers',
      reviews: 'Reviews',
      analytics: 'Analytics',
      content: 'Content',
      settings: 'Settings',
      more: 'More',
    };
    return pageNames[path] || path
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  };

  const pageName = getPageName(location.pathname);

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
          {/* Logo on phones and tablets, where the sidebar (and its logo) is hidden */}
          <span className="lg:hidden flex items-center gap-1.5 flex-shrink-0">
            <img src={appLogo.src} alt="" className="h-8 w-auto object-contain" />
            <span className="font-extrabold text-gray-900 text-sm tracking-tight">BigMol</span>
          </span>

          {/* Page Heading - Desktop Only */}
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-gray-900 truncate">{pageName}</h1>
            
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
            <NotificationWindow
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
            className="text-gray-600 [&>span]:hidden sm:[&>span]:inline"
          >
            Log out
          </Button>
        </div>
      </div>
    </header>
  );
};

export default AdminHeader;

