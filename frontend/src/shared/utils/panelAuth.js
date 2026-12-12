const SCOPE_AUTH_CONFIG = {
  admin: {
    accessKey: 'adminToken',
    refreshKey: 'adminRefreshToken',
    persistKey: 'admin-auth-storage',
    roles: ['admin', 'superadmin'],
    entityKey: 'admin',
  },
  vendor: {
    accessKey: 'vendor-token',
    refreshKey: 'vendor-refresh-token',
    persistKey: 'vendor-auth-storage',
    roles: ['vendor'],
    entityKey: 'vendor',
  },
  delivery: {
    accessKey: 'delivery-token',
    refreshKey: 'delivery-refresh-token',
    persistKey: 'delivery-auth-storage',
    roles: ['delivery'],
    entityKey: 'deliveryBoy',
  },
  user: {
    accessKey: 'token',
    refreshKey: 'refresh-token',
    persistKey: 'auth-storage',
    roles: ['customer'],
    entityKey: 'user',
  },
};

export const decodeJwtPayload = (token) => {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = window.atob(base64);
    return JSON.parse(json);
  } catch {
    return null;
  }
};

export const isTokenValid = (token) => {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload !== 'object') return false;
  if (typeof payload.exp !== 'number') return false;
  return Date.now() < payload.exp * 1000;
};

const readPersistedEntity = (persistKey, entityKey) => {
  try {
    const raw = localStorage.getItem(persistKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.state?.[entityKey] || null;
  } catch {
    return null;
  }
};

/**
 * Pure read-only check for whether a panel/user session currently holds a valid token.
 * Safe to call outside ProtectedRoute without clearing storage or redirecting.
 */
export const isScopeAuthorized = (scope, fallbackRole = undefined) => {
  if (typeof window === 'undefined') return false;
  const cfg = SCOPE_AUTH_CONFIG[scope];
  if (!cfg) return false;

  const accessToken = localStorage.getItem(cfg.accessKey);
  const refreshToken = localStorage.getItem(cfg.refreshKey);
  const accessPayload = decodeJwtPayload(accessToken);
  const hasValidAccess = Boolean(accessToken && isTokenValid(accessToken));
  const hasValidRefresh = Boolean(refreshToken && isTokenValid(refreshToken));

  let resolvedRole = String(accessPayload?.role || '').toLowerCase();
  if (!resolvedRole && hasValidRefresh) {
    if (fallbackRole !== undefined) {
      resolvedRole = String(fallbackRole || '').toLowerCase();
    } else {
      const entity = readPersistedEntity(cfg.persistKey, cfg.entityKey);
      if (entity) {
        resolvedRole = String(entity.role || cfg.roles[0]).toLowerCase();
      }
    }
  }

  return Boolean(
    (hasValidAccess || hasValidRefresh) &&
      !(accessToken && !accessPayload) &&
      cfg.roles.includes(resolvedRole)
  );
};

const PUBLIC_POLICY_EXACT_PATHS = new Set([
  '/privacy-policy',
  '/terms-conditions',
  '/terms-and-conditions',
  '/refund-policy',
  '/policies',
  '/admin/privacy-policy',
  '/admin/terms-conditions',
  '/admin/terms-and-conditions',
  '/admin/refund-policy',
  '/vendor/privacy-policy',
  '/vendor/terms-conditions',
  '/vendor/terms-and-conditions',
  '/vendor/refund-policy',
  '/vendor/policies',
  '/delivery/privacy-policy',
  '/delivery/terms-conditions',
  '/delivery/terms-and-conditions',
  '/delivery/refund-policy',
  '/delivery/policies',
]);

/**
 * Returns true for public read-only policy routes across storefront, admin, vendor, and delivery panels.
 * Excludes /admin/policies* which are protected admin policy editors.
 */
export const isPublicPolicyPath = (pathname = '') => {
  const normalized = String(pathname || '').replace(/\/+$/, '') || '/';
  if (PUBLIC_POLICY_EXACT_PATHS.has(normalized)) return true;
  return (
    normalized.startsWith('/policies/') ||
    normalized.startsWith('/vendor/policies/') ||
    normalized.startsWith('/delivery/policies/')
  );
};
