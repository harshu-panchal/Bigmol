import { lazy } from 'react';
import { Link, Navigate, Route, useSearchParams } from 'react-router-dom';
import StoreLayout from './layout/StoreLayout';
import Home from './pages/Home';
import ProtectedRoute from '../shared/components/Auth/ProtectedRoute';
import { useFeature } from './lib/storeSettings';
import { PageHeader } from './ui';
import {
  loadAccount,
  loadAuthLayout,
  loadAuthPages,
  loadBrowse,
  loadCheckout,
  loadHelp,
  loadListings,
  loadOrders,
  loadPolicy,
  loadProduct,
} from './lib/prefetch';

const lazyNamed = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));

const AuthLayout = lazy(loadAuthLayout);
const Product = lazy(loadProduct);
const Checkout = lazy(loadCheckout);
const CategoriesPage = lazyNamed(loadBrowse, 'CategoriesPage');
const SearchPage = lazyNamed(loadBrowse, 'SearchPage');
const BrandPage = lazyNamed(loadListings, 'BrandPage');
const CampaignPage = lazyNamed(loadListings, 'CampaignPage');
const CategoryPage = lazyNamed(loadListings, 'CategoryPage');
const DailyDealsPage = lazyNamed(loadListings, 'DailyDealsPage');
const FlashSalePage = lazyNamed(loadListings, 'FlashSalePage');
const NewArrivalsPage = lazyNamed(loadListings, 'NewArrivalsPage');
const OffersPage = lazyNamed(loadListings, 'OffersPage');
const SellerPage = lazyNamed(loadListings, 'SellerPage');
const OrderConfirmationPage = lazyNamed(loadOrders, 'OrderConfirmationPage');
const OrderDetailPage = lazyNamed(loadOrders, 'OrderDetailPage');
const OrdersPage = lazyNamed(loadOrders, 'OrdersPage');
const TrackOrderPage = lazyNamed(loadOrders, 'TrackOrderPage');
const AccountPage = lazyNamed(loadAccount, 'AccountPage');
const AddressesPage = lazyNamed(loadAccount, 'AddressesPage');
const NotificationsPage = lazyNamed(loadAccount, 'NotificationsPage');
const SecurityPage = lazyNamed(loadAccount, 'SecurityPage');
const WishlistPage = lazyNamed(loadAccount, 'WishlistPage');
const WalletPage = lazyNamed(loadAccount, 'WalletPage');
const PolicyPage = lazy(loadPolicy);
const HelpPage = lazy(loadHelp);
const ForgotPasswordPage = lazyNamed(loadAuthPages, 'ForgotPasswordPage');
const LoginPage = lazyNamed(loadAuthPages, 'LoginPage');
const RegisterPage = lazyNamed(loadAuthPages, 'RegisterPage');
const ResetPasswordPage = lazyNamed(loadAuthPages, 'ResetPasswordPage');
const VerificationPage = lazyNamed(loadAuthPages, 'VerificationPage');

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

const StorefrontPoliciesRedirect = () => {
  const [params] = useSearchParams();
  const type = params.get('type');
  if (type === 'privacy-policy') return <Navigate to="/privacy-policy" replace />;
  if (type === 'refund-policy') return <Navigate to="/refund-policy" replace />;
  return <Navigate to="/terms-conditions" replace />;
};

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
      <Route path="/terms-and-conditions" element={<Navigate to="/terms-conditions" replace />} />
      <Route path="/policies" element={<StorefrontPoliciesRedirect />} />
      <Route path="/policies/privacy-policy" element={<Navigate to="/privacy-policy" replace />} />
      <Route path="/policies/refund-policy" element={<Navigate to="/refund-policy" replace />} />
      <Route path="/policies/terms-conditions" element={<Navigate to="/terms-conditions" replace />} />
      <Route path="/policies/terms-and-conditions" element={<Navigate to="/terms-conditions" replace />} />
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
      <Route path="/wallet" element={guard(<WalletPage />)} />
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
