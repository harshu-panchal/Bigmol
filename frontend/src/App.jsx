import { Suspense, lazy } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from "react-hot-toast";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

import storefrontRoutes from "./storefront/routes";
import ErrorBoundary from "./shared/components/ErrorBoundary/ErrorBoundary";
import ScrollToTop from "./shared/components/ScrollToTop";
import AppBootstrap from "./shared/components/AppBootstrap";
import FcmManager from "./shared/components/FcmManager";
import OptionalPanelLayout from "./shared/components/OptionalPanelLayout";

// Admin (lazy loaded only when visiting /admin/*)
const AdminLogin = lazy(() => import("./modules/Admin/pages/Login"));
const AdminProtectedRoute = lazy(() => import("./modules/Admin/components/AdminProtectedRoute"));
const AdminLayout = lazy(() => import("./modules/Admin/components/Layout/AdminLayout"));
const Dashboard = lazy(() => import("./modules/Admin/pages/Dashboard"));
const Products = lazy(() => import("./modules/Admin/pages/Products"));
const ProductForm = lazy(() => import("./modules/Admin/pages/ProductForm"));
const AdminOrders = lazy(() => import("./modules/Admin/pages/Orders"));
const OrderDetail = lazy(() => import("./modules/Admin/pages/OrderDetail"));
const ReturnRequests = lazy(() => import("./modules/Admin/pages/ReturnRequests"));
const ReturnRequestDetail = lazy(() => import("./modules/Admin/pages/ReturnRequestDetail"));
const Campaigns = lazy(() => import("./modules/Admin/pages/Campaigns"));
const Analytics = lazy(() => import("./modules/Admin/pages/Analytics"));
const Content = lazy(() => import("./modules/Admin/pages/Content"));
const Settings = lazy(() => import("./modules/Admin/pages/Settings"));
const More = lazy(() => import("./modules/Admin/pages/More"));
const PromoCodes = lazy(() => import("./modules/Admin/pages/PromoCodes"));
const AllOrders = lazy(() => import("./modules/Admin/pages/orders/AllOrders"));
const OrderTracking = lazy(() => import("./modules/Admin/pages/orders/OrderTracking"));
const Invoice = lazy(() => import("./modules/Admin/pages/orders/Invoice"));
const ManageProducts = lazy(() => import("./modules/Admin/pages/products/ManageProducts"));
const TaxPricing = lazy(() => import("./modules/Admin/pages/products/TaxPricing"));
const ProductRatings = lazy(() => import("./modules/Admin/pages/products/ProductRatings"));
const ManageCategories = lazy(() => import("./modules/Admin/pages/categories/ManageCategories"));
const CategoryOrder = lazy(() => import("./modules/Admin/pages/categories/CategoryOrder"));
const ManageBrands = lazy(() => import("./modules/Admin/pages/brands/ManageBrands"));
const ViewCustomers = lazy(() => import("./modules/Admin/pages/customers/ViewCustomers"));
const CustomerAddresses = lazy(() => import("./modules/Admin/pages/customers/Addresses"));
const Transactions = lazy(() => import("./modules/Admin/pages/customers/Transactions"));
const CustomerDetailPage = lazy(() => import("./modules/Admin/pages/customers/CustomerDetailPage"));
const DeliveryBoys = lazy(() => import("./modules/Admin/pages/delivery/DeliveryBoys"));
const CashCollection = lazy(() => import("./modules/Admin/pages/delivery/CashCollection"));
const AssignDelivery = lazy(() => import("./modules/Admin/pages/delivery/AssignDelivery"));
const Vendors = lazy(() => import("./modules/Admin/pages/Vendors"));
const ManageVendors = lazy(() => import("./modules/Admin/pages/vendors/ManageVendors"));
const PendingApprovals = lazy(() => import("./modules/Admin/pages/vendors/PendingApprovals"));
const VendorDetail = lazy(() => import("./modules/Admin/pages/vendors/VendorDetail"));
const CommissionRates = lazy(() => import("./modules/Admin/pages/vendors/CommissionRates"));
const AdminVendorAnalytics = lazy(() => import("./modules/Admin/pages/vendors/VendorAnalytics"));
const HomeSliders = lazy(() => import("./modules/Admin/pages/offers/HomeSliders"));
const FestivalOffers = lazy(() => import("./modules/Admin/pages/offers/FestivalOffers"));
const FreeDeliveryCampaigns = lazy(() => import("./modules/Admin/pages/promotions/FreeDeliveryCampaigns"));
const PushNotifications = lazy(() => import("./modules/Admin/pages/notifications/PushNotifications"));
const CustomMessages = lazy(() => import("./modules/Admin/pages/notifications/CustomMessages"));
const AllNotifications = lazy(() => import("./modules/Admin/pages/notifications/AllNotifications"));
const LiveChat = lazy(() => import("./modules/Admin/pages/support/LiveChat"));
const TicketTypes = lazy(() => import("./modules/Admin/pages/support/TicketTypes"));
const Tickets = lazy(() => import("./modules/Admin/pages/support/Tickets"));
const SalesReport = lazy(() => import("./modules/Admin/pages/reports/SalesReport"));
const InventoryReport = lazy(() => import("./modules/Admin/pages/reports/InventoryReport"));
const ShippingReport = lazy(() => import("./modules/Admin/pages/reports/ShippingReport"));
const SellerPayouts = lazy(() => import("./modules/Admin/pages/vendors/SellerPayouts"));
const RevenueOverview = lazy(() => import("./modules/Admin/pages/finance/RevenueOverview"));
const ProfitLoss = lazy(() => import("./modules/Admin/pages/finance/ProfitLoss"));
const OrderTrends = lazy(() => import("./modules/Admin/pages/finance/OrderTrends"));
const PaymentBreakdown = lazy(() => import("./modules/Admin/pages/finance/PaymentBreakdown"));
const TaxReports = lazy(() => import("./modules/Admin/pages/finance/TaxReports"));
const RefundReports = lazy(() => import("./modules/Admin/pages/finance/RefundReports"));
const GeneralSettings = lazy(() => import("./modules/Admin/pages/settings/GeneralSettings"));
const PaymentShippingSettings = lazy(() => import("./modules/Admin/pages/settings/PaymentShippingSettings"));
const OrdersCustomersSettings = lazy(() => import("./modules/Admin/pages/settings/OrdersCustomersSettings"));
const ProductsInventorySettings = lazy(() => import("./modules/Admin/pages/settings/ProductsInventorySettings"));
const ContentFeaturesSettings = lazy(() => import("./modules/Admin/pages/settings/ContentFeaturesSettings"));
const NotificationsSEOSettings = lazy(() => import("./modules/Admin/pages/settings/NotificationsSEOSettings"));
const PrivacyPolicy = lazy(() => import("./modules/Admin/pages/policies/PrivacyPolicy"));
const RefundPolicy = lazy(() => import("./modules/Admin/pages/policies/RefundPolicy"));
const TermsConditions = lazy(() => import("./modules/Admin/pages/policies/TermsConditions"));
const PushConfig = lazy(() => import("./modules/Admin/pages/firebase/PushConfig"));
const Authentication = lazy(() => import("./modules/Admin/pages/firebase/Authentication"));

