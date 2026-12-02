import { Navigate, useLocation } from 'react-router-dom';
import { useDeliveryAuthStore } from '../store/deliveryStore';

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

const DeliveryProtectedRoute = ({ children }) => {
  const { deliveryBoy } = useDeliveryAuthStore();
  const location = useLocation();
  const accessToken = localStorage.getItem('delivery-token');
  const refreshToken = localStorage.getItem('delivery-refresh-token');
  const payload = decodeJwtPayload(accessToken);
  const hasValidAccess = Boolean(accessToken && isTokenValid(accessToken));
  const hasValidRefresh = Boolean(refreshToken && isTokenValid(refreshToken));
  const role = String(payload?.role || (hasValidRefresh && deliveryBoy ? 'delivery' : '')).toLowerCase();

  const clearDeliveryAuth = () => {
    localStorage.removeItem('delivery-token');
    localStorage.removeItem('delivery-refresh-token');
    localStorage.removeItem('delivery-auth-storage');
    useDeliveryAuthStore.setState({ deliveryBoy: null, token: null, refreshToken: null, isAuthenticated: false });
  };

  if ((!hasValidAccess && !hasValidRefresh) || (accessToken && !payload)) {
    clearDeliveryAuth();
    return <Navigate to="/delivery/login" state={{ from: location }} replace />;
  }

  if (role !== 'delivery') {
    clearDeliveryAuth();
    return <Navigate to="/delivery/login" state={{ from: location }} replace />;
  }

  return children;
};

export default DeliveryProtectedRoute;
