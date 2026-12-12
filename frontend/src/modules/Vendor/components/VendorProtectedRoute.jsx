import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useVendorAuthStore } from '../store/vendorAuthStore';
import { isScopeAuthorized } from '../../../shared/utils/panelAuth';

const VendorProtectedRoute = ({ children }) => {
  const { vendor } = useVendorAuthStore();
  const location = useLocation();
  const isAuthorized = isScopeAuthorized('vendor', vendor ? 'vendor' : '');

  useEffect(() => {
    if (!isAuthorized) {
      localStorage.removeItem('vendor-token');
      localStorage.removeItem('vendor-refresh-token');
      localStorage.removeItem('vendor-auth-storage');
      useVendorAuthStore.setState({ vendor: null, token: null, refreshToken: null, isAuthenticated: false });
    }
  }, [isAuthorized]);

  if (!isAuthorized) {
    return <Navigate to="/vendor/login" state={{ from: location }} replace />;
  }

  return children;
};

export default VendorProtectedRoute;
