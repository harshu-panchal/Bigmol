import { Navigate, useLocation } from 'react-router-dom';
import { useVendorAuthStore } from '../store/vendorAuthStore';

const decodeJwtPayload = (token) => {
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

const isTokenValid = (token) => {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload !== 'object') return false;
  if (typeof payload.exp !== 'number') return false;
  return Date.now() < payload.exp * 1000;
};

const VendorProtectedRoute = ({ children }) => {
  const { vendor } = useVendorAuthStore();
  const location = useLocation();
  const accessToken = localStorage.getItem('vendor-token');
  const refreshToken = localStorage.getItem('vendor-refresh-token');
  const payload = decodeJwtPayload(accessToken);
  const hasValidAccess = Boolean(accessToken && isTokenValid(accessToken));
  const hasValidRefresh = Boolean(refreshToken && isTokenValid(refreshToken));
  const role = String(payload?.role || (hasValidRefresh && vendor ? 'vendor' : '')).toLowerCase();

  const clearVendorAuth = () => {
    localStorage.removeItem('vendor-token');
    localStorage.removeItem('vendor-refresh-token');
    localStorage.removeItem('vendor-auth-storage');
    useVendorAuthStore.setState({ vendor: null, token: null, refreshToken: null, isAuthenticated: false });
  };

  if ((!hasValidAccess && !hasValidRefresh) || (accessToken && !payload)) {
    clearVendorAuth();
    return <Navigate to="/vendor/login" state={{ from: location }} replace />;
  }

  if (role !== 'vendor') {
    clearVendorAuth();
    return <Navigate to="/vendor/login" state={{ from: location }} replace />;
  }

  return children;
};

export default VendorProtectedRoute;
