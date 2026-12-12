import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminAuthStore } from '../store/adminStore';
import { isScopeAuthorized } from '../../../shared/utils/panelAuth';

const AdminProtectedRoute = ({ children }) => {
  const { admin } = useAdminAuthStore();
  const location = useLocation();
  const isAuthorized = isScopeAuthorized('admin', admin?.role || '');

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