// Delivery (lazy loaded only when visiting /delivery/*)
const DeliveryLogin = lazy(() => import("./modules/Delivery/pages/Login"));
const DeliveryRegister = lazy(() => import("./modules/Delivery/pages/Register"));
const DeliveryForgotPassword = lazy(() => import("./modules/Delivery/pages/ForgotPassword"));
const DeliveryResetPassword = lazy(() => import("./modules/Delivery/pages/ResetPassword"));
const DeliveryProtectedRoute = lazy(() => import("./modules/Delivery/components/DeliveryProtectedRoute"));
const DeliveryLayout = lazy(() => import("./modules/Delivery/components/Layout/DeliveryLayout"));
const DeliveryDashboard = lazy(() => import("./modules/Delivery/pages/Dashboard"));
const DeliveryOrders = lazy(() => import("./modules/Delivery/pages/Orders"));
const DeliveryOrderDetail = lazy(() => import("./modules/Delivery/pages/OrderDetail"));
const DeliveryProfile = lazy(() => import("./modules/Delivery/pages/Profile"));
const DeliveryNotifications = lazy(() => import("./modules/Delivery/pages/Notifications"));
const DeliveryEarnings = lazy(() => import("./modules/Delivery/pages/Earnings"));

// Vendor (lazy loaded only when visiting /vendor/*)
const VendorLogin = lazy(() => import("./modules/Vendor/pages/Login"));
const VendorRegister = lazy(() => import("./modules/Vendor/pages/Register"));
const VendorVerification = lazy(() => import("./modules/Vendor/pages/Verification"));
const VendorForgotPassword = lazy(() => import("./modules/Vendor/pages/ForgotPassword"));
const VendorResetPassword = lazy(() => import("./modules/Vendor/pages/ResetPassword"));
const VendorProtectedRoute = lazy(() => import("./modules/Vendor/components/VendorProtectedRoute"));
const VendorLayout = lazy(() => import("./modules/Vendor/components/Layout/VendorLayout"));
const VendorDashboard = lazy(() => import("./modules/Vendor/pages/Dashboard"));
const VendorProducts = lazy(() => import("./modules/Vendor/pages/Products"));
const VendorManageProducts = lazy(() => import("./modules/Vendor/pages/products/ManageProducts"));
const VendorProductForm = lazy(() => import("./modules/Vendor/pages/products/ProductForm"));
const VendorOrders = lazy(() => import("./modules/Vendor/pages/Orders"));
const VendorAllOrders = lazy(() => import("./modules/Vendor/pages/orders/AllOrders"));
const VendorOrderTracking = lazy(() => import("./modules/Vendor/pages/orders/OrderTracking"));
const VendorOrderDetail = lazy(() => import("./modules/Vendor/pages/orders/OrderDetail"));
const VendorEarnings = lazy(() => import("./modules/Vendor/pages/Earnings"));
const VendorSettings = lazy(() => import("./modules/Vendor/pages/Settings"));
const VendorProfile = lazy(() => import("./modules/Vendor/pages/settings/ProfileSettings"));
const VendorChat = lazy(() => import("./modules/Vendor/pages/Chat"));
const VendorReturnRequests = lazy(() => import("./modules/Vendor/pages/ReturnRequests"));
const VendorReturnRequestDetail = lazy(() => import("./modules/Vendor/pages/returns/ReturnRequestDetail"));
const VendorProductReviews = lazy(() => import("./modules/Vendor/pages/ProductReviews"));
const PoliciesView = lazy(() => import("./shared/components/PoliciesView"));
const PublicPanelPolicyPage = lazy(() => import("./shared/components/PublicPanelPolicyPage"));
const VendorShippingManagement = lazy(() => import("./modules/Vendor/pages/ShippingManagement"));
const VendorCustomers = lazy(() => import("./modules/Vendor/pages/Customers"));
const VendorCustomerDetail = lazy(() => import("./modules/Vendor/pages/CustomerDetail"));
const VendorInventoryReports = lazy(() => import("./modules/Vendor/pages/InventoryReports"));
const VendorPerformanceMetrics = lazy(() => import("./modules/Vendor/pages/PerformanceMetrics"));
const VendorNotifications = lazy(() => import("./modules/Vendor/pages/Notifications"));
const VendorSupportTickets = lazy(() => import("./modules/Vendor/pages/SupportTickets"));
const VendorPickupLocations = lazy(() => import("./modules/Vendor/pages/PickupLocations"));
const VendorDeliveryBoys = lazy(() => import("./modules/Vendor/pages/DeliveryBoys"));
const VendorReports = lazy(() => import("./modules/Vendor/pages/Reports"));
const VendorCampaigns = lazy(() => import("./modules/Vendor/pages/Campaigns"));

const RouteFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <div className="w-8 h-8 rounded-full border-2 border-gray-200 border-t-primary-600 animate-spin" />
  </div>
);

const PUBLIC_POLICY_SLUGS = ['privacy-policy', 'terms-conditions', 'refund-policy'];

const renderPublicPanelPolicyRoutes = (panel, { includePoliciesRoot = false } = {}) => (
  <>
    {PUBLIC_POLICY_SLUGS.map((slug) => (
      <Route
        key={`${panel}-${slug}`}
        path={`/${panel}/${slug}`}
        element={<PublicPanelPolicyPage panel={panel} type={slug} />}
      />
    ))}
    <Route
      path={`/${panel}/terms-and-conditions`}
      element={<Navigate to={`/${panel}/terms-conditions`} replace />}
    />
    {includePoliciesRoot && (
      <>
        {PUBLIC_POLICY_SLUGS.map((slug) => (
          <Route
            key={`${panel}-policies-${slug}`}
            path={`/${panel}/policies/${slug}`}
            element={<Navigate to={`/${panel}/${slug}`} replace />}
          />
        ))}
        <Route
          path={`/${panel}/policies/terms-and-conditions`}
          element={<Navigate to={`/${panel}/terms-conditions`} replace />}
        />
      </>
    )}
  </>
);

