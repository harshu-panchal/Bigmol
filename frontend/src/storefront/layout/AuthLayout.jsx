import { useEffect } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiCreditCard, FiTag, FiTruck } from 'react-icons/fi';
import { appLogo } from '../../data/logos';
import { IconButton } from '../ui';

const FACTS = [
  [FiTag, 'Independent sellers', 'Shop thousands of products from sellers across India.'],
  [FiCreditCard, 'Pay how you like', 'UPI, cards, EMI or cash on delivery.'],
  [FiTruck, 'Every order tracked', 'Follow each parcel from the seller to your door.'],
];

const AuthLayout = () => {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-white grid md:grid-cols-[1fr_minmax(0,560px)] lg:grid-cols-[1fr_minmax(0,640px)]">
      <div className="flex flex-col min-h-screen">
        <header className="h-16 px-2 md:px-8 flex items-center justify-between" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <IconButton icon={FiArrowLeft} label="Back" className="md:hidden" onClick={() => navigate(-1)} />
          <Link to="/home" aria-label="BigMol home" className="hidden md:block">
            {appLogo?.src ? <img src={appLogo.src} alt="BigMol" className="h-8 w-auto" /> : <span className="text-lg font-semibold">BigMol</span>}
          </Link>
          <Link to="/home" className="text-sm font-medium text-gray-700 hover:text-gray-900 px-3">
            Continue browsing
          </Link>
        </header>
        <main id="main-content" className="flex-1 flex items-start md:items-center justify-center px-4 sm:px-6 pt-4 pb-12 min-w-0">
          <div className="w-full max-w-[400px] min-w-0">
            <Outlet />
          </div>
        </main>
      </div>
      <aside aria-label="Store highlights" className="hidden md:flex flex-col justify-end bg-gray-100 border-l border-gray-200 p-12 lg:p-16">
        <p className="text-[28px] leading-9 font-semibold text-gray-900 max-w-[420px]">
          Independent sellers, one checkout
        </p>
        <ul className="mt-10 space-y-6 max-w-[420px]">
          {FACTS.map(([Icon, title, body]) => (
            <li key={title} className="flex gap-4">
              <span className="w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center flex-shrink-0 text-gray-700">
                <Icon aria-hidden />
              </span>
              <div>
                <p className="text-[15px] font-medium text-gray-900">{title}</p>
                <p className="text-sm text-gray-600 mt-0.5">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
};

export const AuthHeading = ({ title, body }) => {
  useEffect(() => {
    if (title) document.title = `${title} · BigMol`;
  }, [title]);

  return (
    <div className="mb-8">
      <h1 className="text-[26px] leading-8 font-semibold text-gray-900">{title}</h1>
      {body && <p className="mt-2 text-[15px] text-gray-600">{body}</p>}
    </div>
  );
};

export default AuthLayout;
