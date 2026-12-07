import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiBell,
  FiCamera,
  FiChevronRight,
  FiCreditCard,
  FiEye,
  FiEyeOff,
  FiHeart,
  FiHelpCircle,
  FiLock,
  FiLogOut,
  FiMapPin,
  FiPackage,
  FiRefreshCw,
  FiRotateCcw,
  FiShoppingBag,
  FiTag,
  FiTrash2,
  FiEdit3,
  FiShield,
  FiCheckCircle,
  FiArrowRight,
  FiPhone,
  FiMail,
  FiCopy,
  FiCheck,
  FiStar,
  FiPlus,
  FiUser,
} from 'react-icons/fi';
import { useAuthStore } from '../../shared/store/authStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useOrderStore } from '../../shared/store/orderStore';
import { useCartStore } from '../../shared/store/useStore';
import { useUserNotificationStore } from '../../modules/UserApp/store/userNotificationStore';
import { formatPrice } from '../../shared/utils/helpers';
import { customerOrderStatus, formatDate } from '../lib/catalog';
import { useRealtimeStream } from '../../shared/utils/realtime';
import { AddressForm, AddressSummary, EMPTY_ADDRESS, OrderStamp, validateAddress } from '../components/Blocks';
import { Button, EmptyState, IconButton, Input, PortalHeading, Sheet, Skeleton, cx } from '../ui';
import { useFeature } from '../lib/storeSettings';
import CustomerPortalLayout from '../components/CustomerPortalLayout';

const copyText = (text, label) => {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => toast.success(label)).catch(() => toast.success(`${label}: ${text}`));
    return true;
  }
  toast.success(`${label}: ${text}`);
  return true;
};

/* ---------------- Account Overview Page ---------------- */

