import { Suspense, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  FiLogOut,
  FiTruck,
  FiPackage,
  FiHome,
  FiUser,
  FiMenu,
  FiBell,
  FiTrendingUp,
  FiX,
  FiChevronDown,
  FiCheck,
  FiShield,
} from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useDeliveryAuthStore } from '../../store/deliveryStore';
import { useDeliveryNotificationStore } from '../../store/deliveryNotificationStore';
import DeliveryBottomNav from './DeliveryBottomNav';
import BottomSheet from '../BottomSheet';
import { DUTY_STATES, getDutyStateMeta } from '../../utils/deliveryUi';
import { useRealtimeStream } from '../../../../shared/utils/realtime';
import { RouteContentSkeleton } from '../../../../shared/components/SmoothOutlet';
import { appLogo } from '../../../../data/logos';

const NAV_ITEMS = [
  { icon: FiHome, label: 'Today', fullLabel: 'Dashboard', path: '/delivery/dashboard' },
  { icon: FiPackage, label: 'Orders', fullLabel: 'Orders & Pickups', path: '/delivery/orders' },
  { icon: FiTrendingUp, label: 'Earnings', fullLabel: 'Earnings & COD', path: '/delivery/earnings' },
  { icon: FiBell, label: 'Alerts', fullLabel: 'Notifications', path: '/delivery/notifications' },
  { icon: FiUser, label: 'Profile', fullLabel: 'Profile & Vehicle', path: '/delivery/profile' },
];

