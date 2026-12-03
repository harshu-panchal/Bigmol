import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useWishlistStore } from "../store/wishlistStore";
import { useCartStore } from "../store/useStore";
import { useAuthStore } from "../store/authStore";

const isStorefrontPath = (pathname = "/") =>
  !pathname.startsWith("/admin") &&
  !pathname.startsWith("/vendor") &&
  !pathname.startsWith("/delivery");

const loadPanelAuthStore = async (scope) => {
  if (scope === "admin") {
    return (await import("../../modules/Admin/store/adminStore")).useAdminAuthStore;
  }
  if (scope === "vendor") {
    return (await import("../../modules/Vendor/store/vendorAuthStore")).useVendorAuthStore;
  }
  if (scope === "delivery") {
    return (await import("../../modules/Delivery/store/deliveryStore")).useDeliveryAuthStore;
  }
  return null;
};

const AppBootstrap = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isUserAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUserId = useAuthStore((s) => s.user?.id || s.user?._id || "");
  const isStorefront = isStorefrontPath(pathname);

  useEffect(() => {
    // Sync refreshed tokens from api.js to Zustand stores (panel stores loaded lazily on demand)
    const onTokenRefreshed = async (e) => {
      const { scope, accessToken, refreshToken } = e.detail || {};
      if (!accessToken) return;
      if (scope === "user") {
        useAuthStore.setState({ token: accessToken, refreshToken, isAuthenticated: true });
        return;
      }
      const store = await loadPanelAuthStore(scope);
      store?.setState({ token: accessToken, refreshToken, isAuthenticated: true });
    };

    // Sync cleared sessions from api.js back into Zustand stores to avoid redirect loops
    const onAuthCleared = async (e) => {
      const { scope } = e.detail || {};
      if (scope === "admin") {
        const store = await loadPanelAuthStore("admin");
        store?.setState({ admin: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false });
      } else if (scope === "vendor") {
        const store = await loadPanelAuthStore("vendor");
        store?.setState({ vendor: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false });
      } else if (scope === "delivery") {
        const store = await loadPanelAuthStore("delivery");
        store?.setState({ deliveryBoy: null, token: null, refreshToken: null, isAuthenticated: false, isLoading: false });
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
    if (!isStorefront) return;
    if (isUserAuthenticated) {
      useWishlistStore.getState().ensureHydrated();
    }
  }, [isStorefront, isUserAuthenticated, authUserId]);

  return null;
};

export default AppBootstrap;
