import { FiHome, FiPackage, FiTrendingUp, FiUser, FiBell } from 'react-icons/fi';
import BottomNavBar from '../../../../shared/components/Layout/BottomNavBar';
import { useDeliveryNotificationStore } from '../../store/deliveryNotificationStore';

const DeliveryBottomNav = () => {
  const { unreadCount } = useDeliveryNotificationStore();

  const items = [
    { path: '/delivery/dashboard', icon: FiHome, label: 'Today', exact: true },
    { path: '/delivery/orders', icon: FiPackage, label: 'Orders' },
    { path: '/delivery/earnings', icon: FiTrendingUp, label: 'Earnings' },
    { path: '/delivery/notifications', icon: FiBell, label: 'Alerts', badge: unreadCount },
    { path: '/delivery/profile', icon: FiUser, label: 'Profile' },
  ];

  return <BottomNavBar items={items} className="md:hidden" />;
};

export default DeliveryBottomNav;
