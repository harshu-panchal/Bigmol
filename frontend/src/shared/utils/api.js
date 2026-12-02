import axios from 'axios';
import toast from 'react-hot-toast';
import { API_BASE_URL } from './constants';

const AUTH_SCOPES = {
  admin: {
    prefix: '/admin',
    accessKey: 'adminToken',
    refreshKey: 'adminRefreshToken',
    persistKey: 'admin-auth-storage',
    loginPath: '/admin/login',
    areaPrefix: '/admin',
  },
  vendor: {
    prefix: '/vendor',
    accessKey: 'vendor-token',
    refreshKey: 'vendor-refresh-token',
    persistKey: 'vendor-auth-storage',
    loginPath: '/vendor/login',
    areaPrefix: '/vendor',
  },
  delivery: {
    prefix: '/delivery',
    accessKey: 'delivery-token',
    refreshKey: 'delivery-refresh-token',
    persistKey: 'delivery-auth-storage',
    loginPath: '/delivery/login',
    areaPrefix: '/delivery',
  },
  user: {
    prefix: '/user',
    accessKey: 'token',
    refreshKey: 'refresh-token',
    persistKey: 'auth-storage',
    loginPath: '/login',
    areaPrefix: '/',
  },
};

const EXCLUDED_AUTH_SUFFIXES = [
  '/auth/login',
  '/auth/register',
  '/auth/verify-otp',
  '/auth/resend-otp',
  '/auth/forgot-password',
  '/auth/verify-reset-otp',
  '/auth/reset-password',
  '/auth/refresh',
  '/auth/logout',
];

const refreshInFlight = {
  admin: null,
  vendor: null,
  delivery: null,
  user: null,
};

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

const AUTH_REDIRECT_LOCK_KEY = 'auth-redirect-lock';
const AUTH_REDIRECT_LOCK_MS = 1500;

const redirectTo = (path) => {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  const currentPath = window.location.pathname;
  const lockUntil = Number(sessionStorage.getItem(AUTH_REDIRECT_LOCK_KEY) || 0);

  if (currentPath === path) return;
  if (now < lockUntil) return;

  sessionStorage.setItem(AUTH_REDIRECT_LOCK_KEY, String(now + AUTH_REDIRECT_LOCK_MS));
  window.dispatchEvent(new CustomEvent('auth:redirect', { detail: { path } }));
  setTimeout(() => {
    if (window.location.pathname !== path) {
      window.location.href = path;
    }
  }, 100);
};

const decodeTokenExp = (token) => {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(window.atob(base64));
    return typeof json?.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
};

const getScopeFromUrl = (url = '') => {
  const path = String(url || '').split('?')[0];
  if (path === '/admin' || path.startsWith('/admin/')) return 'admin';
  if (path === '/vendor' || path.startsWith('/vendor/')) return 'vendor';
  if (path === '/delivery' || path.startsWith('/delivery/')) return 'delivery';
  return 'user';
};

const getScopeFromPath = (path = window.location.pathname) => {
  if (path.startsWith('/admin')) return 'admin';
  if (path.startsWith('/vendor')) return 'vendor';
  if (path.startsWith('/delivery')) return 'delivery';
  return 'user';
};

const isExcludedAuthRequest = (scope, url = '') => {
  const { prefix } = AUTH_SCOPES[scope];
  return EXCLUDED_AUTH_SUFFIXES.some((suffix) => url.startsWith(`${prefix}${suffix}`));
};

const clearScopeAuth = (scope) => {
  const config = AUTH_SCOPES[scope];
  localStorage.removeItem(config.accessKey);
  localStorage.removeItem(config.refreshKey);
  localStorage.removeItem(config.persistKey);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auth:cleared', { detail: { scope } }));
  }
};

const shouldAttemptRefresh = (error, scope) => {
  if (error?.response?.status !== 401) return false;
  if (!scope || !AUTH_SCOPES[scope]) return false;

  const refreshToken = localStorage.getItem(AUTH_SCOPES[scope].refreshKey);
  if (!refreshToken) return false;

  const originalRequest = error.config || {};
  if (originalRequest._retry || originalRequest._refreshFailed) return false;

  const url = originalRequest.url || '';
  if (isExcludedAuthRequest(scope, url)) return false;

  return true;
};

const runRefresh = async (scope) => {
  if (refreshInFlight[scope]) {
    return refreshInFlight[scope];
  }

  const config = AUTH_SCOPES[scope];
  const currentRefreshToken = localStorage.getItem(config.refreshKey);
  if (!currentRefreshToken) {
    throw new Error('No refresh token available.');
  }

  refreshInFlight[scope] = axios
    .post(`${API_BASE_URL}${config.prefix}/auth/refresh`, {
      refreshToken: currentRefreshToken,
    })
    .then((response) => {
      const payload = response?.data?.data || response?.data || {};
      const nextAccessToken = payload?.accessToken;
      const nextRefreshToken = payload?.refreshToken;
      if (!nextAccessToken || !nextRefreshToken) {
        throw new Error('Invalid refresh response from server.');
      }

      localStorage.setItem(config.accessKey, nextAccessToken);
      localStorage.setItem(config.refreshKey, nextRefreshToken);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('auth:token-refreshed', {
            detail: { scope, accessToken: nextAccessToken, refreshToken: nextRefreshToken },
          })
        );
      }

      return nextAccessToken;
    })
    .finally(() => {
      refreshInFlight[scope] = null;
    });

  return refreshInFlight[scope];
};

