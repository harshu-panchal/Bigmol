import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminAuthStore } from '../store/adminStore';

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

const AdminProtectedRoute = ({ children }) => {
  const { admin } = useAdminAuthStore();
  const location = useLocation();
  const accessToken = localStorage.getItem('adminToken');
  const refreshToken = localStorage.getItem('adminRefreshToken');
  const payload = decodeJwtPayload(accessToken);
  const hasValidAccess = Boolean(accessToken && isTokenValid(accessToken));
  const hasValidRefresh = Boolean(refreshToken && isTokenValid(refreshToken));
  const role = String(payload?.role || (hasValidRefresh ? admin?.role : '') || '').toLowerCase();

  const isAuthorized = Boolean(
    (hasValidAccess || hasValidRefresh) &&
    !(accessToken && !payload) &&
    (role === 'admin' || role === 'superadmin')
  );

  useEffect(() => {
    if (!isAuthorized) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminRefreshToken');
      localStorage.removeItem('admin-auth-storage');
      useAdminAuthStore.setState({ admin: null, token: null, refreshToken: null, isAuthenticated: false });
    }
  }, [isAuthorized]);

  if (!isAuthorized) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  return children;
};

export default AdminProtectedRoute;
