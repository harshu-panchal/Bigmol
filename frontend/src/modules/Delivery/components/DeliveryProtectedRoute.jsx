import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useDeliveryAuthStore } from '../store/deliveryStore';
import { isScopeAuthorized } from '../../../shared/utils/panelAuth';

const DeliveryProtectedRoute = ({ children }) => {
  const { deliveryBoy } = useDeliveryAuthStore();
  const location = useLocation();
  const isAuthorized = isScopeAuthorized('delivery', deliveryBoy ? 'delivery' : '');

  useEffect(() => {
    if (!isAuthorized) {
      localStorage.removeItem('delivery-token');
      localStorage.removeItem('delivery-refresh-token');
      localStorage.removeItem('delivery-auth-storage');
      useDeliveryAuthStore.setState({ deliveryBoy: null, token: null, refreshToken: null, isAuthenticated: false });
    }
  }, [isAuthorized]);

  if (!isAuthorized) {
    return <Navigate to="/delivery/login" state={{ from: location }} replace />;
  }

  return children;
};

export default DeliveryProtectedRoute;
