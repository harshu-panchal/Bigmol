import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';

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

const ProtectedRoute = ({ children }) => {
  const { user } = useAuthStore();
  const location = useLocation();
  const accessToken = localStorage.getItem('token');
  const refreshToken = localStorage.getItem('refresh-token');
  const accessPayload = decodeJwtPayload(accessToken);
  const hasValidAccess = Boolean(accessToken && isTokenValid(accessToken));
  const hasValidRefresh = Boolean(refreshToken && isTokenValid(refreshToken));
  const resolvedRole = String(accessPayload?.role || (hasValidRefresh ? user?.role : '') || '').toLowerCase();

  const clearCustomerAuth = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('refresh-token');
    localStorage.removeItem('auth-storage');
    useAuthStore.setState({ user: null, token: null, refreshToken: null, isAuthenticated: false });
  };

  if ((!hasValidAccess && !hasValidRefresh) || (accessToken && !accessPayload)) {
    clearCustomerAuth();
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (resolvedRole !== 'customer') {
    clearCustomerAuth();
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

export default ProtectedRoute;
