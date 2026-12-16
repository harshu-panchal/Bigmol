import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, matchPath, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FiBell, FiChevronDown, FiGrid, FiHeart, FiHelpCircle, FiHome, FiLogOut, FiMapPin, FiPackage, FiSearch, FiShoppingBag, FiUser, FiX } from 'react-icons/fi';
import { useCartStore, useUIStore } from '../../shared/store/useStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useUserNotificationStore } from '../../modules/UserApp/store/userNotificationStore';
import { appLogo } from '../../data/logos';
import BottomNavBar from '../../shared/components/Layout/BottomNavBar';
import { RouteContentSkeleton, RoutePageFrame } from '../../shared/components/SmoothOutlet';
import CartSheet from '../components/CartSheet';
import { getRootCategories, iconForDepartment } from '../lib/categoryIcons';
import { prefetchStorefrontRoute, warmCommonStorefrontRoutes } from '../lib/prefetch';
import { IconButton, cx } from '../ui';
import { useFeature, useStoreSettings } from '../lib/storeSettings';

// Same as <title> in index.html; used when Admin → Settings → SEO has no title.
const DEFAULT_TITLE = 'BigMol: Online Shopping for Everything You Need';

const setMeta = (name, content, attr = 'name') => {
  if (!content) return;
  let tag = document.head.querySelector(`meta[${attr}="${name}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, name);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
};

/* ---------------- Search field ---------------- */

export const SearchField = ({ autoFocus = false, className, size = 'md', variant = 'light', onSubmitted }) => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const inputRef = useRef(null);
  const [q, setQ] = useState(location.pathname === '/search' ? params.get('q') || '' : '');

  useEffect(() => {
    if (location.pathname === '/search') setQ(params.get('q') || '');
  }, [location.pathname, params]);

  const dark = variant === 'dark';

  return (
    <form
      role="search"
      className={cx('relative min-w-0', className)}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        navigate(term ? `/search?q=${encodeURIComponent(term)}` : '/search');
        onSubmitted?.(term);
      }}
    >
      <FiSearch
        className={cx(
          'absolute left-3.5 top-1/2 -translate-y-1/2 text-[17px] pointer-events-none',
          dark ? 'text-white/55' : 'text-gray-600',
        )}
        aria-hidden
      />
      <input
        ref={inputRef}
        type="search"
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search products, brands and sellers"
        aria-label="Search products, brands and sellers"
        className={cx(
          'w-full min-w-0 rounded-full border pl-10 text-sm sm:text-[15px] transition-colors',
          dark
            ? 'bg-white/[0.08] border-white/15 text-white placeholder:text-white/50 focus:bg-white/[0.12] focus:border-white/35'
            : 'bg-gray-100 border-transparent text-gray-900 placeholder:text-gray-600 focus:bg-white',
          q ? 'pr-10' : 'pr-4',
          size === 'lg' ? 'h-12' : 'h-10 sm:h-11',
        )}
      />
      {q && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setQ('');
            inputRef.current?.focus();
          }}
          className={cx(
            'absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center',
            dark ? 'text-white/60 hover:text-white hover:bg-white/10' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/70',
          )}
        >
          <FiX className="text-sm" aria-hidden />
        </button>
      )}
    </form>
  );
};

/* ---------------- Account menu ---------------- */

const AccountMenu = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const wishlistOn = useFeature('wishlistEnabled');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => {
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onMenuKeyDown = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = Array.from(menuRef.current?.querySelectorAll('[role="menuitem"]') || []);
    if (!items.length) return;
    e.preventDefault();
    const cur = items.indexOf(document.activeElement);
    if (e.key === 'Home') return items[0].focus();
    if (e.key === 'End') return items[items.length - 1].focus();
    const next = e.key === 'ArrowDown' ? (cur + 1) % items.length : (cur - 1 + items.length) % items.length;
    items[next].focus();
  };

  const firstName = user?.name?.split(' ')[0] || 'Account';
  const initial = (user?.name || 'U').trim().charAt(0).toUpperCase();
  const item = 'flex items-center gap-3 h-10 px-3 rounded-lg text-sm text-gray-700 hover:bg-gray-100 w-full text-left transition-colors';

  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="group h-9 pl-1.5 pr-2 xl:pr-3 inline-flex items-center gap-2 rounded-lg text-gray-800 hover:bg-black hover:text-white transition-colors duration-150"
      >
        <span className="sr-only">Account menu</span>
        {user?.avatar ? (
          <img src={user.avatar} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
        ) : (
          <span aria-hidden="true" className="w-7 h-7 rounded-full bg-primary-100 text-primary-800 group-hover:bg-white/20 group-hover:text-white text-xs font-semibold flex items-center justify-center flex-shrink-0 transition-colors">
            {initial}
          </span>
        )}
        <span className="hidden xl:block text-[13.5px] font-medium text-gray-800 group-hover:text-white max-w-[110px] truncate transition-colors">
          {firstName}
        </span>
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 mt-2.5 w-60 max-w-[calc(100vw-24px)] bg-white text-gray-900 rounded-xl border border-gray-200 shadow-xl p-1.5 z-50 sheet-scrim"
        >
          <div className="px-3 py-2.5">
            <p className="text-sm font-medium text-gray-900 truncate">{user?.name}</p>
            <p className="text-xs text-gray-500 truncate">{user?.email}</p>
          </div>
          <div className="h-px bg-gray-200 my-1" />
          {[
            ['/profile', FiUser, 'Account'],
            ['/orders', FiPackage, 'Orders'],
            wishlistOn && ['/wishlist', FiHeart, 'Wishlist'],
            ['/addresses', FiMapPin, 'Addresses'],
            ['/help', FiHelpCircle, 'Help & support'],
          ]
            .filter(Boolean)
            .map(([to, Icon, label]) => (
              <Link key={to} to={to} role="menuitem" onClick={() => setOpen(false)} className={item}>
                <Icon className="text-gray-500 flex-shrink-0" aria-hidden />
                <span className="truncate">{label}</span>
              </Link>
            ))}
          <div className="h-px bg-gray-200 my-1" />
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              logout();
              setOpen(false);
              navigate('/home');
            }}
          >
            <FiLogOut className="text-gray-500 flex-shrink-0" aria-hidden />
            Log out
          </button>
        </div>
      )}
    </div>
  );
};

/* ---------------- Header ---------------- */

const Logo = ({ className }) =>
  appLogo?.src ? (
    <img src={appLogo.src} alt="BigMol" className={cx('w-auto object-contain', className)} />
  ) : (
    <span className="text-lg font-semibold text-gray-900">BigMol</span>
  );

const HeaderActions = ({ searchOpen, onToggleSearch }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const cartCount = useCartStore((s) => s.getItemCount());
  const wishCount = useWishlistStore((s) => s.getItemCount());
  const wishlistOn = useFeature('wishlistEnabled');
  const unread = useUserNotificationStore((s) => s.unreadCount);
  const toggleCart = useUIStore((s) => s.toggleCart);
  const navigate = useNavigate();

  return (
    <div className="flex items-center gap-1 flex-shrink-0">
      <IconButton
        variant="nav"
        icon={searchOpen ? FiX : FiSearch}
        label={searchOpen ? 'Close search' : 'Search'}
        aria-expanded={searchOpen}
        size={36}
        onClick={onToggleSearch}
      />
      {wishlistOn && (
        <IconButton
          variant="nav"
          icon={FiHeart}
          label="Wishlist"
          badge={wishCount}
          size={36}
          onClick={() => navigate('/wishlist')}
        />
      )}
      {isAuthenticated && (
        <IconButton
          variant="nav"
          icon={FiBell}
          label="Notifications"
          badge={unread}
          size={36}
          onClick={() => navigate('/notifications')}
        />
      )}
      <IconButton
        variant="nav"
        icon={FiShoppingBag}
        label="Cart"
        badge={cartCount}
        size={36}
        onClick={toggleCart}
        data-cart-icon
      />
      {isAuthenticated ? (
        <div className="ml-1">
          <AccountMenu />
        </div>
      ) : (
        <div className="ml-2 flex items-center gap-1.5">
          <Link
            to="/login"
            className="h-8 px-3 inline-flex items-center rounded-lg text-[13.5px] font-medium text-gray-600 hover:bg-black hover:text-white transition-colors duration-150 whitespace-nowrap"
          >
            Login
          </Link>
          <Link
            to="/register"
            className="h-8 px-4 inline-flex items-center justify-center rounded-full bg-black text-white text-[13.5px] font-semibold hover:bg-gray-800 transition-colors whitespace-nowrap"
          >
            Sign up
          </Link>
        </div>
      )}
    </div>
  );
};

const ShopNavLinks = ({ className }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const dealsOn = useFeature('dailyDealsEnabled');
  const navLink = ({ isActive }) =>
    cx(
      'h-8 px-3 inline-flex items-center rounded-lg text-[13.5px] font-medium whitespace-nowrap transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] active:scale-[0.97]',
      isActive
        ? 'bg-black text-white'
        : 'text-gray-600 hover:bg-black hover:text-white',
    );
  const prefetchProps = (to) => ({
    onMouseEnter: () => prefetchStorefrontRoute(to),
    onFocus: () => prefetchStorefrontRoute(to),
  });

  return (
    <nav className={cx('flex items-center gap-1 lg:gap-2', className)} aria-label="Shop">
      <NavLink to="/categories" className={navLink} {...prefetchProps('/categories')}>Categories</NavLink>
      <NavLink to="/offers" className={navLink} {...prefetchProps('/offers')}>Offers</NavLink>
      <NavLink to="/new-arrivals" className={navLink} {...prefetchProps('/new-arrivals')}>New in</NavLink>
      {dealsOn && <NavLink to="/daily-deals" className={navLink} {...prefetchProps('/daily-deals')}>Deals</NavLink>}
      {isAuthenticated && <NavLink to="/orders" className={navLink} {...prefetchProps('/orders')}>My orders</NavLink>}
    </nav>
  );
};

/** Sleek Framer-inspired top navigation bar on a white surface (tablet & desktop: 768px+). */
const WebsiteNavbar = ({ storeName }) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const { pathname } = useLocation();
  const headerRef = useRef(null);

  useEffect(() => {
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSearchOpen(false);
    };
    const onClickOutside = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [searchOpen]);

  return (
    <header
      ref={headerRef}
      className="hidden md:block sticky top-0 z-40 bg-white border-b border-gray-200/80 shadow-[0_1px_12px_rgba(29,28,25,0.03)] text-gray-900"
    >
      <div className="max-w-[1320px] mx-auto px-6 xl:px-8 h-[60px] flex items-center justify-between lg:grid lg:grid-cols-[1fr_auto_1fr] gap-4">
        <Link to="/home" aria-label={`${storeName || 'BigMol'} home`} className="justify-self-start flex-shrink-0">
          <Logo className="h-8" />
        </Link>
        <ShopNavLinks className="lg:justify-self-center" />
        <div className="lg:justify-self-end flex-shrink-0">
          <HeaderActions searchOpen={searchOpen} onToggleSearch={() => setSearchOpen((v) => !v)} />
        </div>
      </div>
      {searchOpen && (
        <div className="border-t border-gray-200/80 bg-white/98">
          <div className="max-w-[720px] mx-auto px-6 py-3 flex items-center gap-2">
            <SearchField
              autoFocus
              className="flex-1"
              onSubmitted={() => setSearchOpen(false)}
            />
          </div>
        </div>
      )}
    </header>
  );
};

/** Mobile quick-commerce app header (< 768px): logo, single-line location selector, alerts/cart, and elevated search. */
const MobileHomeBar = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const cartCount = useCartStore((s) => s.getItemCount());
  const unread = useUserNotificationStore((s) => s.unreadCount);
  const toggleCart = useUIStore((s) => s.toggleCart);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories, initialize } = useCategoryStore();
  const addresses = useAddressStore((s) => s.addresses);
  const addressesHasFetched = useAddressStore((s) => s.hasFetched);
  const fetchAddresses = useAddressStore((s) => s.fetchAddresses);

  useEffect(() => {
    initialize?.();
  }, [initialize]);

  useEffect(() => {
    if (isAuthenticated && !addressesHasFetched) {
      fetchAddresses?.().catch(() => null);
    }
  }, [isAuthenticated, addressesHasFetched, fetchAddresses]);

  const rootCategories = useMemo(() => getRootCategories(categories), [categories]);
  const activeCat = searchParams.get('cat') || 'all';
  const defaultAddr = useMemo(
    () => (isAuthenticated && Array.isArray(addresses) ? addresses.find((a) => a.isDefault) || addresses[0] : null),
    [isAuthenticated, addresses],
  );
  const locationLabel = defaultAddr
    ? [defaultAddr.city || defaultAddr.name, defaultAddr.zipCode].filter(Boolean).join(' ') || 'Saved address'
    : isAuthenticated
      ? 'Add delivery city'
      : 'Select city';

  const selectCategory = (catId) => {
    const next = new URLSearchParams(searchParams);
    if (catId === 'all') next.delete('cat');
    else next.set('cat', catId);
    setSearchParams(next, { replace: true });
    if (window.scrollY > 44) window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <div className="relative z-20 md:hidden bg-gradient-to-b from-[#EEF2FC] via-[#F7F9FF] to-white border-b border-gray-200">
      <div className="px-4 pt-3 pb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 xs:gap-2.5 min-w-0 flex-1">
          <Link to="/home" aria-label="BigMol home" className="flex-shrink-0 inline-flex items-center py-0.5">
            <Logo className="h-6 xs:h-7" />
          </Link>
          <Link
            to="/addresses"
            aria-label={`Delivery location: ${locationLabel}`}
            className="min-w-0 inline-flex items-center gap-1 h-8 max-w-full px-2.5 rounded-full bg-white/95 border border-primary-100/90 shadow-sm text-xs font-medium text-gray-800 hover:bg-white active:scale-[0.98] transition-[background-color,transform] touch-manipulation"
          >
            <FiMapPin className="w-3.5 h-3.5 text-primary-600 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{locationLabel}</span>
            <FiChevronDown className="w-3.5 h-3.5 text-gray-500 flex-shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {isAuthenticated && (
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label={unread > 0 ? `Notifications (${unread > 99 ? '99+' : unread})` : 'Notifications'}
              className="relative w-9 h-9 rounded-full bg-white border border-gray-200/90 shadow-sm text-gray-800 hover:bg-gray-50 active:scale-95 transition-[background-color,transform] inline-flex items-center justify-center touch-manipulation"
            >
              <FiBell className="text-[17px]" aria-hidden="true" />
              {unread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-discount-600 text-white text-[10px] font-semibold leading-4 text-center tabular-nums">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={toggleCart}
            data-cart-icon
            aria-label={cartCount > 0 ? `Cart (${cartCount > 99 ? '99+' : cartCount})` : 'Cart'}
            className={cx(
              'relative h-9 rounded-full inline-flex items-center justify-center gap-1.5 active:scale-95 transition-[background-color,color,transform] touch-manipulation tabular-nums shadow-sm',
              cartCount > 0
                ? 'px-3 bg-primary-600 text-white font-semibold text-xs hover:bg-primary-700'
                : 'w-9 bg-white border border-gray-200/90 text-gray-800 hover:bg-gray-50',
            )}
          >
            <FiShoppingBag className="text-[16px] flex-shrink-0" aria-hidden="true" />
            {cartCount > 0 && <span>{cartCount > 99 ? '99+' : cartCount}</span>}
          </button>
        </div>
      </div>

      <div className="px-4 pb-3">
        <Link
          to="/search"
          className="w-full h-11 flex items-center gap-2.5 rounded-xl bg-white border border-primary-100/90 shadow-[0_2px_8px_-3px_rgba(28,41,98,0.12)] px-3.5 text-[13px] text-gray-600 active:bg-gray-50 transition-colors"
        >
          <FiSearch className="text-[16px] flex-shrink-0 text-primary-700" aria-hidden />
          <span className="truncate">Search products, brands &amp; stores</span>
        </Link>
      </div>

      <nav
        aria-label="Quick categories"
        className="px-4 flex items-stretch gap-3.5 xs:gap-4 overflow-x-auto scrollbar-hide"
      >
          <button
            type="button"
            onClick={() => selectCategory('all')}
            aria-current={activeCat === 'all' ? 'page' : undefined}
            className={cx(
              'relative pb-2 pt-0.5 flex flex-col items-center gap-1 flex-shrink-0 touch-manipulation transition-colors',
              activeCat === 'all' ? 'text-primary-700 font-semibold' : 'text-gray-600 hover:text-gray-900',
            )}
          >
            <span
              className={cx(
                'w-8 h-8 rounded-xl flex items-center justify-center transition-colors',
                activeCat === 'all' ? 'bg-primary-600 text-white' : 'bg-[#F4F3F0] text-gray-700',
              )}
            >
              <FiGrid className="text-[15px]" aria-hidden />
            </span>
            <span className="text-[11px] leading-none whitespace-nowrap">All</span>
            {activeCat === 'all' && <span className="absolute bottom-0 inset-x-1 h-[2.5px] rounded-full bg-primary-600" aria-hidden />}
          </button>

          {rootCategories.map((c) => {
            const active = activeCat === c.id;
            const FallbackIcon = iconForDepartment(c.name);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => selectCategory(c.id)}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'relative pb-2 pt-0.5 flex flex-col items-center gap-1 flex-shrink-0 touch-manipulation transition-colors',
                  active ? 'text-primary-700 font-semibold' : 'text-gray-600 hover:text-gray-900',
                )}
              >
                <span
                  className={cx(
                    'w-8 h-8 rounded-xl overflow-hidden flex items-center justify-center transition-colors',
                    active ? 'ring-2 ring-primary-600 bg-primary-50 text-primary-700' : 'bg-[#F4F3F0] text-gray-700',
                  )}
                >
                  {c.image ? (
                    <img src={c.image} alt="" loading="eager" decoding="async" className="w-full h-full object-cover" />
                  ) : (
                    <FallbackIcon className="text-[15px]" aria-hidden />
                  )}
                </span>
                <span className="text-[11px] leading-none whitespace-nowrap max-w-[72px] truncate">{c.name}</span>
                {active && <span className="absolute bottom-0 inset-x-1 h-[2.5px] rounded-full bg-primary-600" aria-hidden />}
              </button>
            );
          })}
        </nav>
    </div>
  );
};

/* ---------------- Footer ---------------- */

const Footer = ({ className }) => {
  const settingsLoaded = useStoreSettings((st) => st.hasLoaded);
  const { general, features, homepage } = useStoreSettings((st) => st.settings);
  const social = Object.entries(general.socialMedia || {}).filter(([, url]) => /^https?:\/\//i.test(String(url || '')));
  const hasContact = [general.contactEmail, general.contactPhone, general.address, general.businessHours].some(Boolean);
  const columns = [
    ['Shop', [['/categories', 'All categories'], ['/offers', 'Offers'], features.dailyDealsEnabled !== false && ['/daily-deals', 'Daily deals'], ['/new-arrivals', 'New in']]],
    ['Your account', [['/orders', 'Orders'], features.wishlistEnabled !== false && ['/wishlist', 'Wishlist'], ['/addresses', 'Addresses'], ['/profile', 'Account settings']]],
    ['Work with us', [['/vendor/register', 'Sell with us'], ['/vendor/login', 'Seller login'], ['/delivery/register', 'Deliver with us'], ['/delivery/login', 'Rider login']]],
    ['Help', [['/help', 'Help & support'], ['/refund-policy', 'Returns & refunds'], ['/privacy-policy', 'Privacy policy'], ['/terms-conditions', 'Terms & conditions']]],
  ];

  return (
    <footer className={cx('mt-8 md:mt-20 border-t border-[#ECE7DC] bg-[#FBF9F4]/95 backdrop-blur-sm', className)}>
      {/* Mobile (< 768px): Ultra-compact minimal footer */}
      <div className="md:hidden px-4 py-4 text-center space-y-2">
        <div className="flex flex-col items-center gap-1">
          <Logo className="h-5" />
          <p className="text-[11px] text-gray-500">
            © {new Date().getFullYear()} {general.storeName || 'BigMol'}
          </p>
        </div>
        <nav aria-label="Footer links" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-medium text-gray-600">
          <Link to="/help" className="py-1 hover:text-gray-900">Help</Link>
          <span className="text-gray-300" aria-hidden>·</span>
          <Link to="/refund-policy" className="py-1 hover:text-gray-900">Returns</Link>
          <span className="text-gray-300" aria-hidden>·</span>
          <Link to="/privacy-policy" className="py-1 hover:text-gray-900">Privacy</Link>
          <span className="text-gray-300" aria-hidden>·</span>
          <Link to="/terms-conditions" className="py-1 hover:text-gray-900">Terms</Link>
        </nav>
      </div>

      {/* Desktop (>= 768px): Full multi-column footer */}
      <div className="hidden md:grid max-w-[1320px] mx-auto px-6 lg:px-8 py-12 grid-cols-4 lg:grid-cols-6 gap-x-6 gap-y-8">
        <div className="col-span-2 md:col-span-4 lg:col-span-2 min-w-0">
          <Logo className="h-8" />
          <p className="mt-3 text-sm text-gray-600 max-w-xs break-words">
            {general.storeDescription || 'Shop trusted local and independent sellers on BigMol.'}
          </p>
          {hasContact && (
            <ul className="mt-4 space-y-1.5 text-sm text-gray-600 min-w-0">
              {general.contactEmail && (
                <li>
                  <a href={`mailto:${general.contactEmail}`} className="hover:text-gray-900 break-all">
                    {general.contactEmail}
                  </a>
                </li>
              )}
              {general.contactPhone && (
                <li>
                  <a href={`tel:${general.contactPhone}`} className="hover:text-gray-900 tabular-nums">
                    {general.contactPhone}
                  </a>
                </li>
              )}
              {general.address && <li className="whitespace-pre-line break-words max-w-xs">{general.address}</li>}
              {general.businessHours && <li>{general.businessHours}</li>}
            </ul>
          )}
          {social.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {social.map(([name, url]) => (
                <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="text-gray-600 hover:text-gray-900 capitalize">
                  {name}
                </a>
              ))}
            </div>
          )}
        </div>
        {columns.map(([title, links]) => (
          <div key={title} className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
            <ul className="mt-3 space-y-2">
              {links.filter(Boolean).map(([to, label]) => (
                <li key={to}>
                  <Link to={to} className="text-sm text-gray-600 hover:text-gray-900 transition-colors break-words">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="hidden md:block border-t border-[#ECE7DC]">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-gray-600">
          <p>© {new Date().getFullYear()} {general.storeName || 'BigMol'}</p>
          {settingsLoaded && !homepage?.heroImage && (
            <details className="text-gray-500">
              <summary className="cursor-pointer hover:text-gray-800 transition-colors">
                Photographs via Wikimedia Commons
              </summary>
              <p className="mt-1.5 text-[11px] leading-relaxed text-gray-500">
                Studio pottery workshop photograph by Lorna Satchell (CC BY 4.0), via Wikimedia Commons.
              </p>
            </details>
          )}
        </div>
      </div>
    </footer>
  );
};

/* ---------------- Layout ---------------- */

const FOCUSED_ROUTES = ['/product/:id', '/checkout', '/order-confirmation/:orderId', '/orders/:orderId', '/track-order/:orderId'];

const StoreLayout = () => {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const wishCount = useWishlistStore((s) => s.getItemCount());
  const wishlistOn = useFeature('wishlistEnabled');
  const ensureNotifs = useUserNotificationStore((s) => s.ensureHydrated);
  const loadSettings = useStoreSettings((s) => s.load);
  const seo = useStoreSettings((s) => s.settings.seo);
  const storeName = useStoreSettings((s) => s.settings.general.storeName);

  const isHome = pathname === '/' || pathname === '/home';

  // Admin → Settings, refreshed at most once every 30s while browsing.
  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => warmCommonStorefrontRoutes(), []);

  useEffect(() => {
    if (isAuthenticated) ensureNotifs?.();
  }, [ensureNotifs, isAuthenticated]);

  // Admin → Settings → SEO
  useEffect(() => {
    if (isHome) document.title = seo.metaTitle || DEFAULT_TITLE;
    setMeta('description', seo.metaDescription);
    setMeta('keywords', seo.metaKeywords);
    setMeta('og:title', seo.metaTitle, 'property');
    setMeta('og:description', seo.metaDescription, 'property');
    setMeta('og:image', seo.ogImage, 'property');
  }, [isHome, seo]);

  const focused = FOCUSED_ROUTES.some((p) => matchPath(p, pathname));

  const navItems = [
    { path: '/home', icon: FiHome, label: 'Home', exact: true },
    { path: '/categories', icon: FiGrid, label: 'Shop' },
    wishlistOn && { path: '/wishlist', icon: FiHeart, label: 'Saved', badge: wishCount },
    { path: '/orders', icon: FiPackage, label: 'Orders' },
    { path: isAuthenticated ? '/profile' : '/login', icon: FiUser, label: 'Account' },
  ].filter(Boolean);

  useEffect(() => {
    if (hash === '#main-content') {
      navigate(`${pathname}${search}`, { replace: true });
      document.getElementById('main-content')?.focus({ preventScroll: true });
    }
  }, [hash, navigate, pathname, search]);

  const handleSkipToMain = (e) => {
    e.preventDefault();
    const main = document.getElementById('main-content');
    if (main) {
      main.focus({ preventScroll: false });
      main.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="relative min-h-screen bg-[#FAFAF8] text-gray-900 storefront flex flex-col">
      <a
        href="#main-content"
        onClick={handleSkipToMain}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[10060] focus:px-4 focus:py-2.5 focus:rounded-full focus:bg-primary-700 focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>
      <WebsiteNavbar storeName={storeName} />
      {isHome && <MobileHomeBar />}
      <main id="main-content" tabIndex={-1} className="relative z-20 flex-1 min-w-0 outline-none">
        <Suspense fallback={<RouteContentSkeleton />}>
          <RoutePageFrame>
            <Outlet />
          </RoutePageFrame>
        </Suspense>
      </main>
      <Footer
        className={cx(
          'relative z-10',
          !focused && 'pb-16 md:pb-0',
          // leave room for the fixed bottom action bar so it never covers the footer's last row
          matchPath('/checkout', pathname) && 'pb-24 lg:pb-0',
          matchPath('/product/:id', pathname) && 'pb-20 md:pb-0',
        )}
      />
      {!focused && <BottomNavBar items={navItems} onPrefetchItem={prefetchStorefrontRoute} className="md:hidden" />}
      <CartSheet />
    </div>
  );
};

/** Centered page container used by every storefront page. */
export const Container = ({ className, children, narrow }) => (
  <div className={cx('mx-auto w-full px-4 sm:px-6 lg:px-8', narrow ? 'max-w-[880px]' : 'max-w-[1320px]', className)}>
    {children}
  </div>
);

export default StoreLayout;
