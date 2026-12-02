import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useWishlistStore } from "../store/wishlistStore";
import { useCartStore } from "../store/useStore";
import { useAuthStore } from "../store/authStore";
import { useAdminAuthStore } from "../../modules/Admin/store/adminStore";
import { useVendorAuthStore } from "../../modules/Vendor/store/vendorAuthStore";
import { useDeliveryAuthStore } from "../../modules/Delivery/store/deliveryStore";

const isStorefrontPath = (pathname = "/") =>
  !pathname.startsWith("/admin") &&
  !pathname.startsWith("/vendor") &&
  !pathname.startsWith("/delivery");

const AppBootstrap = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isUserAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => {
    // Sync refreshed tokens from api.js to Zustand stores
    const onTokenRefreshed = (e) => {
      const { scope, accessToken, refreshToken } = e.detail || {};
      if (!accessToken) return;
      if (scope === "admin") {
        useAdminAuthStore.setState({ token: accessToken, refreshToken, isAuthenticated: true });
      } else if (scope === "vendor") {
        useVendorAuthStore.setState({ token: accessToken, refreshToken, isAuthenticated: true });
      } else if (scope === "delivery") {
        useDeliveryAuthStore.setState({ token: accessToken, refreshToken, isAuthenticated: true });
      } else if (scope === "user") {
        useAuthStore.setState({ token: accessToken, refreshToken, isAuthenticated: true });
      }
    };

    // Sync cleared sessions from api.js back into Zustand stores to avoid redirect loops
    const onAuthCleared = (e) => {
      const { scope } = e.detail || {};
      if (scope === "admin") {
        useAdminAuthStore.setState({ admin: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false });
      } else if (scope === "vendor") {
        useVendorAuthStore.setState({ vendor: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false });
      } else if (scope === "delivery") {
        useDeliveryAuthStore.setState({ deliveryBoy: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false });
      } else if (scope === "user") {
        useAuthStore.setState({ user: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false });
      }
    };

    // Smooth SPA navigation for session expiry instead of hard page reload
    const onAuthRedirect = (e) => {
      const targetPath = e.detail?.path;
      if (targetPath && window.location.pathname !== targetPath) {
        navigate(targetPath, { replace: true });
      }
    };

    window.addEventListener("auth:token-refreshed", onTokenRefreshed);
    window.addEventListener("auth:cleared", onAuthCleared);
    window.addEventListener("auth:redirect", onAuthRedirect);

    return () => {
      window.removeEventListener("auth:token-refreshed", onTokenRefreshed);
      window.removeEventListener("auth:cleared", onAuthCleared);
      window.removeEventListener("auth:redirect", onAuthRedirect);
    };
  }, [navigate]);

  useEffect(() => {
    useCartStore.getState().reconcileWithAuth?.();
    if (!isStorefrontPath(pathname)) return;
    if (isUserAuthenticated) {
      useWishlistStore.getState().ensureHydrated();
    }
    if (useCartStore.getState().ensureHydrated) {
      useCartStore.getState().ensureHydrated();
    }
  }, [pathname, isUserAuthenticated]);

  return null;
};

export default AppBootstrap;
