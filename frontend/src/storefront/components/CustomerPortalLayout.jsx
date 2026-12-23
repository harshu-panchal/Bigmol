import { useEffect } from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiUser,
  FiPackage,
  FiHeart,
  FiMapPin,
  FiBell,
  FiHelpCircle,
  FiLogOut,
  FiChevronRight,
  FiShield,
  FiCreditCard,
} from 'react-icons/fi';
import { useAuthStore } from '../../shared/store/authStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useOrderStore } from '../../shared/store/orderStore';
import { useUserNotificationStore } from '../../modules/UserApp/store/userNotificationStore';
import { Container } from '../layout/StoreLayout';
import { PageHeader, cx, useIsDesktop } from '../ui';
import { useFeature } from '../lib/storeSettings';

const CustomerPortalLayout = ({ children, activeKey, pageTitle }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const desktop = useIsDesktop();

  useEffect(() => {
    if (pageTitle) document.title = `${pageTitle} · BigMol`;
  }, [pageTitle]);

  const { user, logout } = useAuthStore();
  const wishCount = useWishlistStore((s) => s.getItemCount());
  const wishlistOn = useFeature('wishlistEnabled');
  const { addresses } = useAddressStore();
  const { orders, orderPagination } = useOrderStore();
  const unreadCount = useUserNotificationStore((s) => s.unreadCount);
  const totalOrdersCount = Math.max(Number(orderPagination?.total || 0), orders?.length || 0);

  const navItems = [
    {
      key: 'profile',
      label: 'Account Overview',
      shortLabel: 'Overview',
      subtitle: 'Profile, credentials & security',
      path: '/profile',
      icon: FiUser,
      badge: null,
    },
    {
      key: 'orders',
      label: 'Orders & Shipments',
      shortLabel: 'Orders',
      subtitle: 'Tracking, returns & invoices',
      path: '/orders',
      icon: FiPackage,
      badge: totalOrdersCount || null,
    },
    wishlistOn && {
      key: 'wishlist',
      label: 'Saved Wishlist',
      shortLabel: 'Wishlist',
      subtitle: 'Items saved for later',
      path: '/wishlist',
      icon: FiHeart,
      badge: wishCount || null,
    },
    {
      key: 'wallet',
      label: 'Wallet',
      shortLabel: 'Wallet',
      subtitle: 'Balance & refund credits',
      path: '/wallet',
      icon: FiCreditCard,
      badge: null,
    },
    {
      key: 'addresses',
      label: 'Delivery Addresses',
      shortLabel: 'Addresses',
      subtitle: 'Shipping & billing locations',
      path: '/addresses',
      icon: FiMapPin,
      badge: addresses?.length ? addresses.length : null,
    },
    {
      key: 'notifications',
      label: 'Notifications',
      shortLabel: 'Alerts',
      subtitle: 'Order updates & alerts',
      path: '/notifications',
      icon: FiBell,
      badge: unreadCount ? `${unreadCount} new` : null,
      badgeTone: 'amber',
    },
    {
      key: 'security',
      label: 'Password & Security',
      shortLabel: 'Security',
      subtitle: 'Password & account details',
      path: '/security',
      icon: FiShield,
      badge: null,
    },
    {
      key: 'help',
      label: 'Help & Support',
      shortLabel: 'Support',
      subtitle: 'Support desk & tickets',
      path: '/help',
      icon: FiHelpCircle,
      badge: null,
    },
  ].filter(Boolean);

  const handleLogout = () => {
    logout();
    toast.success('Signed out of your account');
    navigate('/');
  };

  const currentPath = location.pathname;
  const currentItem =
    navItems.find((item) => (activeKey ? activeKey === item.key : currentPath.startsWith(item.path))) || navItems[0];

  return (
    <div className="min-h-screen bg-transparent">
      {/* Mobile header (< md) */}
      {!desktop && <PageHeader title={pageTitle || currentItem.label} fallbackBackTo={currentItem?.key === 'profile' ? '/' : '/profile'} />}

      <Container className="pt-3.5 pb-6 sm:py-7 lg:py-8">
        {/* Desktop Breadcrumb */}
        <nav className="hidden lg:flex mb-6 items-center gap-2 text-[13px] text-gray-500 font-medium min-w-0" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-gray-900 transition-colors">Home</Link>
          <FiChevronRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" aria-hidden />
          <Link to="/profile" className="hover:text-gray-900 transition-colors">My Account</Link>
          {currentItem && currentItem.key !== 'profile' && (
            <>
              <FiChevronRight className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" aria-hidden />
              <span className="text-gray-900 font-semibold truncate">{currentItem.label}</span>
            </>
          )}
        </nav>

        {/* Tablet Horizontal Navigation Tabs (md only; mobile < md uses the Account vertical list) */}
        {currentItem?.key !== 'profile' && (
          <div className="hidden md:block lg:hidden mb-4 -mx-6 px-6 overflow-x-auto scrollbar-hide">
            <div className="flex items-center gap-2 w-max pb-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeKey ? activeKey === item.key : currentPath.startsWith(item.path);
                return (
                  <Link
                    key={item.key}
                    to={item.path}
                    className={cx(
                      'flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors',
                      active
                        ? 'bg-primary-600 text-white shadow-sm'
                        : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50',
                    )}
                  >
                    <Icon className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
                    <span>{item.shortLabel}</span>
                    {item.badge && (
                      <span
                        className={cx(
                          'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none tabular-nums',
                          active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-700',
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        <div className="lg:grid lg:grid-cols-[248px_1fr] lg:gap-8 items-start">
          {/* Desktop Left Navigation Sidebar */}
          <aside className="hidden lg:block sticky top-24 space-y-3">
            <div className="bg-white rounded-2xl p-4 border border-gray-200/80 flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-gray-100 text-gray-800 text-lg font-bold flex items-center justify-center border border-gray-200 flex-shrink-0" aria-hidden>
                {(user?.name || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-gray-900 text-sm truncate">{user?.name || 'Valued Customer'}</p>
                <p className="text-xs text-gray-500 truncate mt-0.5">{user?.email || (user?.phone ? `+91 ${user.phone}` : '')}</p>
              </div>
            </div>

            <nav className="bg-white rounded-2xl p-2 border border-gray-200/80 space-y-0.5" aria-label="Customer portal">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeKey ? activeKey === item.key : currentPath.startsWith(item.path);

                return (
                  <Link
                    key={item.key}
                    to={item.path}
                    className={cx(
                      'flex items-center justify-between h-10 px-3 rounded-xl transition-colors text-[13.5px] gap-2',
                      active
                        ? 'bg-primary-600 text-white font-medium shadow-sm'
                        : 'text-gray-700 hover:text-primary-700 hover:bg-primary-50/70 font-medium',
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0 flex-1">
                      <Icon className={cx('w-4 h-4 flex-shrink-0', active ? 'text-white' : 'text-gray-500')} aria-hidden />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && (
                      <span
                        className={cx(
                          'text-[11px] font-semibold tabular-nums flex-shrink-0',
                          active ? 'text-white/80' : 'text-gray-500',
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}

              <div className="pt-1.5 mt-1.5 border-t border-gray-100">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-2.5 w-full h-10 px-3 rounded-xl text-[13.5px] font-medium text-discount-600 hover:bg-discount-50 transition-colors text-left"
                >
                  <FiLogOut className="w-4 h-4 flex-shrink-0" aria-hidden />
                  <span>Sign Out</span>
                </button>
              </div>
            </nav>
          </aside>

          {/* Right Main Content View */}
          <div className="min-w-0 w-full">{children}</div>
        </div>
      </Container>
    </div>
  );
};

export default CustomerPortalLayout;
