import { FiHome, FiPackage, FiShoppingBag, FiSettings } from 'react-icons/fi';
import BottomNavBar from '../../../../shared/components/Layout/BottomNavBar';

const items = [
  { path: '/admin/dashboard', icon: FiHome, label: 'Home', exact: true },
  { path: '/admin/products', icon: FiPackage, label: 'Products' },
  { path: '/admin/orders', icon: FiShoppingBag, label: 'Orders' },
  { path: '/admin/settings', icon: FiSettings, label: 'Settings' },
];

const AdminBottomNav = () => <BottomNavBar items={items} className="lg:hidden" />;

export default AdminBottomNav;
