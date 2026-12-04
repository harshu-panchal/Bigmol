// Shared lazy chunk loaders so React.lazy and idle/hover prefetch share exact bundle splits.
export const loadAuthLayout = () => import('../layout/AuthLayout');
export const loadProduct = () => import('../pages/Product');
export const loadCheckout = () => import('../pages/Checkout');
export const loadBrowse = () => import('../pages/Browse');
export const loadListings = () => import('../pages/Listings');
export const loadOrders = () => import('../pages/Orders');
export const loadAccount = () => import('../pages/Account');
export const loadPolicy = () => import('../pages/Policy');
export const loadHelp = () => import('../pages/Help');
export const loadAuthPages = () => import('../pages/Auth');

const prefetchedKeys = new Set();

const ROUTE_PREFETCHERS = [
  ['/product', loadProduct],
  ['/categories', loadBrowse],
  ['/search', loadBrowse],
  ['/category', loadListings],
  ['/brand', loadListings],
  ['/seller', loadListings],
  ['/offers', loadListings],
  ['/daily-deals', loadListings],
  ['/flash-sale', loadListings],
  ['/new-arrivals', loadListings],
  ['/sale', loadListings],
  ['/orders', loadOrders],
  ['/track-order', loadOrders],
  ['/profile', loadAccount],
  ['/wishlist', loadAccount],
  ['/addresses', loadAccount],
  ['/notifications', loadAccount],
  ['/security', loadAccount],
  ['/checkout', loadCheckout],
  ['/help', loadHelp],
  ['/login', loadAuthPages],
  ['/register', loadAuthPages],
];

const runPrefetch = (key, loader) => {
  if (prefetchedKeys.has(key)) return;
  prefetchedKeys.add(key);
  try {
    loader().catch(() => {
      prefetchedKeys.delete(key);
    });
  } catch {
    prefetchedKeys.delete(key);
  }
};

/** Preloads the JS chunk for a storefront path on hover/focus/touch. */
export const prefetchStorefrontRoute = (path) => {
  if (!path || typeof navigator === 'undefined') return;
  if (navigator.connection?.saveData) return;
  const clean = String(path).split('?')[0];
  for (const [prefix, loader] of ROUTE_PREFETCHERS) {
    if (clean === prefix || clean.startsWith(`${prefix}/`)) {
      runPrefetch(prefix, loader);
      break;
    }
  }
};

/** Silently warms the highest-traffic storefront chunks once the main page settles. */
export const warmCommonStorefrontRoutes = () => {
  if (typeof window === 'undefined' || navigator.connection?.saveData) return () => {};
  const warm = () => {
    runPrefetch('/product', loadProduct);
    runPrefetch('/categories', loadBrowse);
    runPrefetch('/offers', loadListings);
  };
  if (typeof window.requestIdleCallback === 'function') {
    const idleId = window.requestIdleCallback(warm, { timeout: 2000 });
    return () => window.cancelIdleCallback?.(idleId);
  }
  const timer = window.setTimeout(warm, 1100);
  return () => window.clearTimeout(timer);
};