api.interceptors.request.use(
  async (config) => {
    const reqUrl = config.url || '';
    const scope = getScopeFromUrl(reqUrl);
    const activePathScope = typeof window !== 'undefined' ? getScopeFromPath() : 'user';
    const isExplicitUserApi = reqUrl === '/user' || reqUrl.startsWith('/user/');
    // Do not attach or proactively refresh lingering customer tokens on shared public requests made from panel routes
    if (scope === 'user' && activePathScope !== 'user' && !isExplicitUserApi) {
      return config;
    }

    const scopeConfig = AUTH_SCOPES[scope];
    if (scopeConfig) {
      let token = localStorage.getItem(scopeConfig.accessKey);
      const refreshToken = localStorage.getItem(scopeConfig.refreshKey);

      // Proactively refresh access token if it will expire within 30 seconds
      if (token && refreshToken && !isExcludedAuthRequest(scope, reqUrl)) {
        const expMs = decodeTokenExp(token);
        if (expMs && Date.now() >= expMs - 30000) {
          try {
            token = await runRefresh(scope);
          } catch {
            config._refreshFailed = true;
            clearScopeAuth(scope);
            token = null;
          }
        }
      }

      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const isCanceledRequestError = (error) => {
  if (!error) return false;
  if (axios.isCancel(error)) return true;
  if (error.code === 'ERR_CANCELED') return true;
  if (error.name === 'CanceledError' || error.name === 'AbortError') return true;
  const msg = String(error.message || '').trim().toLowerCase();
  return msg === 'canceled' || msg === 'cancelled' || msg === 'request aborted';
};

const formatFriendlyApiError = (error) => {
  const firstFieldError = error.response?.data?.errors?.[0];
  const serverMsg = error.response?.data?.message;
  if (serverMsg) {
    return firstFieldError?.message ? `${serverMsg}: ${firstFieldError.message}` : serverMsg;
  }
  const raw = String(error.message || '').trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === 'network error' || error.code === 'ERR_NETWORK') {
    return 'Unable to connect right now. Please check your internet connection.';
  }
  if (lower.includes('timeout') || error.code === 'ECONNABORTED') {
    return 'The request took too long. Please try again.';
  }
  if (/^request failed with status code \d+$/i.test(raw)) {
    const status = error.response?.status;
    if (status === 429) return 'Too many requests right now. Please wait a moment.';
    if (status >= 500) return 'Server is temporarily unavailable. Please try again shortly.';
    if (status === 404) return 'The requested item was not found.';
    return 'Something went wrong. Please try again.';
  }
  return raw;
};

api.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    if (isCanceledRequestError(error)) {
      return Promise.reject(error);
    }

    const originalRequest = error.config || {};
    const scope = getScopeFromUrl(originalRequest.url || '');
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
    const pathScope = getScopeFromPath(currentPath);

    if (shouldAttemptRefresh(error, scope)) {
      try {
        const nextAccessToken = await runRefresh(scope);
        originalRequest._retry = true;
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${nextAccessToken}`;
        return api(originalRequest);
      } catch {
        // fallback to session-expired handling below
      }
    }

    if (error.response?.status === 401) {
      const activeScope = pathScope;
      if (scope !== activeScope) {
        return Promise.reject(error);
      }

      clearScopeAuth(scope);
      const routeConfig = AUTH_SCOPES[scope];
      if (!originalRequest.silent) {
        if (scope === 'user') {
          const isAuthPage =
            currentPath === '/login' ||
            currentPath === '/register' ||
            currentPath === '/verification' ||
            currentPath === '/forgot-password' ||
            currentPath === '/reset-password';
          if (!isAuthPage) {
            toast.error('Your session has expired. Please sign in again.', { id: 'session-expired' });
            redirectTo(routeConfig.loginPath);
          }
        } else if (currentPath.startsWith(routeConfig.areaPrefix) && currentPath !== routeConfig.loginPath) {
          toast.error('Your session has expired. Please sign in again.', { id: 'session-expired' });
          redirectTo(routeConfig.loginPath);
        }
      }

      return Promise.reject(error);
    }

    if (!originalRequest.silent) {
      const message = formatFriendlyApiError(error);
      const dedupeId = `api-error:${error.response?.status || error.code || 'generic'}`;
      toast.error(message, { id: dedupeId });
    }

    return Promise.reject(error);
  }
);

export default api;
