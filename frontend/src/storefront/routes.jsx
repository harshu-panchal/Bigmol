import { lazy } from 'react';
import { Link, Route } from 'react-router-dom';
import ProtectedRoute from '../shared/components/Auth/ProtectedRoute';
import { useFeature } from './lib/storeSettings';
import { PageHeader } from './ui';

const lazyNamed = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));

const StoreLayout = lazy(() => import('./layout/StoreLayout'));
const AuthLayout = lazy(() => import('./layout/AuthLayout'));
const Home = lazy(() => import('./pages/Home'));
const Product = lazy(() => import('./pages/Product'));
const Checkout = lazy(() => import('./pages/Checkout'));
const CategoriesPage = lazyNamed(() => import('./pages/Browse'), 'CategoriesPage');
const SearchPage = lazyNamed(() => import('./pages/Browse'), 'SearchPage');
const BrandPage = lazyNamed(() => import('./pages/Listings'), 'BrandPage');
const CampaignPage = lazyNamed(() => import('./pages/Listings'), 'CampaignPage');
const CategoryPage = lazyNamed(() => import('./pages/Listings'), 'CategoryPage');
const DailyDealsPage = lazyNamed(() => import('./pages/Listings'), 'DailyDealsPage');
const FlashSalePage = lazyNamed(() => import('./pages/Listings'), 'FlashSalePage');
const NewArrivalsPage = lazyNamed(() => import('./pages/Listings'), 'NewArrivalsPage');
const OffersPage = lazyNamed(() => import('./pages/Listings'), 'OffersPage');
const SellerPage = lazyNamed(() => import('./pages/Listings'), 'SellerPage');
const OrderConfirmationPage = lazyNamed(() => import('./pages/Orders'), 'OrderConfirmationPage');
const OrderDetailPage = lazyNamed(() => import('./pages/Orders'), 'OrderDetailPage');
const OrdersPage = lazyNamed(() => import('./pages/Orders'), 'OrdersPage');
const TrackOrderPage = lazyNamed(() => import('./pages/Orders'), 'TrackOrderPage');
const AccountPage = lazyNamed(() => import('./pages/Account'), 'AccountPage');
const AddressesPage = lazyNamed(() => import('./pages/Account'), 'AddressesPage');
const NotificationsPage = lazyNamed(() => import('./pages/Account'), 'NotificationsPage');
const SecurityPage = lazyNamed(() => import('./pages/Account'), 'SecurityPage');
const WishlistPage = lazyNamed(() => import('./pages/Account'), 'WishlistPage');
const PolicyPage = lazy(() => import('./pages/Policy'));
const HelpPage = lazy(() => import('./pages/Help'));
const ForgotPasswordPage = lazyNamed(() => import('./pages/Auth'), 'ForgotPasswordPage');
const LoginPage = lazyNamed(() => import('./pages/Auth'), 'LoginPage');
const RegisterPage = lazyNamed(() => import('./pages/Auth'), 'RegisterPage');
const ResetPasswordPage = lazyNamed(() => import('./pages/Auth'), 'ResetPasswordPage');
const VerificationPage = lazyNamed(() => import('./pages/Auth'), 'VerificationPage');

/** Pages an admin can switch off in Settings → Content & Features. */
const FeatureGate = ({ feature, children }) =>
  useFeature(feature) ? (
    children
  ) : (
    <>
      <PageHeader title="Store notice" />
      <div className="mx-auto px-4 md:px-6 lg:px-8 max-w-[880px] py-16 text-center">
        <h2 className="text-lg font-semibold text-gray-900">Not available right now</h2>
        <p className="mt-2 text-sm text-gray-500">This part of the store is switched off.</p>
        <Link
          to="/home"
          className="mt-6 inline-flex h-10 px-5 items-center rounded-full bg-primary-600 text-white text-sm font-medium hover:bg-primary-700"
        >
          Back to shop
        </Link>
      </div>
    </>
  );

const guard = (el) => <ProtectedRoute>{el}</ProtectedRoute>;

/** Customer storefront routes. Rendered inside <Routes> in App.jsx. */
const storefrontRoutes = (
  <>
    <Route element={<StoreLayout />}>
      <Route path="/" element={<Home />} />
      <Route path="/home" element={<Home />} />
      <Route path="/product/:id" element={<Product />} />
      <Route path="/seller/:id" element={<SellerPage />} />
      <Route path="/category/:id" element={<CategoryPage />} />
      <Route path="/brand/:id" element={<BrandPage />} />
      <Route path="/categories" element={<CategoriesPage />} />
      <Route path="/search" element={<SearchPage />} />
      <Route path="/offers" element={<OffersPage />} />
      <Route path="/daily-deals" element={<FeatureGate feature="dailyDealsEnabled"><DailyDealsPage /></FeatureGate>} />
      <Route path="/flash-sale" element={<FeatureGate feature="flashSaleEnabled"><FlashSalePage /></FeatureGate>} />
      <Route path="/new-arrivals" element={<NewArrivalsPage />} />
      <Route path="/sale/:slug" element={<CampaignPage />} />
      <Route path="/track-order/:orderId" element={<TrackOrderPage />} />
      <Route path="/privacy-policy" element={<PolicyPage type="privacy-policy" />} />
      <Route path="/refund-policy" element={<PolicyPage type="refund-policy" />} />
      <Route path="/terms-conditions" element={<PolicyPage type="terms-conditions" />} />
      <Route path="/checkout" element={guard(<Checkout />)} />
      <Route path="/order-confirmation/:orderId" element={guard(<OrderConfirmationPage />)} />
      <Route path="/orders" element={guard(<OrdersPage />)} />
      <Route path="/orders/:orderId" element={guard(<OrderDetailPage />)} />
      <Route path="/wishlist" element={guard(<FeatureGate feature="wishlistEnabled"><WishlistPage /></FeatureGate>)} />
      <Route path="/help" element={guard(<HelpPage />)} />
      <Route path="/help/:ticketId" element={guard(<HelpPage />)} />
      <Route path="/profile" element={guard(<AccountPage />)} />
      <Route path="/security" element={guard(<SecurityPage />)} />
      <Route path="/addresses" element={guard(<AddressesPage />)} />
      <Route path="/notifications" element={guard(<NotificationsPage />)} />
    </Route>
    <Route element={<AuthLayout />}>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/verification" element={<VerificationPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
    </Route>
  </>
);

export default storefrontRoutes;
