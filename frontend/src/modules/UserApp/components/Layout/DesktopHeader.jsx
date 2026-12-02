import { Link, useNavigate } from "react-router-dom";
import { useCartStore, useUIStore } from "../../../../shared/store/useStore";
import { useWishlistStore } from "../../../../shared/store/wishlistStore";
import { useAuthStore } from "../../../../shared/store/authStore";
import { appLogo } from "../../../../data/logos";
import SearchBar from "../../../../shared/components/SearchBar";
import {
  FiHeart,
  FiShoppingBag,
  FiUser,
  FiLogOut,
  FiGrid,
  FiBell,
} from "react-icons/fi";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useUserNotificationStore } from "../../store/userNotificationStore";

const DesktopHeader = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuthStore();
  const itemCount = useCartStore((state) => state.getItemCount());
  const wishlistCount = useWishlistStore((state) => state.getItemCount());
  const unreadCount = useUserNotificationStore((state) => state.unreadCount);
  const ensureHydrated = useUserNotificationStore(
    (state) => state.ensureHydrated,
  );
  const toggleCart = useUIStore((state) => state.toggleCart);

  const [showUserMenu, setShowUserMenu] = useState(false);
  const userMenuRef = useRef(null);

  useEffect(() => {
    ensureHydrated();
  }, [ensureHydrated, isAuthenticated]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setShowUserMenu(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    setShowUserMenu(false);
    navigate("/home");
  };

  return (
    <header className="hidden md:block sticky top-0 z-[999] bg-white border-b border-gray-200">
      <div className="container mx-auto px-4 md:px-12 lg:px-24 xl:px-40 h-16 flex items-center justify-between gap-6">
        {/* Logo */}
        <Link to="/home" className="flex-shrink-0 flex items-center gap-2">
          {appLogo.src ? (
            <img
              src={appLogo.src}
              alt={appLogo.alt}
              className="h-9 w-auto object-contain"
            />
          ) : (
            <span className="text-lg font-semibold text-gray-900">BigMol</span>
          )}
        </Link>

        {/* Navigation Links */}
        <nav className="flex items-center gap-1">
          <Link
            to="/home"
            className="h-10 px-3 inline-flex items-center rounded-full text-sm font-medium text-gray-700 hover:bg-gray-100 transition-colors">
            Home
          </Link>
          <Link
            to="/categories"
            className="h-10 px-3 inline-flex items-center rounded-full text-sm font-medium text-gray-700 hover:bg-gray-100 transition-colors">
            Categories
          </Link>
          <Link
            to="/offers"
            className="h-10 px-3 inline-flex items-center rounded-full text-sm font-medium text-gray-700 hover:bg-gray-100 transition-colors">
            Offers
          </Link>
        </nav>

        {/* Search Bar */}
        <div className="flex-1 max-w-xl">
          <SearchBar />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1">
          {/* Wishlist */}
          <Link
            to="/wishlist"
            className="relative w-10 h-10 flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 transition-colors">
            <FiHeart className="text-xl" strokeWidth={1.75} />
            {wishlistCount > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] leading-4 text-center font-medium tabular-nums">
                {wishlistCount > 9 ? "9+" : wishlistCount}
              </span>
            )}
          </Link>

          {/* Cart */}
          <button
            onClick={toggleCart}
            className="relative w-10 h-10 flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 transition-colors">
            <FiShoppingBag className="text-xl" strokeWidth={1.75} />
            {itemCount > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-primary-600 text-white text-[10px] leading-4 text-center font-medium tabular-nums">
                {itemCount > 9 ? "9+" : itemCount}
              </span>
            )}
          </button>

          {/* Notifications */}
          <Link
            to={isAuthenticated ? "/notifications" : "/login"}
            className="relative w-10 h-10 flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 transition-colors">
            <FiBell className="text-xl" strokeWidth={1.75} />
            {isAuthenticated && unreadCount > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] leading-4 text-center font-medium tabular-nums">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Link>

          {/* User Menu */}
          {isAuthenticated ? (
            <div ref={userMenuRef} className="relative">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="ml-2 flex items-center gap-2 h-10 pl-1 pr-3 hover:bg-gray-100 rounded-full transition-colors">
                {user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name}
                    className="w-8 h-8 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-primary-100 text-primary-800 text-sm font-semibold flex items-center justify-center">{(user?.name || "U").charAt(0).toUpperCase()}</span>
                )}
                <span className="hidden lg:block text-sm font-medium text-gray-700 max-w-[100px] truncate">
                  {user?.name || "User"}
                </span>
              </button>

              <AnimatePresence>
                {showUserMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15, ease: [0.2, 0, 0, 1] }}
                    className="absolute right-0 mt-2 bg-white rounded-xl shadow-xl border border-gray-200 p-1.5 z-[60] min-w-[220px]">
                    <div className="px-3 py-2 border-b border-gray-200 mb-2">
                      <p className="font-semibold text-gray-800 text-sm">
                        {user?.name || "User"}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        {user?.email || ""}
                      </p>
                    </div>
                    <Link
                      to="/profile"
                      onClick={() => setShowUserMenu(false)}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 rounded-lg transition-colors text-left w-full">
                      <FiUser className="text-gray-500" />
                      <span className="text-gray-700 text-sm">Profile</span>
                    </Link>
                    <Link
                      to="/orders"
                      onClick={() => setShowUserMenu(false)}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 rounded-lg transition-colors text-left w-full">
                      <FiShoppingBag className="text-gray-500" />
                      <span className="text-gray-700 text-sm">Orders</span>
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-red-50 rounded-lg transition-colors text-left w-full text-red-600 mt-1">
                      <FiLogOut className="text-red-500" />
                      <span className="text-sm">Log out</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <Link
              to="/login"
              className="ml-2 h-10 px-5 inline-flex items-center bg-primary-600 text-white rounded-full text-sm font-medium hover:bg-primary-700 transition-colors">
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};

export default DesktopHeader;