const DeliveryLayout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { deliveryBoy, updateStatus, isUpdatingStatus, logout } = useDeliveryAuthStore();
  const { unreadCount, fetchNotifications } = useDeliveryNotificationStore();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dutySheetOpen, setDutySheetOpen] = useState(false);

  useEffect(() => {
    fetchNotifications(1, true);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchNotifications(1, true);
    }, 60000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  // Update unread badge and alerts immediately when delivery events arrive.
  useRealtimeStream(
    'delivery',
    () => {
      fetchNotifications(1, true);
    },
    { enabled: true, events: ['order:update', 'return:update', 'cash:update'] }
  );

  const handleLogout = () => {
    setDrawerOpen(false);
    logout();
    toast.success('Logged out successfully');
    navigate('/delivery/login');
  };

  const handleDutySelect = async (nextStatus) => {
    if (isUpdatingStatus) return;
    if (deliveryBoy?.status === nextStatus) {
      setDutySheetOpen(false);
      return;
    }
    try {
      await updateStatus(nextStatus);
      toast.success(`Shift status changed to ${nextStatus}`);
      setDutySheetOpen(false);
    } catch {
      // Error toast already handled by API interceptor.
    }
  };

  const currentDuty = deliveryBoy?.status || 'offline';
  const dutyMeta = getDutyStateMeta(currentDuty);

  const isNavItemActive = (path) =>
    location.pathname === path ||
    (path === '/delivery/orders' && location.pathname.startsWith('/delivery/orders/'));

  const mobileDrawerPortal =
    typeof document !== 'undefined' &&
    createPortal(
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-black/55 backdrop-blur-[2px] z-[10000]"
            />
            <motion.aside
              initial={{ x: -310 }}
              animate={{ x: 0 }}
              exit={{ x: -310 }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className="fixed left-0 top-0 bottom-0 w-[290px] max-w-[85vw] bg-white border-r border-gray-200 z-[10001] flex flex-col"
              style={{
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
              }}
            >
              {/* Rider Identity Card */}
              <div className="p-4 border-b border-primary-100 bg-gradient-to-br from-[#F7F9FF] via-white to-[#E9EEFC] text-gray-900">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-primary-600 text-white flex items-center justify-center flex-shrink-0 font-bold text-base shadow-sm">
                      {deliveryBoy?.name?.charAt(0)?.toUpperCase() || <FiTruck className="text-lg" />}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-semibold text-sm text-gray-900 truncate">
                        {deliveryBoy?.name || 'Delivery Partner'}
                      </h2>
                      <p className="text-[11px] text-gray-600 truncate">{deliveryBoy?.email}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="w-9 h-9 rounded-xl bg-white/80 border border-primary-100 text-gray-600 hover:bg-primary-50 hover:text-primary-700 flex items-center justify-center transition-colors"
                    aria-label="Close menu"
                  >
                    <FiX className="text-lg" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-primary-100/80">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setDutySheetOpen(true);
                    }}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition-colors ${dutyMeta.badgeClass}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${dutyMeta.dotClass} ${
                        currentDuty === 'available' ? 'animate-pulse' : ''
                      }`}
                    />
                    <span>{dutyMeta.label}</span>
                    <FiChevronDown className="w-3.5 h-3.5 opacity-80" />
                  </button>
                  {deliveryBoy?.vehicleType && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/90 border border-primary-100 text-[11px] text-primary-800 font-medium truncate">
                      {deliveryBoy.vehicleType}
                      {deliveryBoy.vehicleNumber ? ` · ${deliveryBoy.vehicleNumber}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* Navigation Links */}
              <nav className="p-3 flex-1 overflow-y-auto space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item.path);
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        navigate(item.path);
                        setDrawerOpen(false);
                      }}
                      className={`w-full h-11 flex items-center gap-3 px-3.5 rounded-xl text-sm transition-colors ${
                        active
                          ? 'bg-primary-50 text-primary-700 font-semibold'
                          : 'text-gray-700 hover:bg-gray-100 font-medium'
                      }`}
                    >
                      <Icon className="text-lg flex-shrink-0" />
                      <span className="truncate">{item.fullLabel}</span>
                      {item.path === '/delivery/notifications' && unreadCount > 0 && (
                        <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Safety / Logout Footer */}
              <div className="p-3 border-t border-gray-100 space-y-2">
                <div className="px-3 py-2 rounded-xl bg-[#F4F3F0] flex items-center gap-2 text-[11px] text-gray-600">
                  <FiShield className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span>Live dispatch stream connected</span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full h-11 flex items-center justify-center gap-2.5 px-3.5 rounded-xl text-sm font-semibold bg-red-50 text-red-700 hover:bg-red-100 transition-colors"
                >
                  <FiLogOut className="text-base" />
                  <span>Sign Out</span>
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>,
      document.body
    );

  return (
    <div className="min-h-[100dvh] bg-[#F4F3F0]">
      {/* App Header: crisp ink-accented light bar on mobile & desktop */}
      <header
        className="sticky top-0 md:fixed md:top-0 md:left-0 md:right-0 z-[9990] bg-white/95 backdrop-blur-md border-t-2 border-t-primary-600 border-b border-primary-100/90 shadow-[0_2px_16px_-6px_rgba(48,73,194,0.12)]"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between px-3 sm:px-4 h-14 md:h-16 gap-2.5">
          {/* Left: Hamburger (mobile) + Logo + Rider Hub Pill */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="md:hidden w-10 h-10 -ml-1 rounded-xl border border-gray-200/80 bg-[#FAFAF8] hover:bg-primary-50 hover:border-primary-200 text-gray-700 hover:text-primary-700 flex items-center justify-center active:scale-95 transition-all"
              aria-label="Open menu"
            >
              <FiMenu className="text-xl" />
            </button>

            <Link to="/delivery/dashboard" className="flex items-center gap-2 min-w-0">
              {appLogo?.src ? (
                <img
                  src={appLogo.src}
                  alt={appLogo.alt || 'BigMol'}
                  className="h-5 sm:h-6 w-auto object-contain flex-shrink-0"
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              ) : (
                <span className="font-bold text-base text-gray-900 tracking-tight">BigMol</span>
              )}
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-200/80 text-[11px] font-semibold whitespace-nowrap">
                <FiTruck className="text-[11px] text-primary-600" />
                <span>Rider Hub</span>
              </span>
            </Link>
          </div>

          {/* Center: Desktop Nav inside subtle paper tray */}
          <nav className="hidden md:flex items-center gap-1 p-1 rounded-2xl bg-[#F4F3F0] border border-gray-200/80">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(item.path);
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm transition-all ${
                    active
                      ? 'bg-white text-primary-700 font-semibold border border-primary-100 shadow-sm'
                      : 'text-gray-600 hover:bg-white/60 hover:text-gray-900 font-medium border border-transparent'
                  }`}
                >
                  <Icon className={`text-base ${active ? 'text-primary-600' : ''}`} />
                  <span>{item.label}</span>
                  {item.path === '/delivery/notifications' && unreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Interactive 1-Tap Duty Pill + Mobile Alerts Bell + Desktop Rider Avatar / Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => setDutySheetOpen(true)}
              aria-label="Change shift status"
              className={`h-9 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-full border text-xs font-semibold transition-[transform,background-color,border-color] duration-200 active:scale-95 ${dutyMeta.badgeClass}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${dutyMeta.dotClass} ${
                  currentDuty === 'available' ? 'animate-pulse' : ''
                }`}
              />
              <span>{dutyMeta.shortLabel}</span>
              <FiChevronDown className="w-3.5 h-3.5 opacity-75" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/delivery/notifications')}
              aria-label="Notifications"
              className="md:hidden relative w-10 h-10 rounded-xl border border-gray-200/80 bg-[#FAFAF8] text-gray-700 hover:bg-primary-50 hover:text-primary-700 flex items-center justify-center transition-colors"
            >
              <FiBell className="text-lg" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('/delivery/profile')}
              title={deliveryBoy?.name || 'Partner Profile'}
              aria-label="Partner Profile"
              className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary-50 border border-primary-200 text-primary-700 hover:bg-primary-100 font-bold text-xs transition-colors"
            >
              {deliveryBoy?.name?.charAt(0)?.toUpperCase() || <FiUser className="text-base" />}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-xl border border-gray-200/80 bg-[#FAFAF8] text-gray-500 hover:text-red-600 hover:bg-red-50 hover:border-red-200 transition-colors"
            >
              <FiLogOut className="text-base" />
            </button>
          </div>
        </div>
      </header>

      {mobileDrawerPortal}

      {/* Shift Duty Switcher Sheet */}
      <BottomSheet
        isOpen={dutySheetOpen}
        onClose={() => setDutySheetOpen(false)}
        title="Shift Duty Status"
        subtitle="Switch how new delivery and return pickups are routed to you."
      >
        <div className="space-y-2.5">
          {DUTY_STATES.map((state) => {
            const active = currentDuty === state.key;
            return (
              <button
                key={state.key}
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => handleDutySelect(state.key)}
                className={`w-full text-left p-3.5 rounded-2xl border transition-[transform,background-color,border-color,box-shadow] duration-200 active:scale-[0.99] flex items-center justify-between gap-3 disabled:opacity-60 ${
                  active
                    ? 'border-primary-600 bg-primary-50/90 text-gray-900 ring-1 ring-primary-600'
                    : 'border-gray-200 bg-white hover:border-primary-300 text-gray-900'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-3 h-3 rounded-full mt-1 flex-shrink-0 ${state.dotClass} ${
                      state.key === 'available' ? 'animate-pulse' : ''
                    }`}
                  />
                  <div className="min-w-0">
                    <p className={`text-sm font-bold ${active ? 'text-primary-900' : 'text-gray-900'}`}>
                      {state.label}
                    </p>
                    <p className={`text-xs mt-0.5 ${active ? 'text-primary-700' : 'text-gray-500'}`}>
                      {state.hint}
                    </p>
                  </div>
                </div>
                {active && (
                  <span className="w-6 h-6 rounded-full bg-primary-600 text-white flex items-center justify-center flex-shrink-0">
                    <FiCheck className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Main Content Container */}
      <main className="max-w-5xl mx-auto md:pt-16 pb-[calc(78px+env(safe-area-inset-bottom,0px))] md:pb-10">
        <Suspense fallback={<RouteContentSkeleton compact />}>
          <Outlet />
        </Suspense>
      </main>

      {/* Mobile Bottom Navigation */}
      <DeliveryBottomNav />
    </div>
  );
};

export default DeliveryLayout;