// Inner component that has access to useLocation
const AppRoutes = () => {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
      {storefrontRoutes}
      {/* Admin Routes */}
      <Route path="/admin/login" element={<AdminLogin />} />
      {renderPublicPanelPolicyRoutes('admin')}
      <Route
        path="/admin"
        element={
          <AdminProtectedRoute>
            <AdminLayout />
          </AdminProtectedRoute>
        }>
        <Route index element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="products" element={<Products />} />
        <Route path="products/add-product" element={<ProductForm />} />
        <Route path="products/manage-products" element={<ManageProducts />} />
        <Route path="products/tax-pricing" element={<TaxPricing />} />
        <Route path="products/product-ratings" element={<ProductRatings />} />
        <Route path="products/:id" element={<ProductForm />} />
        <Route path="more" element={<More />} />
        <Route path="categories" element={<Navigate to="/admin/categories/manage-categories" replace />} />
        <Route
          path="categories/manage-categories"
          element={<ManageCategories />}
        />
        <Route path="categories/category-order" element={<CategoryOrder />} />
        <Route path="brands" element={<Navigate to="/admin/brands/manage-brands" replace />} />
        <Route path="brands/manage-brands" element={<ManageBrands />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="orders/:id/invoice" element={<Invoice />} />
        <Route path="orders/all-orders" element={<AllOrders />} />
        <Route path="orders/order-tracking" element={<OrderTracking />} />
        <Route path="return-requests" element={<ReturnRequests />} />
        <Route path="return-requests/:id" element={<ReturnRequestDetail />} />
        <Route path="customers" element={<Navigate to="/admin/customers/view-customers" replace />} />
        <Route path="customers/view-customers" element={<ViewCustomers />} />
        <Route path="customers/addresses" element={<CustomerAddresses />} />
        <Route path="customers/transactions" element={<Transactions />} />
        <Route path="customers/:id" element={<CustomerDetailPage />} />

        <Route path="delivery" element={<DeliveryBoys />} />
        <Route path="delivery/delivery-boys" element={<DeliveryBoys />} />
        <Route path="delivery/cash-collection" element={<CashCollection />} />
        <Route path="delivery/assign-delivery" element={<AssignDelivery />} />
        <Route path="vendors" element={<Vendors />} />
        <Route path="vendors/manage-vendors" element={<ManageVendors />} />
        <Route
          path="vendors/pending-approvals"
          element={<PendingApprovals />}
        />
        <Route path="vendors/commission-rates" element={<CommissionRates />} />
        <Route path="vendors/payouts" element={<SellerPayouts />} />
        <Route
          path="vendors/vendor-analytics"
          element={<AdminVendorAnalytics />}
        />
        <Route path="vendors/:id" element={<VendorDetail />} />

        {/* Promotions & Marketing */}
        <Route
          path="promotions"
          element={<Navigate to="/admin/promotions/campaigns" replace />}
        />
        <Route path="promotions/campaigns" element={<Campaigns />} />
        <Route path="promotions/delivery" element={<FreeDeliveryCampaigns />} />
        <Route path="promotions/free-shipping" element={<Navigate to="/admin/promotions/delivery" replace />} />
        <Route path="promotions/banners" element={<HomeSliders />} />
        <Route path="promotions/coupons" element={<PromoCodes />} />

        {/* Backwards-compatibility redirects */}
        <Route
          path="campaigns"
          element={<Navigate to="/admin/promotions/campaigns" replace />}
        />
        <Route
          path="offers"
          element={<Navigate to="/admin/promotions/banners" replace />}
        />
        <Route
          path="offers/home-sliders"
          element={<Navigate to="/admin/promotions/banners" replace />}
        />
        <Route
          path="offers/festival-offers"
          element={<Navigate to="/admin/promotions/campaigns" replace />}
        />
        <Route
          path="promocodes"
          element={<Navigate to="/admin/promotions/coupons" replace />}
        />
        <Route
          path="banners"
          element={<Navigate to="/admin/promotions/banners" replace />}
        />
        <Route path="notifications" element={<AllNotifications />} />
        <Route
          path="notifications/push-notifications"
          element={<PushNotifications />}
        />
        <Route
          path="notifications/custom-messages"
          element={<CustomMessages />}
        />
        <Route path="support" element={<Tickets />} />
        <Route path="support/live-chat" element={<LiveChat />} />
        <Route path="support/ticket-types" element={<TicketTypes />} />
        <Route path="support/tickets" element={<Tickets />} />
        <Route path="reports" element={<SalesReport />} />
        <Route path="reports/sales-report" element={<SalesReport />} />
        <Route path="reports/inventory-report" element={<InventoryReport />} />
        <Route path="reports/shipping-report" element={<ShippingReport />} />
        <Route path="finance" element={<RevenueOverview />} />
        <Route path="finance/revenue-overview" element={<RevenueOverview />} />
        <Route path="finance/profit-loss" element={<ProfitLoss />} />
        <Route path="finance/order-trends" element={<OrderTrends />} />
        <Route
          path="finance/payment-breakdown"
          element={<PaymentBreakdown />}
        />
        <Route path="finance/tax-reports" element={<TaxReports />} />
        <Route path="finance/refund-reports" element={<RefundReports />} />
        <Route path="analytics" element={<Analytics />} />
        <Route
          path="settings"
          element={<Navigate to="/admin/settings/general" replace />}
        />
        <Route path="settings/general" element={<Settings />} />
        <Route path="settings/payment-shipping" element={<Settings />} />
        <Route path="settings/orders-customers" element={<Settings />} />
        <Route path="settings/products-inventory" element={<Settings />} />
        <Route path="settings/content-features" element={<Settings />} />
        <Route path="settings/notifications-seo" element={<Settings />} />
        <Route path="policies" element={<PrivacyPolicy />} />
        <Route path="policies/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="policies/refund-policy" element={<RefundPolicy />} />
        <Route path="policies/terms-conditions" element={<TermsConditions />} />
        <Route path="firebase" element={<PushConfig />} />
        <Route path="firebase/push-config" element={<PushConfig />} />
        <Route path="firebase/authentication" element={<Authentication />} />
        <Route path="reviews" element={<Navigate to="/admin/products/product-ratings" replace />} />
        <Route path="content" element={<Content />} />
      </Route>
      {/* Delivery Routes */}
      <Route path="/delivery/login" element={<DeliveryLogin />} />
      <Route path="/delivery/register" element={<DeliveryRegister />} />
      <Route
        path="/delivery/forgot-password"
        element={<DeliveryForgotPassword />}
      />
      <Route
        path="/delivery/reset-password"
        element={<DeliveryResetPassword />}
      />
      {renderPublicPanelPolicyRoutes('delivery', { includePoliciesRoot: true })}
      <Route
        path="/delivery/policies"
        element={
          <OptionalPanelLayout
            scope="delivery"
            Layout={DeliveryLayout}
            fallback={<PublicPanelPolicyPage panel="delivery" />}
          />
        }
      >
        <Route
          index
          element={
            <div className="px-3.5 sm:px-4 py-4 sm:py-6 max-w-4xl mx-auto">
              <PoliciesView subtitle="Rules for delivery partners, sellers and customers" />
            </div>
          }
        />
      </Route>
      <Route
        path="/delivery"
        element={
          <DeliveryProtectedRoute>
            <DeliveryLayout />
          </DeliveryProtectedRoute>
        }>
        <Route index element={<Navigate to="/delivery/dashboard" replace />} />
        <Route path="dashboard" element={<DeliveryDashboard />} />
        <Route path="orders" element={<DeliveryOrders />} />
        <Route path="orders/:id" element={<DeliveryOrderDetail />} />
        <Route path="notifications" element={<DeliveryNotifications />} />
        <Route path="profile" element={<DeliveryProfile />} />
        <Route path="earnings" element={<DeliveryEarnings />} />
      </Route>
      {/* Vendor Routes */}
      <Route path="/vendor/login" element={<VendorLogin />} />
      <Route path="/vendor/register" element={<VendorRegister />} />
      <Route path="/vendor/verification" element={<VendorVerification />} />
      <Route
        path="/vendor/forgot-password"
        element={<VendorForgotPassword />}
      />
      <Route path="/vendor/reset-password" element={<VendorResetPassword />} />
      {renderPublicPanelPolicyRoutes('vendor', { includePoliciesRoot: true })}
      <Route
        path="/vendor/policies"
        element={
          <OptionalPanelLayout
            scope="vendor"
            Layout={VendorLayout}
            fallback={<PublicPanelPolicyPage panel="vendor" />}
          />
        }
      >
        <Route
          index
          element={<PoliciesView subtitle="Store rules for sellers, customers and delivery partners" />}
        />
      </Route>
      <Route
        path="/vendor"
        element={
          <VendorProtectedRoute>
            <VendorLayout />
          </VendorProtectedRoute>
        }>
        <Route index element={<Navigate to="/vendor/dashboard" replace />} />
        <Route path="dashboard" element={<VendorDashboard />} />
        <Route path="products" element={<VendorProducts />} />
        <Route
          path="products/manage-products"
          element={<VendorManageProducts />}
        />
        <Route path="products/add-product" element={<VendorProductForm key="vendor-add-product" />} />
        <Route path="products/:id" element={<VendorProductForm />} />
        <Route path="orders" element={<Navigate to="/vendor/orders/all-orders" replace />} />
        <Route path="orders/all-orders" element={<VendorAllOrders />} />
        <Route path="orders/order-tracking" element={<VendorOrderTracking />} />
        <Route path="orders/:id" element={<VendorOrderDetail />} />
        <Route path="analytics" element={<Navigate to="/vendor/performance-metrics" replace />} />
        <Route path="reports" element={<VendorReports />} />
        <Route path="earnings" element={<VendorEarnings />} />
        <Route path="earnings/overview" element={<VendorEarnings />} />
        <Route
          path="earnings/commission-history"
          element={<VendorEarnings />}
        />
        <Route
          path="earnings/settlement-history"
          element={<VendorEarnings />}
        />
        <Route path="stock-management" element={<Navigate to="/vendor/products/manage-products" replace />} />
        <Route path="wallet-history" element={<Navigate to="/vendor/earnings/overview" replace />} />
        <Route path="chat" element={<VendorChat />} />
        <Route path="notifications" element={<VendorNotifications />} />
        <Route path="return-requests" element={<VendorReturnRequests />} />
        <Route
          path="return-requests/:id"
          element={<VendorReturnRequestDetail />}
        />
        <Route path="product-reviews" element={<VendorProductReviews />} />
        <Route path="shipping-management" element={<VendorShippingManagement />} />
        <Route path="delivery-boys" element={<VendorDeliveryBoys />} />
        <Route path="campaigns" element={<VendorCampaigns />} />
        <Route path="promotions" element={<VendorCampaigns />} />
        <Route path="pickup-locations" element={<VendorPickupLocations />} />
        <Route path="customers/:id" element={<VendorCustomerDetail />} />
        <Route path="customers" element={<VendorCustomers />} />
        <Route path="support-tickets" element={<VendorSupportTickets />} />
        <Route path="support-tickets/:id" element={<VendorSupportTickets />} />
        <Route path="inventory-reports" element={<VendorInventoryReports />} />
        <Route
          path="performance-metrics"
          element={<VendorPerformanceMetrics />}
        />
        <Route path="documents" element={<Navigate to="/vendor/dashboard" replace />} />
        <Route path="settings" element={<VendorSettings />} />
        <Route path="settings/store" element={<VendorSettings />} />
        <Route path="settings/payment" element={<VendorSettings />} />
        <Route path="settings/payment-settings" element={<Navigate to="/vendor/settings/payment" replace />} />
        <Route path="settings/shipping" element={<Navigate to="/vendor/shipping-management" replace />} />
        <Route path="settings/shipping-settings" element={<Navigate to="/vendor/shipping-management" replace />} />
        <Route path="profile" element={<VendorProfile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <Router
          future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}>
          <AppBootstrap />
          <FcmManager />
          <ScrollToTop />
          <AppRoutes />
          <Toaster
            position="top-center"
            gutter={8}
            containerStyle={{ top: 16 }}
            toastOptions={{
              duration: 3000,
              style: {
                background: "#FFFFFF",
                color: "#111827",
                border: "1px solid #E5E7EB",
                boxShadow: "0 10px 25px -5px rgba(17, 24, 39, 0.08), 0 4px 10px -4px rgba(17, 24, 39, 0.04)",
                borderRadius: "14px",
                fontSize: "13.5px",
                fontWeight: "500",
                padding: "10px 14px",
                maxWidth: "420px",
              },
              success: { iconTheme: { primary: "#10B981", secondary: "#FFFFFF" } },
              error: { duration: 4000, iconTheme: { primary: "#EF4444", secondary: "#FFFFFF" } },
            }}
          />
        </Router>
      </ErrorBoundary>
    </QueryClientProvider>
  );
}


export default App;
