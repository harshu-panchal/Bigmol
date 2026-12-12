import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { isScopeAuthorized } from '../../utils/panelAuth';

const ProtectedRoute = ({ children }) => {
  const userRole = useAuthStore((s) => s.user?.role);
  const location = useLocation();
  const isAuthorized = isScopeAuthorized('user', userRole || '');

  useEffect(() => {
    if (!isAuthorized) {
      localStorage.removeItem('token');
      localStorage.removeItem('refresh-token');
      localStorage.removeItem('auth-storage');
      useAuthStore.setState({ user: null, token: null, refreshToken: null, isAuthenticated: false });
    }
  }, [isAuthorized]);

  if (!isAuthorized) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

export default ProtectedRoute;
