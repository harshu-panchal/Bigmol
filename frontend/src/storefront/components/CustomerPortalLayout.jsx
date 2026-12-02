import { useEffect, useRef } from 'react';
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
  FiCamera,
  FiShield,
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
  const fileRef = useRef(null);
  const desktop = useIsDesktop();

  useEffect(() => {
    if (pageTitle) document.title = `${pageTitle} · BigMol`;
  }, [pageTitle]);

  const { user, logout, uploadProfileAvatar } = useAuthStore();
  const wishCount = useWishlistStore((s) => s.getItemCount());
  const wishlistOn = useFeature('wishlistEnabled');
  const { addresses } = useAddressStore();
  const { orders } = useOrderStore();
  const unreadCount = useUserNotificationStore((s) => s.unreadCount);

  const onAvatar = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      return toast.error('Use a JPEG, PNG, WEBP or GIF image');
    }
    if (file.size > 5 * 1024 * 1024) {
      return toast.error('Images must be 5 MB or smaller');
    }
    try {
      await uploadProfileAvatar(file);
      toast.success('Profile photo updated successfully');
    } catch (err) {
      toast.error(err?.message || 'Could not upload the photo');
    }
  };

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
      badge: orders?.length ? orders.length : null,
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
    navigate('/home');
  };

  const currentPath = location.pathname;
  const currentItem =
    navItems.find((item) => (activeKey ? activeKey === item.key : currentPath.startsWith(item.path))) || navItems[0];

  return (
    <div className="min-h-screen bg-[#F7F6F3]">
      {/* Mobile header (< md) */}
      {!desktop && <PageHeader title={pageTitle || currentItem.label} backTo={currentItem?.key === 'profile' ? '/home' : '/profile'} />}

      <Container className="py-5 sm:py-7 lg:py-8">
        {/* Desktop Breadcrumb */}
        <nav className="hidden lg:flex mb-6 items-center gap-2 text-[13px] text-gray-500 font-medium min-w-0" aria-label="Breadcrumb">
          <Link to="/home" className="hover:text-gray-900 transition-colors">Home</Link>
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
                        ? 'bg-gray-900 text-white shadow-sm'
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
              <div className="relative flex-shrink-0">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="relative w-12 h-12 rounded-full bg-gray-100 text-gray-800 text-lg font-bold flex items-center justify-center overflow-hidden group border border-gray-200"
                  title="Upload profile photo"
                >
                  {user?.avatar ? (
                    <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    (user?.name || 'U').charAt(0).toUpperCase()
                  )}
                  <span className="absolute inset-0 bg-gray-950/45 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <FiCamera className="w-4 h-4" />
                  </span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={onAvatar}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-gray-900 text-sm truncate">{user?.name || 'Valued Customer'}</p>
                <p className="text-xs text-gray-500 truncate mt-0.5">{user?.email}</p>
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
                        ? 'bg-gray-900 text-white font-medium'
                        : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100 font-medium',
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