export const AccountPage = () => {
  const navigate = useNavigate();
  const { user, logout, updateProfile, changePassword, uploadProfileAvatar } = useAuthStore();
  const wishCount = useWishlistStore((s) => s.getItemCount());
  const wishlistOn = useFeature('wishlistEnabled');
  const { addresses, fetchAddresses, hasFetched: addressesHasFetched } = useAddressStore();
  const { fetchUserOrders, getAllOrders, hasFetched: ordersHasFetched } = useOrderStore();
  const ensureHydrated = useUserNotificationStore((s) => s.ensureHydrated);
  const unreadCount = useUserNotificationStore((s) => s.unreadCount);
  const fileRef = useRef(null);

  const [profile, setProfile] = useState({ name: user?.name || '', phone: user?.phone || '' });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    ensureHydrated?.();
    if (user?.id) {
      if (!ordersHasFetched) fetchUserOrders(1, 10).catch(() => null);
      if (!addressesHasFetched) fetchAddresses().catch(() => null);
    }
  }, [ensureHydrated, user?.id, ordersHasFetched, addressesHasFetched, fetchUserOrders, fetchAddresses]);

  useRealtimeStream(
    'user',
    () => {
      if (user?.id) fetchUserOrders(1, 10).catch(() => null);
    },
    { enabled: Boolean(user?.id) },
  );

  useEffect(() => {
    setProfile({ name: user?.name || '', phone: user?.phone || '' });
  }, [user?.name, user?.phone]);

  const allOrders = getAllOrders(user?.id || null);
  const recentOrder = allOrders?.[0] || null;
  const defaultAddress = addresses?.find((a) => a.isDefault) || addresses?.[0] || null;

  const saveProfile = async () => {
    if (!profile.name.trim()) return toast.error('Enter your name');
    setSavingProfile(true);
    try {
      await updateProfile({ name: profile.name.trim(), phone: profile.phone.trim() });
      toast.success('Profile details updated');
      setSheet(null);
    } catch (err) {
      toast.error(err.message || 'Could not save your details');
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    if (!pw.current) return toast.error('Enter your current password');
    if (pw.next.length < 6) return toast.error('Use at least 6 characters');
    if (pw.next !== pw.confirm) return toast.error('New passwords don’t match');
    setSavingPw(true);
    try {
      await changePassword(pw.current, pw.next);
      toast.success('Password changed successfully');
      setPw({ current: '', next: '', confirm: '' });
      setSheet(null);
    } catch (err) {
      toast.error(err.message || 'Could not change the password');
    } finally {
      setSavingPw(false);
    }
  };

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
      toast.success('Photo updated successfully');
    } catch (err) {
      toast.error(err?.message || 'Could not upload the photo');
    }
  };

  const copyUserId = () => {
    if (user?.id) {
      copyText(user.id, 'Customer ID copied');
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Shopper';
  const returnedCount = allOrders.filter((o) => customerOrderStatus(o) === 'returned').length;

  const handleMobileLogout = () => {
    logout();
    toast.success('Signed out of your account');
    navigate('/home');
  };

  const mobileAccountRows = [
    {
      key: 'edit-profile',
      label: 'Profile Details',
      subtitle: 'Name & phone number',
      icon: FiUser,
      onClick: () => setSheet('profile'),
    },
    {
      key: 'orders',
      label: 'My Orders',
      subtitle: 'Track, view details & invoices',
      icon: FiPackage,
      to: '/orders',
      badge: allOrders.length || null,
    },
    {
      key: 'returns',
      label: 'Returns & Refunds',
      subtitle: 'View returned orders & status',
      icon: FiRotateCcw,
      to: '/orders?tab=returned',
      badge: returnedCount || null,
    },
    wishlistOn && {
      key: 'wishlist',
      label: 'Saved Wishlist',
      subtitle: 'Products saved for later',
      icon: FiHeart,
      to: '/wishlist',
      badge: wishCount || null,
    },
    {
      key: 'addresses',
      label: 'Delivery Addresses',
      subtitle: 'Manage shipping locations',
      icon: FiMapPin,
      to: '/addresses',
      badge: addresses?.length || null,
    },
    {
      key: 'notifications',
      label: 'Notifications',
      subtitle: 'Order & account alerts',
      icon: FiBell,
      to: '/notifications',
      badge: unreadCount ? `${unreadCount} new` : null,
      badgeTone: 'amber',
    },
    {
      key: 'password',
      label: 'Password & Security',
      subtitle: 'Change password & account safety',
      icon: FiShield,
      to: '/security',
    },
    {
      key: 'help',
      label: 'Help & Support',
      subtitle: 'Tickets, FAQs & support desk',
      icon: FiHelpCircle,
      to: '/help',
    },
  ].filter(Boolean);

  return (
    <CustomerPortalLayout activeKey="profile" pageTitle="My Account">
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={onAvatar}
      />

      {/* Mobile & Tablet (< lg): Clean vertical list menu when clicking Account */}
      <div className="lg:hidden space-y-4">
        <div className="bg-white rounded-2xl p-4 border border-gray-200/90 flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative w-14 h-14 rounded-full bg-gray-100 text-gray-800 text-lg font-bold flex items-center justify-center overflow-hidden group border border-gray-200 flex-shrink-0"
            title="Change avatar"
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
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-gray-900 truncate">{user?.name || firstName}</p>
            <p className="text-xs text-gray-500 truncate mt-0.5">{user?.email}</p>
            {user?.phone && <p className="text-xs text-gray-500 truncate mt-0.5">{user.phone}</p>}
          </div>
        </div>

        <nav className="bg-white rounded-2xl border border-gray-200/90 divide-y divide-gray-100 overflow-hidden" aria-label="Account sections">
          {mobileAccountRows.map((row) => {
            const Icon = row.icon;
            const inner = (
              <>
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="w-9 h-9 rounded-xl bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
                    <Icon className="w-4 h-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900 truncate">{row.label}</p>
                    <p className="text-xs text-gray-500 truncate mt-0.5">{row.subtitle}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {row.badge && (
                    <span
                      className={cx(
                        'px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums',
                        row.badgeTone === 'amber'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-gray-100 text-gray-700',
                      )}
                    >
                      {row.badge}
                    </span>
                  )}
                  <FiChevronRight className="w-4 h-4 text-gray-400" aria-hidden />
                </div>
              </>
            );

            return row.to ? (
              <Link
                key={row.key}
                to={row.to}
                className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-gray-50 active:bg-gray-100/70 transition-colors"
              >
                {inner}
              </Link>
            ) : (
              <button
                key={row.key}
                type="button"
                onClick={row.onClick}
                className="w-full text-left flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-gray-50 active:bg-gray-100/70 transition-colors"
              >
                {inner}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleMobileLogout}
            className="w-full text-left flex items-center justify-between gap-3 px-4 py-3.5 text-discount-600 hover:bg-discount-50/70 active:bg-discount-50 transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-discount-50 text-discount-600 flex items-center justify-center flex-shrink-0">
                <FiLogOut className="w-4 h-4" aria-hidden />
              </span>
              <span className="text-sm font-medium">Sign Out</span>
            </div>
            <FiChevronRight className="w-4 h-4 text-discount-400" aria-hidden />
          </button>
        </nav>
      </div>

      {/* Desktop (lg+): Full Account Overview Dashboard */}
      <div className="hidden lg:block space-y-6">
        {/* 1. Hero Identity Banner — strictly overflow-hidden, wraps cleanly at every width */}
        <div className="bg-gray-900 rounded-2xl sm:rounded-3xl p-5 sm:p-7 text-white relative overflow-hidden">
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
              <div className="relative flex-shrink-0">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="relative w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] rounded-full bg-primary-600 text-white text-xl sm:text-2xl font-bold flex items-center justify-center overflow-hidden group border-2 border-white/25 hover:border-white transition-colors"
                  title="Change avatar"
                >
                  {user?.avatar ? (
                    <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    (user?.name || 'U').charAt(0).toUpperCase()
                  )}
                  <span className="absolute inset-0 bg-gray-950/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <FiCamera className="w-5 h-5" />
                  </span>
                </button>
                <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-gray-900" title="Online" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <PortalHeading className="text-lg sm:text-2xl font-bold tracking-tight break-words">
                    Welcome back, {firstName}
                  </PortalHeading>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-primary-200 border border-white/15 text-[11px] font-semibold">
                    <FiStar className="w-3 h-3 text-amber-400 fill-amber-400" aria-hidden />
                    <span>Club Member</span>
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-gray-200 truncate mt-1">
                  {user?.email}{user?.phone ? ` · ${user.phone}` : ''}
                </p>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-gray-300 font-mono">
                  <span>ID: {user?.id?.slice(-8) || 'MEMBER'}</span>
                  <button
                    type="button"
                    onClick={copyUserId}
                    className="text-gray-300 hover:text-white transition-colors"
                    aria-label="Copy customer ID"
                  >
                    {copiedId ? <FiCheck className="w-3.5 h-3.5 text-emerald-400" /> : <FiCopy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
              <button
                type="button"
                onClick={() => setSheet('profile')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold border border-white/15 transition-colors whitespace-nowrap"
              >
                <FiEdit3 className="w-3.5 h-3.5 text-primary-300" aria-hidden />
                <span>Edit Profile</span>
              </button>
              <Link
                to="/security"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold border border-white/15 transition-colors whitespace-nowrap"
              >
                <FiLock className="w-3.5 h-3.5 text-emerald-300" aria-hidden />
                <span>Security</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 2. Four KPI Metric Cards */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <Link
            to="/orders"
            className="bg-white rounded-2xl p-3.5 sm:p-4 border border-gray-200/90 hover:border-primary-300 transition-colors flex flex-col justify-between h-full group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="w-9 h-9 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center flex-shrink-0">
                <FiPackage className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden />
              </span>
              <span className="text-[11px] font-semibold text-gray-500 group-hover:text-primary-600 flex items-center gap-0.5 flex-shrink-0">
                View <FiChevronRight className="w-3 h-3" aria-hidden />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-gray-900 group-hover:text-primary-600 transition-colors tabular-nums">
                {allOrders.length}
              </p>
              <p className="text-xs font-medium text-gray-500 mt-1 leading-tight line-clamp-2 break-words">Orders &amp; Shipments</p>
            </div>
          </Link>

          <Link
            to="/wishlist"
            className="bg-white rounded-2xl p-3.5 sm:p-4 border border-gray-200/90 hover:border-rose-300 transition-colors flex flex-col justify-between h-full group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center flex-shrink-0">
                <FiHeart className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden />
              </span>
              <span className="text-[11px] font-semibold text-gray-500 group-hover:text-rose-600 flex items-center gap-0.5 flex-shrink-0">
                Saved <FiChevronRight className="w-3 h-3" aria-hidden />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-gray-900 group-hover:text-rose-600 transition-colors tabular-nums">
                {wishCount || 0}
              </p>
              <p className="text-xs font-medium text-gray-500 mt-1 leading-tight line-clamp-2 break-words">Saved In Wishlist</p>
            </div>
          </Link>

          <Link
            to="/addresses"
            className="bg-white rounded-2xl p-3.5 sm:p-4 border border-gray-200/90 hover:border-amber-300 transition-colors flex flex-col justify-between h-full group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
                <FiMapPin className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden />
              </span>
              <span className="text-[11px] font-semibold text-gray-500 group-hover:text-amber-600 flex items-center gap-0.5 flex-shrink-0">
                Manage <FiChevronRight className="w-3 h-3" aria-hidden />
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-gray-900 group-hover:text-amber-600 transition-colors tabular-nums">
                {addresses?.length || 0}
              </p>
              <p className="text-xs font-medium text-gray-500 mt-1 leading-tight line-clamp-2 break-words">Saved Addresses</p>
            </div>
          </Link>

          <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-gray-200/90 flex flex-col justify-between h-full min-w-0">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                <FiShield className="w-4 h-4 sm:w-5 sm:h-5" />
              </span>
              <span className="inline-flex items-center text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full flex-shrink-0">
                Active
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-xl sm:text-2xl font-bold text-gray-900 truncate">Protected</p>
              <p className="text-xs font-medium text-gray-500 mt-1 leading-tight line-clamp-2 break-words">Account &amp; Security</p>
            </div>
          </div>
        </div>

        {/* 3. Recent Order Spotlight & Default Destination */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-7 bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-gray-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-primary-50 text-primary-600 flex items-center justify-center flex-shrink-0">
                    <FiPackage className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-gray-900">Recent Order</h2>
                    <p className="text-[11px] text-gray-500 truncate">Track current shipment or buy again</p>
                  </div>
                </div>
                <Link to="/orders" className="text-xs font-bold text-primary-600 hover:underline inline-flex items-center gap-1 flex-shrink-0">
                  View All <FiArrowRight className="w-3 h-3" />
                </Link>
              </div>

              {recentOrder ? (
                <div className="p-3.5 sm:p-4 rounded-xl bg-[#FAF9F6] border border-gray-200/80 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono text-xs sm:text-sm font-bold text-gray-900 break-all">
                        #{recentOrder.orderId || recentOrder.id}
                      </span>
                      <OrderStamp status={customerOrderStatus(recentOrder)} />
                    </div>
                    <span className="text-xs text-gray-500">
                      {formatDate(recentOrder.createdAt || recentOrder.date)}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex -space-x-2 flex-shrink-0">
                      {(recentOrder.items || []).slice(0, 3).map((item, idx) => (
                        <div
                          key={idx}
                          className="w-10 h-10 rounded-lg bg-white border border-gray-200 overflow-hidden flex items-center justify-center"
                          title={item.name}
                        >
                          {item.image ? (
                            <img src={item.image} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <FiShoppingBag className="w-4 h-4 text-gray-400" />
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-gray-900 truncate">
                        {recentOrder.items?.[0]?.name || 'Order items'}
                      </p>
                      {(recentOrder.items?.length || 0) > 1 && (
                        <p className="text-[11px] text-gray-500">
                          + {recentOrder.items.length - 1} more {recentOrder.items.length - 1 === 1 ? 'item' : 'items'}
                        </p>
                      )}
                    </div>
                  </div>

                  {customerOrderStatus(recentOrder) === 'shipped' &&
                    (recentOrder.deliveryCode || (recentOrder.vendorItems || []).some((g) => g.deliveryCode)) && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-primary-50 border border-primary-200 text-xs">
                        <span className="font-semibold text-primary-900">Delivery OTP Ready</span>
                        <span className="font-mono font-bold tracking-widest text-primary-700">
                          {recentOrder.deliveryCode ||
                            (recentOrder.vendorItems || []).find((g) => g.deliveryCode)?.deliveryCode}
                        </span>
                      </div>
                    )}

                  <div className="flex items-center justify-between pt-2 border-t border-gray-200/70 text-xs sm:text-sm">
                    <span className="text-gray-500">Total Amount</span>
                    <span className="font-bold text-gray-900 text-base tabular-nums">
                      {formatPrice(recentOrder.total || 0)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 px-4 bg-gray-50/50 rounded-xl border border-dashed border-gray-200">
                  <FiPackage className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-gray-700">No orders placed yet</p>
                  <p className="text-xs text-gray-500 mt-1">Explore our wide catalog of products and brands!</p>
                  <Link to="/home" className="inline-block mt-3 px-4 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800">
                    Start Shopping
                  </Link>
                </div>
              )}
            </div>

            {recentOrder && (
              <div className="mt-4 pt-2 flex flex-wrap items-center gap-2.5">
                <Link
                  to={`/orders/${recentOrder.orderId || recentOrder.id}`}
                  className="flex-1 min-w-[140px] text-center py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold transition-colors"
                >
                  Track Package Details
                </Link>
                <Link
                  to="/orders"
                  className="py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold transition-colors"
                >
                  All Orders
                </Link>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-gray-100">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
                    <FiMapPin className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-gray-900">Delivery Destination</h2>
                    <p className="text-[11px] text-gray-500 truncate">Primary shipping location</p>
                  </div>
                </div>
                <Link to="/addresses" className="text-xs font-bold text-primary-600 hover:underline inline-flex items-center gap-1 flex-shrink-0">
                  Manage <FiChevronRight className="w-3 h-3" />
                </Link>
              </div>

              {defaultAddress ? (
                <div className="p-3.5 sm:p-4 rounded-xl bg-gray-50/80 border border-gray-100 space-y-2 text-xs sm:text-sm min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gray-900 truncate">{defaultAddress.name || 'Recipient'}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 flex-shrink-0">
                      Primary
                    </span>
                  </div>
                  <AddressSummary address={defaultAddress} />
                </div>
              ) : (
                <div className="text-center py-8 px-4 bg-gray-50/50 rounded-xl border border-dashed border-gray-200">
                  <FiMapPin className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-gray-700">No default address</p>
                  <p className="text-xs text-gray-500 mt-1">Save your delivery address for faster checkout.</p>
                </div>
              )}
            </div>

            <Link
              to="/addresses"
              className="mt-4 block text-center py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold transition-colors"
            >
              {defaultAddress ? 'Manage Delivery Addresses' : 'Add New Address'}
            </Link>
          </div>
        </div>

        {/* 4. Personal Info & Security */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-gray-100">
              <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2 min-w-0">
                <FiUser className="text-primary-600 flex-shrink-0" />
                <span className="truncate">Personal Information</span>
              </h2>
              <button type="button" onClick={() => setSheet('profile')} className="text-xs font-bold text-primary-600 hover:underline flex-shrink-0">
                Edit
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 min-w-0">
                <span className="text-gray-500 flex items-center gap-2 flex-shrink-0">
                  <FiUser className="w-3.5 h-3.5 text-gray-400" /> Full Name
                </span>
                <span className="font-semibold text-gray-900 truncate min-w-0">{user?.name || '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2 border-b border-gray-50 min-w-0">
                <span className="text-gray-500 flex items-center gap-2 flex-shrink-0">
                  <FiMail className="w-3.5 h-3.5 text-gray-400" /> Email
                </span>
                <span className="font-semibold text-gray-900 truncate min-w-0">{user?.email || '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2 min-w-0">
                <span className="text-gray-500 flex items-center gap-2 flex-shrink-0">
                  <FiPhone className="w-3.5 h-3.5 text-gray-400" /> Phone
                </span>
                <span className="font-semibold text-gray-900 truncate min-w-0">{user?.phone || 'Not provided'}</span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-gray-200/90 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-gray-100">
              <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2 min-w-0">
                <FiShield className="text-emerald-600 flex-shrink-0" />
                <span className="truncate">Security &amp; Sign-in</span>
              </h2>
              <Link to="/security" className="text-xs font-bold text-primary-600 hover:underline flex-shrink-0">
                Manage
              </Link>
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-3 py-2 border-b border-gray-50">
                <span className="text-gray-500">Password</span>
                <span className="font-mono text-gray-700">••••••••••••</span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2 border-b border-gray-50">
                <span className="text-gray-500">Status</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-xs bg-emerald-50 px-2 py-0.5 rounded-full">
                  <FiCheckCircle className="w-3 h-3" /> Active &amp; Secure
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <span className="text-gray-500">Currency</span>
                <span className="font-semibold text-gray-900">INR (₹)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sheets */}
      <Sheet
        open={sheet === 'profile'}
        onClose={() => setSheet(null)}
        title="Edit Profile Information"
        footer={<Button size="lg" block loading={savingProfile} onClick={saveProfile}>Save Changes</Button>}
      >
        <div className="space-y-4">
          <Input label="Full Name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} autoComplete="name" />
          <Input label="Email" value={user?.email || ''} disabled hint="Contact support to change your email" />
          <Input label="Phone Number" type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} autoComplete="tel" />
        </div>
      </Sheet>

      <Sheet
        open={sheet === 'password'}
        onClose={() => setSheet(null)}
        title="Change Account Password"
        footer={<Button size="lg" block loading={savingPw} onClick={savePassword}>Update Password</Button>}
      >
        <div className="space-y-4">
          <Input label="Current Password" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
          <Input label="New Password" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" hint="At least 6 characters" />
          <Input label="Confirm New Password" type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" />
        </div>
      </Sheet>
    </CustomerPortalLayout>
  );
};

/* ---------------- Addresses Page ---------------- */

export const AddressesPage = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { addresses, fetchAddresses, addAddress, updateAddress, deleteAddress, setDefaultAddress, isLoading } =
    useAddressStore();
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState(EMPTY_ADDRESS);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  useEffect(() => {
    if (isAuthenticated) fetchAddresses().catch(() => null);
  }, [isAuthenticated, fetchAddresses]);

  const open = (a) => {
    setErrors({});
    setEditing(a || 'new');
    setDraft(a ? { ...EMPTY_ADDRESS, ...a, label: a.name || a.label || 'Home' } : EMPTY_ADDRESS);
  };

  const save = async () => {
    const errs = validateAddress(draft);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    const payload = { ...draft, name: draft.label || 'Home', country: draft.country || 'India' };
    try {
      if (editing && editing !== 'new') await updateAddress(editing.id || editing._id, payload);
      else await addAddress({ ...payload, isDefault: addresses.length === 0 });
      toast.success('Address saved successfully');
      setEditing(null);
    } catch (err) {
      toast.error(err?.message || 'Could not save the address');
    } finally {
      setSaving(false);
    }
  };

  return (
    <CustomerPortalLayout activeKey="addresses" pageTitle="Delivery Addresses">
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-100">
          <div className="min-w-0 flex-1">
            <PortalHeading className="text-lg sm:text-xl font-bold text-gray-900">Saved Delivery Addresses</PortalHeading>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">Manage your shipping locations</p>
          </div>
          <Button size="sm" icon={FiPlus} onClick={() => open(null)} className="flex-shrink-0">
            Add New Address
          </Button>
        </div>

        {isLoading && !addresses.length ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Skeleton className="h-44 rounded-2xl" />
            <Skeleton className="h-44 rounded-2xl" />
          </div>
        ) : !addresses.length ? (
          <EmptyState
            icon={FiMapPin}
            title="No saved delivery addresses"
            body="Add your home, office, or secondary destination for faster checkout."
            action={<Button onClick={() => open(null)}>Add New Address</Button>}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {addresses.map((a) => {
              const id = a.id || a._id;
              return (
                <div
                  key={id}
                  className={cx(
                    'p-4 sm:p-5 rounded-2xl border transition-colors flex flex-col justify-between h-full min-w-0',
                    a.isDefault ? 'border-primary-500 bg-primary-50/20' : 'border-gray-200 bg-white hover:border-gray-300',
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-gray-900 flex items-center gap-1.5 min-w-0">
                        <FiMapPin className={cx('flex-shrink-0', a.isDefault ? 'text-primary-600' : 'text-gray-400')} />
                        <span className="truncate">{a.name || a.label || 'Home'}</span>
                      </span>
                      {a.isDefault && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary-600 text-white flex-shrink-0">
                          Default
                        </span>
                      )}
                    </div>
                    <AddressSummary address={a} />
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outlined" onClick={() => open(a)}>Edit</Button>
                    {!a.isDefault && (
                      <Button
                        size="sm"
                        variant="tonal"
                        onClick={async () => {
                          try {
                            await setDefaultAddress(id);
                            toast.success('Default address updated');
                          } catch (err) {
                            toast.error(err?.message || 'Could not update the default');
                          }
                        }}
                      >
                        Set as Default
                      </Button>
                    )}
                    <button
                      type="button"
                      className="ml-auto text-xs font-semibold text-discount-600 hover:underline p-1"
                      onClick={() => setToDelete(a)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add Delivery Address' : 'Edit Address'}
        footer={<Button size="lg" block loading={saving} onClick={save}>Save Address</Button>}
      >
        <AddressForm value={draft} onChange={setDraft} errors={errors} />
      </Sheet>

      <Sheet
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title="Delete this address?"
        footer={
          <div className="flex gap-3">
            <Button variant="outlined" size="lg" className="flex-1" onClick={() => setToDelete(null)}>Keep</Button>
            <Button
              variant="dark"
              size="lg"
              className="flex-1 !bg-discount-600 hover:!bg-discount-700 text-white"
              onClick={async () => {
                try {
                  await deleteAddress(toDelete.id || toDelete._id);
                  toast.success('Address removed');
                } catch (err) {
                  toast.error(err?.message || 'Could not delete the address');
                }
                setToDelete(null);
              }}
            >
              Delete
            </Button>
          </div>
        }
      >
        {toDelete && <AddressSummary address={toDelete} />}
      </Sheet>
    </CustomerPortalLayout>
  );
};

/* ---------------- Wishlist Page ---------------- */

export const WishlistPage = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { items, removeItem, moveToCart, fetchWishlist, isLoading } = useWishlistStore();
  const addItem = useCartStore((s) => s.addItem);

  useEffect(() => {
    if (isAuthenticated) fetchWishlist().catch(() => null);
  }, [isAuthenticated, fetchWishlist]);

  const move = (item) => {
    const w = moveToCart(item.id);
    if (w && addItem({ ...w, quantity: 1 })) toast.success('Moved to cart');
  };

  return (
    <CustomerPortalLayout activeKey="wishlist" pageTitle="Saved Wishlist">
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-gray-100">
          <div className="min-w-0">
            <PortalHeading className="text-lg sm:text-xl font-bold text-gray-900">Saved Wishlist</PortalHeading>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              {items.length ? `${items.length} item${items.length === 1 ? '' : 's'} saved for later` : 'Keep track of items you love'}
            </p>
          </div>
          {items.length > 0 && (
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200/80">
              {items.length} Saved
            </span>
          )}
        </div>

        {isLoading && !items.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-square rounded-2xl" />)}
          </div>
        ) : !items.length ? (
          <EmptyState
            icon={FiHeart}
            title="Your wishlist is empty"
            body="Tap the heart icon on any product to save it here for later."
            action={<Button as={Link} to="/home" variant="tonal">Explore Products</Button>}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="group relative p-2.5 sm:p-3 rounded-2xl border border-gray-200 bg-white hover:border-gray-300 transition-colors flex flex-col justify-between min-w-0"
              >
                <div className="min-w-0">
                  <div className="relative block aspect-square rounded-xl overflow-hidden bg-gray-100 mb-2.5">
                    <Link to={`/product/${item.id}`} tabIndex={-1} aria-hidden="true" className="block w-full h-full">
                      {item.image ? (
                        <img src={item.image} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-500">
                          <FiShoppingBag className="w-8 h-8" aria-hidden />
                        </div>
                      )}
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        removeItem(item.id);
                        toast.success('Removed from wishlist');
                      }}
                      className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/95 text-gray-600 hover:text-discount-600 flex items-center justify-center shadow-sm transition-colors"
                      aria-label={`Remove ${item.name} from wishlist`}
                    >
                      <FiTrash2 className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </div>

                  <Link to={`/product/${item.id}`}>
                    <h2 className="text-xs sm:text-sm font-semibold text-gray-900 line-clamp-2 min-h-[36px] group-hover:text-primary-600 transition-colors break-words">
                      {item.name}
                    </h2>
                  </Link>

                  <div className="mt-1.5 flex items-baseline gap-2 flex-wrap tabular-nums">
                    <span className="text-sm sm:text-base font-bold text-gray-900">{formatPrice(item.price || 0)}</span>
                    {item.originalPrice && item.originalPrice > item.price && (
                      <span className="text-xs text-gray-500 line-through">{formatPrice(item.originalPrice)}</span>
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-gray-100">
                  <Button size="sm" block className="text-xs font-semibold" onClick={() => move(item)}>
                    Move to Cart
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </CustomerPortalLayout>
  );
};

/* ---------------- Security & Password Page ---------------- */

const passwordStrength = (pw) => {
  if (!pw) return { score: 0, label: '', color: 'bg-gray-200' };
  let score = pw.length >= 6 ? 1 : 0;
  if (pw.length >= 8) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw) && /[^a-zA-Z0-9]/.test(pw)) score += 1;
  const levels = [
    { label: 'Too short', color: 'bg-discount-500' },
    { label: 'Weak', color: 'bg-discount-500' },
    { label: 'Fair', color: 'bg-amber-500' },
    { label: 'Good', color: 'bg-emerald-500' },
    { label: 'Strong', color: 'bg-emerald-600' },
  ];
  return { score, ...levels[score] };
};

export const SecurityPage = () => {
  const navigate = useNavigate();
  const { user, updateProfile, changePassword, logout } = useAuthStore();
  const [profile, setProfile] = useState({ name: user?.name || '', phone: user?.phone || '' });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [showPw, setShowPw] = useState({ current: false, next: false, confirm: false });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    setProfile({ name: user?.name || '', phone: user?.phone || '' });
  }, [user?.name, user?.phone]);

  const strength = passwordStrength(pw.next);
  const pwMatches = Boolean(pw.next && pw.confirm && pw.next === pw.confirm);

  const saveProfile = async (e) => {
    e.preventDefault();
    if (!profile.name.trim()) return toast.error('Enter your name');
    setSavingProfile(true);
    try {
      await updateProfile({ name: profile.name.trim(), phone: profile.phone.trim() });
      toast.success('Profile details updated');
    } catch (err) {
      toast.error(err?.message || 'Could not save your details');
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (!pw.current) return toast.error('Enter your current password');
    if (pw.next.length < 6) return toast.error('Use at least 6 characters');
    if (pw.next !== pw.confirm) return toast.error('New passwords do not match');
    setSavingPw(true);
    try {
      await changePassword(pw.current, pw.next);
      toast.success('Password updated successfully');
      setPw({ current: '', next: '', confirm: '' });
    } catch (err) {
      toast.error(err?.message || 'Could not change the password');
    } finally {
      setSavingPw(false);
    }
  };

  const handleLogout = () => {
    logout();
    toast.success('Signed out of your account');
    navigate('/home');
  };

  return (
    <CustomerPortalLayout activeKey="security" pageTitle="Password & Security">
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <PortalHeading className="text-xl sm:text-2xl font-semibold text-gray-900 tracking-tight">
              Password &amp; Security
            </PortalHeading>
            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
              Manage your password, sign-in protection, and personal account details
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-xs font-semibold">
            <FiShield className="w-3.5 h-3.5 text-emerald-600" aria-hidden />
            Account Protected
          </span>
        </div>

        {/* Security Overview Strip */}
        <div className="bg-white rounded-2xl border border-gray-200/90 p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
              <FiMail className="w-4 h-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-gray-500">Signed-in Email</p>
              <p className="text-xs sm:text-sm font-semibold text-gray-900 truncate mt-0.5">{user?.email || '—'}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center flex-shrink-0">
              <FiLock className="w-4 h-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-gray-500">Password</p>
              <p className="text-xs sm:text-sm font-semibold text-gray-900 mt-0.5">Active &amp; Encrypted</p>
            </div>
          </div>
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
              <FiUser className="w-4 h-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-gray-500">Customer ID</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="font-mono text-xs sm:text-sm font-semibold text-gray-900">{user?.id?.slice(-8) || 'MEMBER'}</span>
                {user?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      copyText(user.id, 'Customer ID copied');
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 2000);
                    }}
                    className="text-gray-400 hover:text-gray-800 p-0.5"
                    aria-label="Copy customer ID"
                  >
                    {copiedId ? <FiCheck className="w-3.5 h-3.5 text-emerald-600" /> : <FiCopy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Change Password + Profile Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Change Password Card */}
          <form onSubmit={savePassword} className="bg-white rounded-2xl border border-gray-200/90 p-5 sm:p-6 space-y-4">
            <div className="pb-3 border-b border-gray-100">
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                <FiLock className="text-gray-700" aria-hidden />
                <span>Change Password</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">Choose a strong password of at least 6 characters.</p>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-gray-800 mb-1.5">Current Password</label>
              <div className="relative">
                <input
                  type={showPw.current ? 'text' : 'password'}
                  value={pw.current}
                  onChange={(e) => setPw({ ...pw, current: e.target.value })}
                  autoComplete="current-password"
                  placeholder="Enter current password"
                  className="w-full h-11 rounded-xl border border-gray-300 bg-white pl-3.5 pr-10 text-sm text-gray-900 focus:border-gray-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, current: !s.current }))}
                  aria-label={showPw.current ? 'Hide current password' : 'Show current password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-500 hover:text-gray-900"
                >
                  {showPw.current ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-gray-800 mb-1.5">New Password</label>
              <div className="relative">
                <input
                  type={showPw.next ? 'text' : 'password'}
                  value={pw.next}
                  onChange={(e) => setPw({ ...pw, next: e.target.value })}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  className="w-full h-11 rounded-xl border border-gray-300 bg-white pl-3.5 pr-10 text-sm text-gray-900 focus:border-gray-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, next: !s.next }))}
                  aria-label={showPw.next ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-500 hover:text-gray-900"
                >
                  {showPw.next ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                </button>
              </div>
              {pw.next && (
                <div className="mt-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((i) => (
                      <span
                        key={i}
                        className={cx('h-1.5 rounded-full transition-colors', i <= strength.score ? strength.color : 'bg-gray-200')}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-gray-500 mt-1">
                    Strength: <span className="font-semibold text-gray-700">{strength.label}</span>
                    {pw.next.length < 8 ? ' · Mix uppercase, numbers & symbols for better security' : ''}
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-gray-800 mb-1.5">Confirm New Password</label>
              <div className="relative">
                <input
                  type={showPw.confirm ? 'text' : 'password'}
                  value={pw.confirm}
                  onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  className="w-full h-11 rounded-xl border border-gray-300 bg-white pl-3.5 pr-10 text-sm text-gray-900 focus:border-gray-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => ({ ...s, confirm: !s.confirm }))}
                  aria-label={showPw.confirm ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-500 hover:text-gray-900"
                >
                  {showPw.confirm ? <FiEyeOff className="w-4 h-4" /> : <FiEye className="w-4 h-4" />}
                </button>
              </div>
              {pw.confirm && (
                <p className={cx('text-[11px] mt-1 font-medium', pwMatches ? 'text-emerald-700' : 'text-discount-600')}>
                  {pwMatches ? 'Passwords match' : 'Passwords do not match'}
                </p>
              )}
            </div>

            <div className="pt-2">
              <Button type="submit" size="lg" variant="dark" block loading={savingPw}>
                Update Password
              </Button>
            </div>
          </form>

          {/* Contact Details & Session Card */}
          <div className="space-y-5">
            <form onSubmit={saveProfile} className="bg-white rounded-2xl border border-gray-200/90 p-5 sm:p-6 space-y-4">
              <div className="pb-3 border-b border-gray-100">
                <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                  <FiUser className="text-gray-700" aria-hidden />
                  <span>Personal Details</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">Keep your name and contact phone up to date.</p>
              </div>

              <Input
                label="Full Name"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                autoComplete="name"
              />
              <Input
                label="Email Address"
                value={user?.email || ''}
                disabled
                hint="Contact support if you need to change your login email."
              />
              <Input
                label="Phone Number"
                type="tel"
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                autoComplete="tel"
                placeholder="Enter mobile number"
              />

              <div className="pt-1">
                <Button type="submit" size="lg" variant="outlined" block loading={savingProfile}>
                  Save Profile Details
                </Button>
              </div>
            </form>

            <div className="bg-white rounded-2xl border border-gray-200/90 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-gray-900">Active Session</h2>
                <p className="text-xs text-gray-500 mt-0.5">Signed in on this browser. Sign out when using a shared device.</p>
              </div>
              <Button type="button" size="sm" variant="danger" icon={FiLogOut} onClick={handleLogout}>
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      </div>
    </CustomerPortalLayout>
  );
};

/* ---------------- Notifications Page ---------------- */

const NOTIFICATION_TYPE_META = {
  order: { label: 'Order', icon: FiPackage, tone: 'bg-primary-50 text-primary-700' },
  payment: { label: 'Payment', icon: FiCreditCard, tone: 'bg-emerald-50 text-emerald-700' },
  promotion: { label: 'Offer', icon: FiTag, tone: 'bg-amber-50 text-amber-700' },
  system: { label: 'Account', icon: FiBell, tone: 'bg-gray-100 text-gray-700' },
};

const getDayBucket = (value) => {
  const date = new Date(value || 0);
  if (Number.isNaN(date.getTime()) || date.getTime() === 0) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
};

const formatNotifTime = (value) => {
  const date = new Date(value || 0);
  if (Number.isNaN(date.getTime()) || date.getTime() === 0) return '';
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
};

const getNotificationTarget = (n) => {
  if (n?.actionUrl && String(n.actionUrl).startsWith('/')) return n.actionUrl;
  const targetOrderId = n?.data?.orderId || n?.orderId;
  if (targetOrderId) return `/orders/${targetOrderId}`;
  const targetTicketId = n?.data?.ticketId || n?.ticketId;
  if (targetTicketId) return `/help/${targetTicketId}`;
  return '';
};

export const NotificationsPage = () => {
  const navigate = useNavigate();
  const {
    notifications,
    isLoading,
    hasMore,
    page,
    fetchNotifications,
    ensureHydrated,
    markAsRead,
    markAllAsRead,
    removeNotification,
    unreadCount,
  } = useUserNotificationStore();

  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'unread'
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'order' | 'payment' | 'promotion' | 'system'
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'unread' | 'type'

  useEffect(() => {
    ensureHydrated?.();
  }, [ensureHydrated]);

  const availableTypes = useMemo(() => {
    const present = new Set(notifications.map((n) => n.type || 'system'));
    return ['order', 'payment', 'promotion', 'system'].filter((t) => present.has(t));
  }, [notifications]);

  const filteredAndSorted = useMemo(() => {
    let list = notifications;
    if (activeTab === 'unread') {
      list = list.filter((n) => !n.isRead);
    }
    if (typeFilter !== 'all') {
      list = list.filter((n) => (n.type || 'system') === typeFilter);
    }
    const copy = [...list];
    const ts = (n) => new Date(n.createdAt || 0).getTime() || 0;
    if (sortBy === 'oldest') {
      copy.sort((a, b) => ts(a) - ts(b));
    } else if (sortBy === 'unread') {
      copy.sort((a, b) => Number(Boolean(a.isRead)) - Number(Boolean(b.isRead)) || ts(b) - ts(a));
    } else if (sortBy === 'type') {
      copy.sort((a, b) => String(a.type || 'system').localeCompare(String(b.type || 'system')) || ts(b) - ts(a));
    } else {
      copy.sort((a, b) => ts(b) - ts(a));
    }
    return copy;
  }, [notifications, activeTab, typeFilter, sortBy]);

  const groupedNotifications = useMemo(() => {
    if (sortBy === 'type') {
      const groups = [];
      const byType = new Map();
      filteredAndSorted.forEach((n) => {
        const key = (NOTIFICATION_TYPE_META[n.type || 'system'] || NOTIFICATION_TYPE_META.system).label;
        if (!byType.has(key)) {
          const entry = { label: key, items: [] };
          byType.set(key, entry);
          groups.push(entry);
        }
        byType.get(key).items.push(n);
      });
      return groups;
    }

    const groups = [];
    const byDay = new Map();
    filteredAndSorted.forEach((n) => {
      const label = getDayBucket(n.createdAt);
      if (!byDay.has(label)) {
        const entry = { label, items: [] };
        byDay.set(label, entry);
        groups.push(entry);
      }
      byDay.get(label).items.push(n);
    });
    return groups;
  }, [filteredAndSorted, sortBy]);

  const openNotification = (n) => {
    const id = n._id || n.id;
    if (!n.isRead) markAsRead(id);
    const target = getNotificationTarget(n);
    if (target) navigate(target);
  };

  const unreadBadgeText = unreadCount > 0 ? `${unreadCount} unread` : 'All caught up';

  return (
    <CustomerPortalLayout activeKey="notifications" pageTitle="Notifications">
      <div className="space-y-4">
        {/* Desktop Header (mobile uses sticky/top PageHeader "Notifications" to avoid duplicate titles) */}
        <div className="hidden md:flex items-center justify-between gap-4">
          <div className="min-w-0">
            <PortalHeading className="text-2xl font-semibold text-gray-900 tracking-tight">
              Notifications
            </PortalHeading>
            <p className="text-sm text-gray-500 mt-0.5 tabular-nums">{unreadBadgeText}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {unreadCount > 0 && (
              <Button size="sm" variant="tonal" icon={FiCheck} onClick={() => markAllAsRead()}>
                Mark all read
              </Button>
            )}
            <IconButton
              icon={FiRefreshCw}
              label="Refresh notifications"
              size={36}
              className="bg-white border border-gray-200 hover:bg-gray-50"
              onClick={() => fetchNotifications(1)}
            />
          </div>
        </div>

        {/* Unified Notification Inbox Container */}
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200/90 overflow-hidden">
          {/* Single Compact Toolbar */}
          <div className="px-4 sm:px-5 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5" role="group" aria-label="Filter notifications by read state">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={cx(
                  'h-8 px-3 rounded-full text-xs font-semibold transition-colors tabular-nums',
                  activeTab === 'all'
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
                )}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('unread')}
                className={cx(
                  'h-8 px-3 rounded-full text-xs font-semibold transition-colors tabular-nums inline-flex items-center gap-1.5',
                  activeTab === 'unread'
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
                )}
              >
                <span>Unread</span>
                {unreadCount > 0 && (
                  <span
                    className={cx(
                      'px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none',
                      activeTab === 'unread' ? 'bg-white/20 text-white' : 'bg-primary-100 text-primary-800',
                    )}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 w-full sm:w-auto sm:ml-auto">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllAsRead()}
                  className="md:hidden mr-auto sm:mr-0 h-8 px-2.5 rounded-lg text-xs font-semibold text-primary-700 bg-primary-50/70 hover:bg-primary-50 transition-colors whitespace-nowrap"
                >
                  Mark all read
                </button>
              )}
              <select
                id="notif-sort"
                aria-label="Sort notifications"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="h-8 rounded-lg border border-gray-200 bg-[#FAFAF8] px-2.5 text-xs font-medium text-gray-700 focus:border-primary-600 focus:outline-none"
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="unread">Unread first</option>
                <option value="type">By category</option>
              </select>
              <button
                type="button"
                onClick={() => fetchNotifications(1)}
                aria-label="Refresh notifications"
                className="md:hidden w-8 h-8 rounded-lg border border-gray-200 bg-[#FAFAF8] text-gray-600 hover:text-gray-900 inline-flex items-center justify-center"
              >
                <FiRefreshCw className={cx('w-3.5 h-3.5', isLoading && 'animate-spin')} />
              </button>
            </div>
          </div>

          {/* Category Filter Strip (only shown when multiple notification types exist) */}
          {availableTypes.length > 1 && (
            <div className="px-4 sm:px-5 py-2 border-b border-gray-100 bg-[#FAFAF8]/60 flex items-center gap-1.5 overflow-x-auto scrollbar-hide" role="group" aria-label="Filter by category">
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className={cx(
                  'h-7 px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors',
                  typeFilter === 'all' ? 'bg-primary-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:text-gray-900',
                )}
              >
                All updates
              </button>
              {availableTypes.map((type) => {
                const meta = NOTIFICATION_TYPE_META[type] || NOTIFICATION_TYPE_META.system;
                const selected = typeFilter === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setTypeFilter(type)}
                    className={cx(
                      'h-7 px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors',
                      selected ? 'bg-primary-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:text-gray-900',
                    )}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* List Body */}
          {isLoading && !notifications.length ? (
            <div className="p-4 sm:p-5 space-y-3">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
            </div>
          ) : !filteredAndSorted.length ? (
            <div className="p-6">
              <EmptyState
                icon={FiBell}
                title={activeTab === 'unread' ? 'No unread updates' : 'No notifications yet'}
                body={
                  typeFilter !== 'all'
                    ? 'Nothing matches the selected category.'
                    : 'Order confirmations, dispatch updates, and support messages will show up here.'
                }
                action={
                  (activeTab !== 'all' || typeFilter !== 'all') && (
                    <Button
                      variant="outlined"
                      size="sm"
                      onClick={() => {
                        setActiveTab('all');
                        setTypeFilter('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <div>
              {groupedNotifications.map((group) => (
                <div key={group.label}>
                  <div className="px-4 sm:px-5 py-2 bg-[#FAFAF8] border-y border-gray-100 first:border-t-0 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      {group.label}
                    </span>
                  </div>

                  <div className="divide-y divide-gray-100">
                    {group.items.map((n) => {
                      const id = n._id || n.id;
                      const typeKey = n.type || 'system';
                      const meta = NOTIFICATION_TYPE_META[typeKey] || NOTIFICATION_TYPE_META.system;
                      const TypeIcon = meta.icon;
                      const target = getNotificationTarget(n);
                      const timeLabel = formatNotifTime(n.createdAt);

                      return (
                        <div
                          key={id}
                          className={cx(
                            'group relative flex items-start gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 transition-colors min-w-0',
                            !n.isRead ? 'bg-primary-50/35 hover:bg-primary-50/55' : 'bg-white hover:bg-gray-50/80',
                          )}
                        >
                          <div className="relative flex-shrink-0 mt-0.5">
                            <span className={cx('w-9 h-9 rounded-full flex items-center justify-center', meta.tone)}>
                              <TypeIcon className="w-4 h-4" aria-hidden />
                            </span>
                            {!n.isRead && (
                              <span
                                className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-primary-600 ring-2 ring-white"
                                aria-label="Unread"
                              />
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <button
                              type="button"
                              className="w-full text-left block min-w-0"
                              onClick={() => openNotification(n)}
                            >
                              <div className="flex items-baseline justify-between gap-3">
                                <p className={cx('text-sm leading-5 break-words min-w-0', !n.isRead ? 'font-semibold text-gray-900' : 'font-medium text-gray-900')}>
                                  {n.title}
                                </p>
                                {timeLabel && (
                                  <span className="text-[11px] text-gray-400 tabular-nums whitespace-nowrap flex-shrink-0">
                                    {timeLabel}
                                  </span>
                                )}
                              </div>
                              {n.message && (
                                <p className="mt-1 text-[13px] text-gray-600 leading-relaxed break-words">
                                  {n.message}
                                </p>
                              )}
                            </button>

                            <div className="mt-2 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {target && (
                                  <button
                                    type="button"
                                    onClick={() => openNotification(n)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:text-primary-800"
                                  >
                                    <span>View details</span>
                                    <FiChevronRight className="w-3.5 h-3.5" aria-hidden />
                                  </button>
                                )}
                                {!n.isRead && (
                                  <button
                                    type="button"
                                    onClick={() => markAsRead(id)}
                                    className="text-xs font-medium text-gray-500 hover:text-gray-900 transition-colors"
                                  >
                                    Mark as read
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                aria-label="Delete notification"
                                onClick={() => removeNotification(id)}
                                className="w-7 h-7 -mr-1 rounded-lg text-gray-400 hover:text-discount-600 hover:bg-discount-50 inline-flex items-center justify-center transition-colors sm:opacity-75 sm:group-hover:opacity-100"
                              >
                                <FiTrash2 className="w-3.5 h-3.5" aria-hidden />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {hasMore && notifications.length > 0 && (
          <div className="pt-1 flex justify-center">
            <Button variant="outlined" size="sm" loading={isLoading} onClick={() => fetchNotifications(page + 1)}>
              Load earlier updates
            </Button>
          </div>
        )}
      </div>
    </CustomerPortalLayout>
  );
};
