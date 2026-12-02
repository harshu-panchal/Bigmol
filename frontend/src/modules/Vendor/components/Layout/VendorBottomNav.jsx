import { FiHome, FiPackage, FiShoppingBag, FiDollarSign } from 'react-icons/fi';
import BottomNavBar from '../../../../shared/components/Layout/BottomNavBar';

const items = [
  { path: '/vendor/dashboard', icon: FiHome, label: 'Home', exact: true },
  { path: '/vendor/products', icon: FiPackage, label: 'Products' },
  { path: '/vendor/orders/all-orders', icon: FiShoppingBag, label: 'Orders' },
  { path: '/vendor/earnings', icon: FiDollarSign, label: 'Earnings' },
];

const VendorBottomNav = () => <BottomNavBar items={items} className="lg:hidden" />;

export default VendorBottomNav;
