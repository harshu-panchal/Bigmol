import { useNavigate, useLocation } from 'react-router-dom';
import { FiSettings, FiCreditCard } from 'react-icons/fi';
import { motion } from 'framer-motion';
import StoreSettings from './settings/StoreSettings';
import PaymentSettings from './settings/PaymentSettings';

// Delivery lives on the Delivery Charges page, addresses on Pickup Locations, and the account on Profile.
const TABS = [
  { id: 'store', label: 'Store', icon: FiSettings, component: StoreSettings, path: '/vendor/settings/store' },
  { id: 'payment', label: 'Payouts & tax', icon: FiCreditCard, component: PaymentSettings, path: '/vendor/settings/payment' },
];

const VendorSettings = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = TABS.find((t) => pathname.startsWith(t.path)) || TABS[0];
  const ActiveComponent = active.component;

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6 max-w-full overflow-x-hidden">
      <div className="lg:hidden">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Settings</h1>
        <p className="text-sm sm:text-base text-gray-600">Your store page, payouts and tax details</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 max-w-full overflow-x-hidden">
        <div className="border-b border-gray-200 flex overflow-x-auto scrollbar-hide">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.path)}
                className={`flex items-center gap-2 px-4 md:px-6 py-3 sm:py-4 border-b-2 transition-colors whitespace-nowrap text-sm ${
                  active.id === tab.id ? 'border-purple-600 text-purple-600 font-semibold' : 'border-transparent text-gray-600 hover:text-gray-800'
                }`}
              >
                <Icon className="text-base sm:text-lg" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="p-3 sm:p-4 md:p-6">
          <ActiveComponent />
        </div>
      </div>
    </motion.div>
  );
};

export default VendorSettings;
