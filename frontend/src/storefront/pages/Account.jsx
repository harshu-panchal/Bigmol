import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiBell,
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
  FiArrowRight,
  FiPhone,
  FiMail,
  FiCopy,
  FiCheck,
  FiPlus,
  FiUser,
  FiFileText,
} from 'react-icons/fi';
import { useAuthStore } from '../../shared/store/authStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useOrderStore } from '../../shared/store/orderStore';
import { useCartStore } from '../../shared/store/useStore';
import { useUserNotificationStore } from '../../modules/UserApp/store/userNotificationStore';
import { formatPrice } from '../../shared/utils/helpers';
import { customerOrderStatus, formatDate, hasVariants } from '../lib/catalog';
import { useRealtimeStream } from '../../shared/utils/realtime';
import { withMediaWidth } from '../../shared/utils/mediaUrl';
import { AddressForm, AddressSummary, EMPTY_ADDRESS, OrderStamp, validateAddress } from '../components/Blocks';
import { Button, EmptyState, IconButton, Input, PortalHeading, Sheet, Skeleton, cx } from '../ui';
import { useFeature } from '../lib/storeSettings';
import CustomerPortalLayout from '../components/CustomerPortalLayout';
import { useQuery } from '@tanstack/react-query';
import api from '../../shared/utils/api';
import { unwrap } from '../lib/catalog';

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
  const { user, logout, updateProfile } = useAuthStore();
  const wishCount = useWishlistStore((s) => s.getItemCount());
  const wishlistOn = useFeature('wishlistEnabled');
  const { addresses, fetchAddresses, hasFetched: addressesHasFetched } = useAddressStore();
  const { fetchUserOrders, getAllOrders, orderPagination, hasFetched: ordersHasFetched } = useOrderStore();
  const ensureHydrated = useUserNotificationStore((s) => s.ensureHydrated);
  const unreadCount = useUserNotificationStore((s) => s.unreadCount);

  const [profile, setProfile] = useState({ name: user?.name || '', phone: user?.phone || '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);

  useEffect(() => {
    ensureHydrated?.();
    if (user?.id) {
      if (!ordersHasFetched) fetchUserOrders(1, 20).catch(() => null);
      if (!addressesHasFetched) fetchAddresses().catch(() => null);
    }
  }, [ensureHydrated, user?.id, ordersHasFetched, addressesHasFetched, fetchUserOrders, fetchAddresses]);

  useRealtimeStream(
    'user',
    () => {
      if (user?.id) fetchUserOrders(1, 20).catch(() => null);
    },
    { enabled: Boolean(user?.id) },
  );

  useEffect(() => {
    setProfile({ name: user?.name || '', phone: user?.phone || '' });
  }, [user?.name, user?.phone]);

  const allOrders = getAllOrders(user?.id || null);
  const ordersTotal = Math.max(Number(orderPagination?.total || 0), allOrders.length);
  const recentOrder = allOrders?.[0] || null;
  const recentOrderStatus = recentOrder ? customerOrderStatus(recentOrder) : null;
  const recentOrderOtp = recentOrder
    ? recentOrder.deliveryCode || (recentOrder.vendorItems || []).find((g) => g.deliveryCode)?.deliveryCode
    : null;
  const recentOrderCta =
    recentOrderStatus === 'awaiting_payment'
      ? 'Complete payment'
      : ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery'].includes(recentOrderStatus)
        ? 'Track shipment'
        : 'View order details';

  const defaultAddress = addresses?.find((a) => a.isDefault) || addresses?.[0] || null;
  const returnedCount = allOrders.filter((o) => customerOrderStatus(o) === 'returned').length;
  const inProgressCount = allOrders.filter((o) =>
    ['awaiting_payment', 'pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery'].includes(
      customerOrderStatus(o),
    ),
  ).length;

  const firstName = user?.name ? user.name.split(' ')[0] : 'Shopper';
  const initial = (user?.name || 'U').trim().charAt(0).toUpperCase();

  const saveProfile = async () => {
    if (!profile.name.trim()) return toast.error('Enter your name');
    setSavingProfile(true);
    try {
      await updateProfile({ name: profile.name.trim(), ...(user?.phone ? {} : { phone: profile.phone.trim() }) });
      toast.success('Profile details updated');
      setEditProfileOpen(false);
    } catch (err) {
      toast.error(err.message || 'Could not save your details');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleMobileLogout = () => {
    logout();
    toast.success('Signed out of your account');
    navigate('/');
  };

  const quickShortcuts = [
    {
      key: 'orders',
      label: 'Orders',
      hint: `${ordersTotal} ${ordersTotal === 1 ? 'order' : 'orders'}`,
      to: '/orders',
      icon: FiPackage,
      tone: 'bg-primary-50 text-primary-700',
    },
    wishlistOn
      ? {
          key: 'wishlist',
          label: 'Wishlist',
          hint: `${wishCount || 0} saved`,
          to: '/wishlist',
          icon: FiHeart,
          tone: 'bg-rose-50 text-rose-600',
        }
      : {
          key: 'returns',
          label: 'Returns',
          hint: returnedCount > 0 ? `${returnedCount} returned` : 'View returns',
          to: '/orders?tab=returned',
          icon: FiRotateCcw,
          tone: 'bg-amber-50 text-amber-700',
        },
    {
      key: 'addresses',
      label: 'Addresses',
      hint: `${addresses?.length || 0} saved`,
      to: '/addresses',
      icon: FiMapPin,
      tone: 'bg-amber-50 text-amber-700',
    },
    {
      key: 'help',
      label: 'Help',
      hint: 'FAQs & support',
      to: '/help',
      icon: FiHelpCircle,
      tone: 'bg-gray-100 text-gray-700',
    },
  ];

  const accountMenuRows = [
    {
      key: 'notifications',
      label: 'Notifications',
      subtitle: 'Order & account alerts',
      icon: FiBell,
      to: '/notifications',
      badge: unreadCount > 0 ? `${unreadCount} new` : null,
      badgeTone: 'primary',
    },
    wishlistOn && {
      key: 'returns',
      label: 'Returns & Refunds',
      subtitle: 'Returns & refund status',
      icon: FiRotateCcw,
      to: '/orders?tab=returned',
      badge: returnedCount > 0 ? returnedCount : null,
    },
    {
      key: 'wallet',
      label: 'Wallet',
      subtitle: 'Balance & refund credits',
      icon: FiCreditCard,
      to: '/wallet',
    },
    {
      key: 'edit-profile',
      label: 'Profile Details',
      subtitle: user?.phone ? 'Name & phone number' : 'Add phone number & update name',
      icon: FiUser,
      onClick: () => setEditProfileOpen(true),
    },
    {
      key: 'password',
      label: 'Password & Security',
      subtitle: 'Change password & active session',
      icon: FiShield,
      to: '/security',
    },
    {
      key: 'policies',
      label: 'Policies',
      subtitle: 'Terms, privacy, returns & refunds',
      icon: FiFileText,
      to: '/terms-conditions',
    },
  ].filter(Boolean);

  const summaryMetrics = [
    {
      key: 'orders',
      label: 'Orders & Shipments',
      value: ordersTotal,
      hint: inProgressCount > 0 ? `${inProgressCount} in progress` : 'View order history',
      to: '/orders',
      icon: FiPackage,
      tone: 'bg-primary-50 text-primary-700',
    },
    wishlistOn && {
      key: 'wishlist',
      label: 'Saved Wishlist',
      value: wishCount || 0,
      hint: wishCount > 0 ? 'Ready for later' : 'Browse saved goods',
      to: '/wishlist',
      icon: FiHeart,
      tone: 'bg-rose-50 text-rose-600',
    },
    {
      key: 'addresses',
      label: 'Delivery Addresses',
      value: addresses?.length || 0,
      hint: defaultAddress ? 'Default destination set' : 'Add shipping address',
      to: '/addresses',
      icon: FiMapPin,
      tone: 'bg-amber-50 text-amber-700',
    },
    {
      key: 'notifications',
      label: 'Unread Alerts',
      value: unreadCount || 0,
      hint: unreadCount > 0 ? 'Order & account updates' : 'All caught up',
      to: '/notifications',
      icon: FiBell,
      tone: 'bg-emerald-50 text-emerald-700',
    },
  ].filter(Boolean);

  return (
    <CustomerPortalLayout activeKey="profile" pageTitle="My Account">
      {/* Mobile & Tablet (< lg) */}
      <div className="lg:hidden space-y-4">
        {/* Identity Header */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-200/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-primary-50 text-primary-700 text-lg sm:text-xl font-bold flex items-center justify-center border border-primary-100 flex-shrink-0" aria-hidden>
              {initial}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-base sm:text-lg font-semibold text-gray-900 truncate">{user?.name || firstName}</p>
              {user?.email && <p className="text-xs sm:text-sm text-gray-500 truncate mt-0.5">{user.email}</p>}
              {user?.phone ? (
                <p className="text-xs text-gray-600 truncate mt-0.5 tabular-nums">{user.phone}</p>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(true)}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline"
                >
                  <FiPlus className="w-3 h-3" aria-hidden />
                  <span>Add phone number</span>
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditProfileOpen(true)}
            className="h-8 px-3 rounded-full border border-gray-200 bg-[#FAFAF8] hover:bg-gray-100 text-xs font-semibold text-gray-700 flex-shrink-0 transition-colors"
          >
            Edit
          </button>
        </div>

        {/* 2x2 Quick Shortcuts Grid (4-col on tablet sm+) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          {quickShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                to={item.to}
                className="bg-white rounded-2xl p-2.5 xs:p-3.5 border border-gray-200/90 hover:border-primary-300 transition-colors flex items-center gap-2 xs:gap-3 min-w-0"
              >
                <span className={cx('w-8 h-8 xs:w-9 xs:h-9 rounded-xl flex items-center justify-center flex-shrink-0', item.tone)}>
                  <Icon className="w-4 h-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] xs:text-sm font-semibold text-gray-900 truncate">{item.label}</p>
                  <p className="text-[11px] text-gray-500 truncate tabular-nums">{item.hint}</p>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Latest Order Glance (+ Default Address side-by-side on tablet md+) */}
        {(recentOrder || defaultAddress) && (
          <div className={cx('grid grid-cols-1 gap-3', recentOrder && defaultAddress && 'md:grid-cols-2')}>
            {recentOrder && (
              <Link
                to={`/orders/${recentOrder.orderId || recentOrder.id}`}
                className="bg-white rounded-2xl p-4 border border-gray-200/90 hover:border-primary-300 transition-colors block min-w-0"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    Latest Order
                  </span>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <OrderStamp status={recentOrderStatus} />
                    <FiChevronRight className="w-4 h-4 text-gray-400" aria-hidden />
                  </div>
                </div>

                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#FAF9F6] border border-gray-200/80 overflow-hidden flex items-center justify-center flex-shrink-0">
                    {recentOrder.items?.[0]?.image ? (
                      <img src={withMediaWidth(recentOrder.items[0].image, 320)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                    ) : (
                      <FiShoppingBag className="w-4 h-4 text-gray-400" aria-hidden />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900 truncate">
                      {recentOrder.items?.[0]?.name || `#${recentOrder.orderId || recentOrder.id}`}
                    </p>
                    <p className="text-xs text-gray-500 truncate mt-0.5 tabular-nums">
                      {formatPrice(recentOrder.total || 0)} · {formatDate(recentOrder.createdAt || recentOrder.date)}
                    </p>
                  </div>
                </div>

                {recentOrderStatus === 'shipped' && recentOrderOtp && (
                  <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-primary-800">Delivery OTP</span>
                    <span className="font-mono font-bold tracking-widest text-primary-700">{recentOrderOtp}</span>
                  </div>
                )}
              </Link>
            )}

            {defaultAddress && (
              <Link
                to="/addresses"
                className={cx(
                  'bg-white rounded-2xl p-4 border border-gray-200/90 hover:border-primary-300 transition-colors min-w-0',
                  recentOrder ? 'hidden md:block' : 'block',
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    Default Address
                  </span>
                  <FiChevronRight className="w-4 h-4 text-gray-400" aria-hidden />
                </div>
                <p className="text-sm font-semibold text-gray-900 truncate">
                  {defaultAddress.name || defaultAddress.label || 'Primary address'}
                </p>
                <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                  {[defaultAddress.address, defaultAddress.city, defaultAddress.state, defaultAddress.zipCode]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </Link>
            )}
          </div>
        )}

        {/* Grouped Account & Alerts List */}
        <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden">
          <div className="px-4 py-2.5 bg-[#FAFAF8] border-b border-gray-100">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              Account &amp; Preferences
            </span>
          </div>
          <nav className="divide-y divide-gray-100" aria-label="Account sections">
            {accountMenuRows.map((row) => {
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
                          row.badgeTone === 'primary'
                            ? 'bg-primary-100 text-primary-800'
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
          </nav>
        </div>

        {/* Standalone Sign Out */}
        <button
          type="button"
          onClick={handleMobileLogout}
          className="w-full h-12 rounded-2xl bg-white border border-gray-200/90 text-sm font-semibold text-discount-600 hover:bg-discount-50/70 active:bg-discount-50 transition-colors inline-flex items-center justify-center gap-2"
        >
          <FiLogOut className="w-4 h-4" aria-hidden />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Desktop (lg+): Clean Editorial Account Overview */}
      <div className="hidden lg:block space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <PortalHeading className="text-2xl font-semibold tracking-tight text-gray-900">
              Account Overview
            </PortalHeading>
            <p className="mt-1 text-sm text-gray-500 flex flex-wrap items-center gap-x-2">
              <span>{user?.name || firstName}</span>
              <span aria-hidden>·</span>
              {user?.phone ? (
                <span className="tabular-nums">{user.phone}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(true)}
                  className="font-medium text-primary-700 hover:underline"
                >
                  Add phone number
                </button>
              )}
            </p>
          </div>
          <Button variant="outlined" size="sm" icon={FiEdit3} onClick={() => setEditProfileOpen(true)}>
            Edit Profile
          </Button>
        </div>

        {/* Live Summary Strip */}
        <div className={cx('grid gap-3.5', wishlistOn ? 'grid-cols-4' : 'grid-cols-3')}>
          {summaryMetrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <Link
                key={metric.key}
                to={metric.to}
                className="bg-white rounded-2xl p-4 border border-gray-200/90 hover:border-primary-300 transition-colors flex flex-col justify-between group min-w-0"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={cx('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', metric.tone)}>
                    <Icon className="w-4 h-4" aria-hidden />
                  </span>
                  <FiChevronRight
                    className="w-4 h-4 text-gray-300 group-hover:text-primary-600 transition-colors"
                    aria-hidden
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-2xl font-bold text-gray-900 group-hover:text-primary-700 transition-colors tabular-nums">
                    {metric.value}
                  </p>
                  <p className="text-xs font-semibold text-gray-800 mt-1 truncate">{metric.label}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5 truncate">{metric.hint}</p>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Latest Order & Primary Address */}
        <div className="grid grid-cols-12 gap-5 items-stretch">
          <div className="col-span-7 bg-white rounded-2xl border border-gray-200/90 flex flex-col justify-between min-w-0 overflow-hidden">
            <div>
              <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-primary-50 text-primary-700 flex items-center justify-center flex-shrink-0">
                    <FiPackage className="w-4 h-4" aria-hidden />
                  </span>
                  <h2 className="text-sm font-semibold text-gray-900">Latest Order</h2>
                </div>
                <Link
                  to="/orders"
                  className="text-xs font-semibold text-primary-700 hover:underline inline-flex items-center gap-1 flex-shrink-0"
                >
                  <span>All orders</span>
                  <FiArrowRight className="w-3 h-3" aria-hidden />
                </Link>
              </div>

              <div className="p-5">
                {recentOrder ? (
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-gray-200/80 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-bold text-gray-900 break-all">
                          #{recentOrder.orderId || recentOrder.id}
                        </span>
                        <OrderStamp status={recentOrderStatus} />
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
                              <img src={withMediaWidth(item.image, 320)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            ) : (
                              <FiShoppingBag className="w-4 h-4 text-gray-400" aria-hidden />
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-gray-900 truncate">
                          {recentOrder.items?.[0]?.name || 'Order items'}
                        </p>
                        {(recentOrder.items?.length || 0) > 1 && (
                          <p className="text-xs text-gray-500">
                            + {recentOrder.items.length - 1} more {recentOrder.items.length - 1 === 1 ? 'item' : 'items'}
                          </p>
                        )}
                      </div>
                    </div>

                    {recentOrderStatus === 'shipped' && recentOrderOtp && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-primary-50 border border-primary-200 text-xs">
                        <span className="font-semibold text-primary-900">Delivery OTP Ready</span>
                        <span className="font-mono font-bold tracking-widest text-primary-700">{recentOrderOtp}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2.5 border-t border-gray-200/70 text-sm">
                      <span className="text-xs text-gray-500">Total Amount</span>
                      <span className="font-bold text-gray-900 tabular-nums">
                        {formatPrice(recentOrder.total || 0)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 px-4 bg-[#FAFAF8] rounded-xl border border-dashed border-gray-200">
                    <FiPackage className="w-9 h-9 text-gray-300 mx-auto mb-2" aria-hidden />
                    <p className="text-sm font-semibold text-gray-700">No orders placed yet</p>
                    <p className="text-xs text-gray-500 mt-1">Explore products and local stores across BigMol.</p>
                    <Link
                      to="/"
                      className="inline-block mt-3 px-4 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800"
                    >
                      Start Shopping
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {recentOrder && (
              <div className="px-5 pb-5">
                <Link
                  to={`/orders/${recentOrder.orderId || recentOrder.id}`}
                  className="block w-full text-center py-2.5 px-4 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold transition-colors"
                >
                  {recentOrderCta}
                </Link>
              </div>
            )}
          </div>

          <div className="col-span-5 bg-white rounded-2xl border border-gray-200/90 flex flex-col justify-between min-w-0 overflow-hidden">
            <div>
              <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center flex-shrink-0">
                    <FiMapPin className="w-4 h-4" aria-hidden />
                  </span>
                  <h2 className="text-sm font-semibold text-gray-900">Delivery Address</h2>
                </div>
                <Link
                  to="/addresses"
                  className="text-xs font-semibold text-primary-700 hover:underline inline-flex items-center gap-1 flex-shrink-0"
                >
                  <span>Manage</span>
                  <FiChevronRight className="w-3 h-3" aria-hidden />
                </Link>
              </div>

              <div className="p-5">
                {defaultAddress ? (
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-gray-200/80 space-y-2 text-sm min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900 truncate">{defaultAddress.name || 'Recipient'}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 flex-shrink-0">
                        Default
                      </span>
                    </div>
                    <AddressSummary address={defaultAddress} />
                  </div>
                ) : (
                  <div className="text-center py-8 px-4 bg-[#FAFAF8] rounded-xl border border-dashed border-gray-200">
                    <FiMapPin className="w-9 h-9 text-gray-300 mx-auto mb-2" aria-hidden />
                    <p className="text-sm font-semibold text-gray-700">No default address</p>
                    <p className="text-xs text-gray-500 mt-1">Save a delivery address for faster checkout.</p>
                    <Link
                      to="/addresses"
                      className="inline-block mt-3 px-4 py-2 rounded-xl bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800"
                    >
                      Add Address
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {defaultAddress && (
              <div className="px-5 pb-4 pt-1 flex items-center justify-between text-xs text-gray-500">
                <span>
                  {addresses.length > 1
                    ? `${addresses.length} saved delivery locations`
                    : 'Used as your default checkout address'}
                </span>
                <Link to="/addresses" className="font-medium text-primary-700 hover:underline">
                  Switch default
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Personal Details & Security / Support */}
        <div className="grid grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden min-w-0">
            <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2 min-w-0">
                <FiUser className="text-primary-700 flex-shrink-0" aria-hidden />
                <span className="truncate">Personal Details</span>
              </h2>
              <button
                type="button"
                onClick={() => setEditProfileOpen(true)}
                className="text-xs font-semibold text-primary-700 hover:underline flex-shrink-0"
              >
                Edit
              </button>
            </div>

            <div className="px-5 py-2 divide-y divide-gray-100 text-sm">
              <div className="flex items-center justify-between gap-3 py-3 min-w-0">
                <span className="text-gray-500 flex items-center gap-2 flex-shrink-0 text-xs">
                  <FiUser className="w-3.5 h-3.5 text-gray-400" aria-hidden /> Full Name
                </span>
                <span className="font-medium text-gray-900 truncate min-w-0">{user?.name || '—'}</span>
              </div>
              {user?.email && (
                <div className="flex items-center justify-between gap-3 py-3 min-w-0">
                  <span className="text-gray-500 flex items-center gap-2 flex-shrink-0 text-xs">
                    <FiMail className="w-3.5 h-3.5 text-gray-400" aria-hidden /> Email
                  </span>
                  <span className="font-medium text-gray-900 truncate min-w-0">{user.email}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 py-3 min-w-0">
                <span className="text-gray-500 flex items-center gap-2 flex-shrink-0 text-xs">
                  <FiPhone className="w-3.5 h-3.5 text-gray-400" aria-hidden /> Phone
                </span>
                {user?.phone ? (
                  <span className="font-medium text-gray-900 truncate min-w-0 tabular-nums">{user.phone}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditProfileOpen(true)}
                    className="text-xs font-semibold text-primary-700 hover:underline"
                  >
                    Add number
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden min-w-0">
            <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2 min-w-0">
                <FiShield className="text-emerald-600 flex-shrink-0" aria-hidden />
                <span className="truncate">Security &amp; Support</span>
              </h2>
              <Link to="/security" className="text-xs font-semibold text-primary-700 hover:underline flex-shrink-0">
                Security settings
              </Link>
            </div>

            <div className="px-5 py-2 divide-y divide-gray-100 text-sm">
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-xs text-gray-500">Password</span>
                <Link to="/security" className="text-xs font-semibold text-primary-700 hover:underline">
                  Change password
                </Link>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-xs text-gray-500">Returns &amp; Refunds</span>
                <Link to="/orders?tab=returned" className="text-xs font-semibold text-gray-800 hover:text-primary-700">
                  {returnedCount > 0 ? `${returnedCount} returned` : 'View returns'}
                </Link>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-xs text-gray-500">Help Desk</span>
                <Link to="/help" className="text-xs font-semibold text-gray-800 hover:text-primary-700">
                  Tickets &amp; FAQs
                </Link>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="text-xs text-gray-500">Policies</span>
                <span className="flex items-center gap-3 text-xs font-semibold text-gray-800">
                  <Link to="/terms-conditions" className="hover:text-primary-700">Terms</Link>
                  <Link to="/privacy-policy" className="hover:text-primary-700">Privacy</Link>
                  <Link to="/refund-policy" className="hover:text-primary-700">Refunds</Link>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile Sheet */}
      <Sheet
        open={editProfileOpen}
        onClose={() => setEditProfileOpen(false)}
        title="Edit Profile Details"
        footer={<Button size="lg" block loading={savingProfile} onClick={saveProfile}>Save Changes</Button>}
      >
        <div className="space-y-4">
          <Input
            label="Full Name"
            value={profile.name}
            onChange={(e) => setProfile({ ...profile, name: e.target.value })}
            autoComplete="name"
          />
          {user?.email && <Input label="Email" value={user.email} disabled hint="Contact support to change your email" />}
          <Input
            label="Phone Number"
            type="tel"
            value={profile.phone}
            onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
            autoComplete="tel"
            placeholder="Enter mobile number"
            disabled={Boolean(user?.phone)}
            hint={user?.phone ? 'Your registered mobile number cannot be changed.' : undefined}
          />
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

/* ---------------- Wallet ---------------- */

export const WalletPage = () => {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['wallet', page],
    queryFn: async () => unwrap(await api.get('/user/wallet', { params: { page, limit: 20 } })),
    placeholderData: (prev) => prev,
  });
  const transactions = data?.transactions || [];
  const pages = Number(data?.pagination?.pages || 1);

  return (
    <CustomerPortalLayout activeKey="wallet" pageTitle="Wallet">
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-200/90 space-y-5">
        <div className="pb-4 border-b border-gray-100">
          <PortalHeading className="text-lg sm:text-xl font-bold text-gray-900">Wallet</PortalHeading>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">Refunds for cash on delivery orders are added here. Use it at checkout.</p>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-gray-200 p-4">
            <p className="text-xs text-gray-500">Available balance</p>
            {isLoading && !data ? (
              <Skeleton className="h-8 w-32 mt-1 rounded-lg" />
            ) : (
              <p className="text-2xl font-bold text-gray-900 tabular-nums mt-0.5">{formatPrice(data?.balance || 0)}</p>
            )}
          </div>
          {Number(data?.pendingCredit || 0) > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs text-amber-800">Refund being reviewed</p>
              <p className="text-2xl font-bold text-amber-900 tabular-nums mt-0.5">{formatPrice(data.pendingCredit)}</p>
              <p className="text-xs text-amber-800 mt-1">Added to your wallet once approved.</p>
            </div>
          )}
        </div>

        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">History</h3>
          {isLoading && !data ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
          ) : !transactions.length ? (
            <p className="text-sm text-gray-500 py-6 text-center">No wallet activity yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
              {transactions.map((t) => (
                <li key={t.id} className="px-4 py-3 flex items-center justify-between gap-3 min-w-0">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-900 break-words">{t.reason || (t.type === 'credit' ? 'Credit' : 'Payment')}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {formatDate(t.date)}
                      {t.orderId ? <> · <Link to={`/orders/${t.orderId}`} className="hover:text-primary-700 hover:underline">{t.orderId}</Link></> : null}
                    </p>
                  </div>
                  <span className={cx('text-sm font-semibold tabular-nums flex-shrink-0', t.type === 'credit' ? 'text-success-600' : 'text-gray-900')}>
                    {t.type === 'credit' ? '+' : '−'}{formatPrice(t.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex justify-center gap-2 mt-4">
              <Button variant="outlined" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button variant="outlined" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          )}
        </div>
      </div>
    </CustomerPortalLayout>
  );
};

export const WishlistPage = () => {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { items, removeItem, fetchWishlist, isLoading } = useWishlistStore();
  const addItem = useCartStore((s) => s.addItem);

  useEffect(() => {
    if (isAuthenticated) fetchWishlist().catch(() => null);
  }, [isAuthenticated, fetchWishlist]);

  const move = (item) => {
    if (hasVariants(item)) {
      toast('Choose a size or option to add to cart');
      navigate(`/product/${item.id}`);
      return;
    }
    if (addItem({ ...item, quantity: 1 })) {
      removeItem(item.id);
      toast.success('Moved to cart');
    }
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
            action={<Button as={Link} to="/" variant="tonal">Explore Products</Button>}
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
  const { user, changePassword, logout } = useAuthStore();
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [showPw, setShowPw] = useState({ current: false, next: false, confirm: false });
  const [savingPw, setSavingPw] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const hasPassword = user?.hasPassword !== false;
  const strength = passwordStrength(pw.next);
  const pwMatches = Boolean(pw.next && pw.confirm && pw.next === pw.confirm);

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
    navigate('/');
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
              {hasPassword ? 'Manage your password and sign-in session' : 'Manage your sign-in session'}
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
              {user?.email ? <FiMail className="w-4 h-4" aria-hidden /> : <FiPhone className="w-4 h-4" aria-hidden />}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-gray-500">
                {user?.email ? 'Signed-in Email' : 'Signed-in Mobile'}
              </p>
              <p className="text-xs sm:text-sm font-semibold text-gray-900 truncate mt-0.5 tabular-nums">
                {user?.email || (user?.phone ? `+91 ${user.phone}` : '—')}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center flex-shrink-0">
              <FiLock className="w-4 h-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-gray-500">{hasPassword ? 'Password' : 'Login method'}</p>
              <p className="text-xs sm:text-sm font-semibold text-gray-900 mt-0.5">{hasPassword ? 'Active & Encrypted' : 'Mobile number and SMS code'}</p>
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

        {/* Change Password + Session */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Change Password Card (accounts made with a mobile code have no password) */}
          {hasPassword && <form onSubmit={savePassword} className="bg-white rounded-2xl border border-gray-200/90 p-5 sm:p-6 space-y-4">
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
          </form>}

          {/* Contact Details & Session Card */}
          <div className="space-y-5">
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
  const actionUrl = typeof n?.actionUrl === 'string' ? n.actionUrl.trim() : '';
  if (/^\/(?!\/)/.test(actionUrl)) return actionUrl;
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
