import { FiHome, FiGrid, FiSearch, FiHeart, FiUser } from 'react-icons/fi';
import BottomNavBar from '../../../../shared/components/Layout/BottomNavBar';
import { useWishlistStore } from '../../../../shared/store/wishlistStore';
import { useAuthStore } from '../../../../shared/store/authStore';

const MobileBottomNav = () => {
  const wishlistCount = useWishlistStore((state) => state.getItemCount());
  const { isAuthenticated } = useAuthStore();

  const items = [
    { path: '/home', icon: FiHome, label: 'Home', exact: true },
    { path: '/categories', icon: FiGrid, label: 'Categories' },
    { path: '/search', icon: FiSearch, label: 'Search' },
    { path: '/wishlist', icon: FiHeart, label: 'Wishlist', badge: wishlistCount },
    { path: isAuthenticated ? '/profile' : '/login', icon: FiUser, label: 'Account' },
  ];

  return <BottomNavBar items={items} className="md:hidden" />;
};

export default MobileBottomNav;
