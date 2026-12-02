import 'dotenv/config';
import http from 'http';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import app from '../src/app.js';
import Admin from '../src/models/Admin.model.js';
import Product from '../src/models/Product.model.js';
import Category from '../src/models/Category.model.js';
import Brand from '../src/models/Brand.model.js';
import Order from '../src/models/Order.model.js';
import Vendor from '../src/models/Vendor.model.js';
import User from '../src/models/User.model.js';
import DeliveryBoy from '../src/models/DeliveryBoy.model.js';
import Coupon from '../src/models/Coupon.model.js';
import Banner from '../src/models/Banner.model.js';
import Campaign from '../src/models/Campaign.model.js';

const PORT = 5097;
const BASE_URL = `http://127.0.0.1:${PORT}`;

let server;
let passCount = 0;
let failCount = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passCount++;
  } else {
    console.error(`  ❌ FAIL: ${testName} ${details ? `(${details})` : ''}`);
    failCount++;
  }
}

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  const config = {
    ...options,
    headers,
  };
  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }

  const res = await fetch(url, config);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {
    // text only
  }
  return { status: res.status, headers: res.headers, data: json, text };
}

async function runAdminPanelTestSuite() {
  console.log('\n================================================================');
  console.log('🛡️  BIGMOL: COMPREHENSIVE ADMIN PANEL END-TO-END TEST SUITE');
  console.log('================================================================\n');

  let adminToken = null;
  let testCategoryId = null;
  let testBrandId = null;
  let testProductId = null;
  let testDeliveryBoyId = null;
  let testCouponId = null;
  let testBannerId = null;
  let testCampaignId = null;

  try {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
    console.log(`🌐 Test server listening on ${BASE_URL}\n`);

    // ------------------------------------------------------------------------
    // SECTION 1: ADMIN AUTHENTICATION & PROFILE
    // ------------------------------------------------------------------------
    console.log('--- [Section 1: Admin Authentication & Profile] ---');
    const loginRes = await request('/api/admin/auth/login', {
      method: 'POST',
      body: { email: 'admin@admin.com', password: 'admin123' },
    });
    assert(loginRes.status === 200 && loginRes.data?.data?.accessToken, 'Admin Login successful');
    adminToken = loginRes.data?.data?.accessToken;

    const profileRes = await request('/api/admin/auth/profile', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(profileRes.status === 200 && profileRes.data?.data?.email === 'admin@admin.com', 'Admin profile verified');

    // ------------------------------------------------------------------------
    // SECTION 2: ANALYTICS & DASHBOARD METRICS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 2: Analytics & Dashboard Metrics] ---');
    const dashboardRes = await request('/api/admin/analytics/dashboard', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(dashboardRes.status === 200 && dashboardRes.data?.data !== undefined, 'GET /api/admin/analytics/dashboard');

    const revenueRes = await request('/api/admin/analytics/revenue', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(revenueRes.status === 200, 'GET /api/admin/analytics/revenue');

    const orderStatusRes = await request('/api/admin/analytics/order-status', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(orderStatusRes.status === 200, 'GET /api/admin/analytics/order-status');

    const topProductsRes = await request('/api/admin/analytics/top-products', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(topProductsRes.status === 200, 'GET /api/admin/analytics/top-products');

    const customerGrowthRes = await request('/api/admin/analytics/customer-growth', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(customerGrowthRes.status === 200, 'GET /api/admin/analytics/customer-growth');

    const recentOrdersRes = await request('/api/admin/analytics/recent-orders', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(recentOrdersRes.status === 200, 'GET /api/admin/analytics/recent-orders');

    const financeSummaryRes = await request('/api/admin/analytics/finance-summary', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(financeSummaryRes.status === 200, 'GET /api/admin/analytics/finance-summary');

    const profitLossRes = await request('/api/admin/analytics/profit-loss', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(profitLossRes.status === 200, 'GET /api/admin/analytics/profit-loss');

    const orderTrendsRes = await request('/api/admin/analytics/order-trends', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(orderTrendsRes.status === 200, 'GET /api/admin/analytics/order-trends');

    const paymentBreakdownRes = await request('/api/admin/analytics/payment-breakdown', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(paymentBreakdownRes.status === 200, 'GET /api/admin/analytics/payment-breakdown');

    // ------------------------------------------------------------------------
    // SECTION 3: CATEGORIES MANAGEMENT (CRUD)
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 3: Categories Management] ---');
    const catListRes = await request('/api/admin/categories', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(catListRes.status === 200 && Array.isArray(catListRes.data?.data), 'GET /api/admin/categories');

    // Create Category
    const createCatRes = await request('/api/admin/categories', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: `Admin Test Category ${Date.now()}`,
        description: 'Category created by Admin panel test',
        isActive: true,
      },
    });
    assert(createCatRes.status === 201 && createCatRes.data?.data?._id, 'POST /api/admin/categories (Create)');
    testCategoryId = createCatRes.data?.data?._id;

    // Update Category
    const updateCatRes = await request(`/api/admin/categories/${testCategoryId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { description: 'Updated category description by Admin' },
    });
    assert(updateCatRes.status === 200, 'PUT /api/admin/categories/:id (Update)');

    // ------------------------------------------------------------------------
    // SECTION 4: BRANDS MANAGEMENT (CRUD)
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 4: Brands Management] ---');
    const brandListRes = await request('/api/admin/brands', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(brandListRes.status === 200 && Array.isArray(brandListRes.data?.data), 'GET /api/admin/brands');

    // Create Brand
    const createBrandRes = await request('/api/admin/brands', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: `Admin Test Brand ${Date.now()}`,
        description: 'Brand created by Admin panel test',
        isActive: true,
      },
    });
    assert(createBrandRes.status === 201 && createBrandRes.data?.data?._id, 'POST /api/admin/brands (Create)');
    testBrandId = createBrandRes.data?.data?._id;

    // Update Brand
    const updateBrandRes = await request(`/api/admin/brands/${testBrandId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { description: 'Updated brand description by Admin' },
    });
    assert(updateBrandRes.status === 200, 'PUT /api/admin/brands/:id (Update)');

    // ------------------------------------------------------------------------
    // SECTION 5: PRODUCTS MANAGEMENT (CRUD & Tax Pricing)
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 5: Products Management] ---');
    const prodListRes = await request('/api/admin/products?limit=5', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(prodListRes.status === 200 && prodListRes.data?.data?.products !== undefined, 'GET /api/admin/products');

    const vendorDoc = await Vendor.findOne({ status: 'approved' });
    const vendorId = vendorDoc?._id;

    // Create Product by Admin
    const createProdRes = await request('/api/admin/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: `Admin Created Product ${Date.now()}`,
        description: 'Admin panel test product',
        price: 2499,
        originalPrice: 3499,
        stockQuantity: 40,
        lowStockThreshold: 8,
        categoryId: String(testCategoryId),
        brandId: String(testBrandId),
        vendorId: String(vendorId),
        image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff',
        images: ['https://images.unsplash.com/photo-1542291026-7eec264c27ff'],
      },
    });
    assert(createProdRes.status === 201 && createProdRes.data?.data?._id, 'POST /api/admin/products (Create)');
    testProductId = createProdRes.data?.data?._id;

    // Get Single Product
    const getProdRes = await request(`/api/admin/products/${testProductId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(getProdRes.status === 200 && getProdRes.data?.data?.price === 2499, 'GET /api/admin/products/:id');

    // Update Product
    const updateProdRes = await request(`/api/admin/products/${testProductId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { price: 2199, stockQuantity: 35 },
    });
    assert(updateProdRes.status === 200 && updateProdRes.data?.data?.price === 2199, 'PUT /api/admin/products/:id (Update)');

    // Tax & Pricing Rules
    const getTaxRulesRes = await request('/api/admin/products/tax-summary', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(getTaxRulesRes.status === 200, 'GET /api/admin/products/tax-summary');

    // ------------------------------------------------------------------------
    // SECTION 6: VENDORS MANAGEMENT
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 6: Vendors Management] ---');
    const vendorsListRes = await request('/api/admin/vendors?limit=10', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(vendorsListRes.status === 200 && Array.isArray(vendorsListRes.data?.data?.vendors), 'GET /api/admin/vendors');

    const pendingVendorsRes = await request('/api/admin/vendors/pending', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(pendingVendorsRes.status === 200, 'GET /api/admin/vendors/pending');

    if (vendorId) {
      const vendorDetailRes = await request(`/api/admin/vendors/${vendorId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert(vendorDetailRes.status === 200, 'GET /api/admin/vendors/:id (Detail)');

      const vendorCommissionsRes = await request(`/api/admin/vendors/${vendorId}/commissions`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert(vendorCommissionsRes.status === 200, 'GET /api/admin/vendors/:id/commissions');

      // Update Commission
      const updateCommRes = await request(`/api/admin/vendors/${vendorId}/commission`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { commissionPercent: 12 },
      });
      assert(updateCommRes.status === 200, 'PATCH /api/admin/vendors/:id/commission');
    }

    // ------------------------------------------------------------------------
    // SECTION 7: CUSTOMERS MANAGEMENT
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 7: Customers Management] ---');
    const customersListRes = await request('/api/admin/customers?limit=10', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(customersListRes.status === 200 && Array.isArray(customersListRes.data?.data?.customers), 'GET /api/admin/customers');

    const customerAddressesRes = await request('/api/admin/customers/addresses', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(customerAddressesRes.status === 200, 'GET /api/admin/customers/addresses');

    const customerTxRes = await request('/api/admin/customers/transactions', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(customerTxRes.status === 200, 'GET /api/admin/customers/transactions');

    const testUser = await User.findOne({ role: 'customer' });
    if (testUser) {
      const custDetailRes = await request(`/api/admin/customers/${testUser._id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert(custDetailRes.status === 200 && custDetailRes.data?.data?._id, 'GET /api/admin/customers/:id');

      const custOrdersRes = await request(`/api/admin/customers/${testUser._id}/orders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert(custOrdersRes.status === 200, 'GET /api/admin/customers/:id/orders');
    }

    // ------------------------------------------------------------------------
    // SECTION 8: DELIVERY FLEET MANAGEMENT
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 8: Delivery Fleet Management] ---');
    const deliveryBoysRes = await request('/api/admin/delivery-boys', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(deliveryBoysRes.status === 200, 'GET /api/admin/delivery-boys');

    // Create delivery agent
    const newDeliveryRes = await request('/api/admin/delivery-boys', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: `Admin Test Rider ${Date.now()}`,
        email: `rider-${Date.now()}@test.com`,
        phone: `98${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: 'password123',
        vehicleType: 'bike',
        vehicleNumber: 'DL01AB1234',
      },
    });
    assert(newDeliveryRes.status === 201 && newDeliveryRes.data?.data?._id, 'POST /api/admin/delivery-boys (Create)');
    testDeliveryBoyId = newDeliveryRes.data?.data?._id;

    if (testDeliveryBoyId) {
      // Update status
      const updateRiderStatusRes = await request(`/api/admin/delivery-boys/${testDeliveryBoyId}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { isActive: true },
      });
      assert(updateRiderStatusRes.status === 200, 'PATCH /api/admin/delivery-boys/:id/status');

      // Update application status
      const updateAppStatusRes = await request(`/api/admin/delivery-boys/${testDeliveryBoyId}/application-status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { applicationStatus: 'approved' },
      });
      assert(updateAppStatusRes.status === 200, 'PATCH /api/admin/delivery-boys/:id/application-status');
    }

    // ------------------------------------------------------------------------
    // SECTION 9: ORDERS MANAGEMENT
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 9: Orders Management] ---');
    const ordersListRes = await request('/api/admin/orders?limit=5', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(ordersListRes.status === 200 && Array.isArray(ordersListRes.data?.data?.orders), 'GET /api/admin/orders');

    const attentionOrdersRes = await request('/api/admin/orders/attention', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(attentionOrdersRes.status === 200, 'GET /api/admin/orders/attention');

    const sampleOrder = await Order.findOne();
    if (sampleOrder) {
      const orderDetailRes = await request(`/api/admin/orders/${sampleOrder.orderId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert(orderDetailRes.status === 200, 'GET /api/admin/orders/:id');
    }

    // ------------------------------------------------------------------------
    // SECTION 10: MARKETING (Coupons, Banners, Campaigns)
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 10: Marketing & Promotions] ---');
    
    // Coupons
    const couponCode = `TEST${Date.now().toString().slice(-4)}`;
    const createCouponRes = await request('/api/admin/marketing/coupons', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        code: couponCode,
        type: 'percentage',
        value: 15,
        minOrderAmount: 500,
        maxDiscount: 200,
        usageLimit: 100,
        startsAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        isActive: true,
      },
    });
    assert(createCouponRes.status === 201 && (createCouponRes.data?.data?._id || createCouponRes.data?.data?.id), 'POST /api/admin/marketing/coupons (Create)');
    testCouponId = createCouponRes.data?.data?._id || createCouponRes.data?.data?.id;

    const listCouponsRes = await request('/api/admin/marketing/coupons', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(listCouponsRes.status === 200 && Array.isArray(listCouponsRes.data?.data?.coupons), 'GET /api/admin/marketing/coupons');

    if (testCouponId) {
      const updateCouponRes = await request(`/api/admin/marketing/coupons/${testCouponId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { value: 20 },
      });
      assert(updateCouponRes.status === 200, 'PUT /api/admin/marketing/coupons/:id (Update)');
    }

    // Banners
    const createBannerRes = await request('/api/admin/marketing/banners', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        title: `Test Banner ${Date.now()}`,
        image: 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da',
        target: '/home',
        order: 1,
        isActive: true,
      },
    });
    assert(createBannerRes.status === 201 && createBannerRes.data?.data?._id, 'POST /api/admin/marketing/banners (Create)');
    testBannerId = createBannerRes.data?.data?._id;

    const listBannersRes = await request('/api/admin/marketing/banners', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(listBannersRes.status === 200, 'GET /api/admin/marketing/banners');

    // Campaigns
    const createCampaignRes = await request('/api/admin/marketing/campaigns', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: `Mega Diwali Fest ${Date.now()}`,
        type: 'festival',
        discountType: 'percentage',
        discountValue: 25,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
        status: 'active',
      },
    });
    assert(createCampaignRes.status === 201 && createCampaignRes.data?.data?._id, 'POST /api/admin/marketing/campaigns (Create)');
    testCampaignId = createCampaignRes.data?.data?._id;

    const listCampaignsRes = await request('/api/admin/marketing/campaigns', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(listCampaignsRes.status === 200, 'GET /api/admin/marketing/campaigns');

    // ------------------------------------------------------------------------
    // SECTION 11: REPORTS & FINANCE
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 11: Reports & Finance] ---');
    const salesReportRes = await request('/api/admin/reports/sales', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(salesReportRes.status === 200, 'GET /api/admin/reports/sales');

    const invReportRes = await request('/api/admin/reports/inventory', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(invReportRes.status === 200, 'GET /api/admin/reports/inventory');

    const shipReportRes = await request('/api/admin/reports/shipping', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(shipReportRes.status === 200, 'GET /api/admin/reports/shipping');

    const payoutsRes = await request('/api/admin/payouts', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(payoutsRes.status === 200, 'GET /api/admin/payouts');

    const settlementsRes = await request('/api/admin/payouts-history', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(settlementsRes.status === 200, 'GET /api/admin/payouts-history');

    // ------------------------------------------------------------------------
    // SECTION 12: SETTINGS & POLICIES
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 12: Settings & Policies] ---');
    const settingsRes = await request('/api/admin/settings', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(settingsRes.status === 200 && settingsRes.data?.data !== undefined, 'GET /api/admin/settings');

    const updateSettingsRes = await request('/api/admin/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        products: {
          lowStockThreshold: 10,
        },
      },
    });
    assert(updateSettingsRes.status === 200, 'PUT /api/admin/settings (Update)');

    const getPolicyRes = await request('/api/admin/policies/privacy-policy', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(getPolicyRes.status === 200, 'GET /api/admin/policies/privacy-policy');

    // ------------------------------------------------------------------------
    // SECTION 13: SUPPORT & REVIEWS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 13: Support & Reviews] ---');
    const ticketTypesRes = await request('/api/admin/support/ticket-types', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(ticketTypesRes.status === 200, 'GET /api/admin/support/ticket-types');

    const ticketsRes = await request('/api/admin/support/tickets', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(ticketsRes.status === 200, 'GET /api/admin/support/tickets');

    const reviewsRes = await request('/api/admin/reviews', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(reviewsRes.status === 200, 'GET /api/admin/reviews');

  } catch (err) {
    console.error('Fatal error during admin panel test run:', err);
    failCount++;
  } finally {
    // ------------------------------------------------------------------------
    // CLEANUP
    // ------------------------------------------------------------------------
    console.log('\n--- [Cleanup Admin Test Artifacts] ---');
    try {
      if (testProductId) {
        await Product.findByIdAndDelete(testProductId);
        console.log(`  🧹 Deleted test product ${testProductId}`);
      }
      if (testCategoryId) {
        await Category.findByIdAndDelete(testCategoryId);
        console.log(`  🧹 Deleted test category ${testCategoryId}`);
      }
      if (testBrandId) {
        await Brand.findByIdAndDelete(testBrandId);
        console.log(`  🧹 Deleted test brand ${testBrandId}`);
      }
      if (testDeliveryBoyId) {
        await DeliveryBoy.findByIdAndDelete(testDeliveryBoyId);
        console.log(`  🧹 Deleted test delivery agent ${testDeliveryBoyId}`);
      }
      if (testCouponId) {
        await Coupon.findByIdAndDelete(testCouponId);
        console.log(`  🧹 Deleted test coupon ${testCouponId}`);
      }
      if (testBannerId) {
        await Banner.findByIdAndDelete(testBannerId);
        console.log(`  🧹 Deleted test banner ${testBannerId}`);
      }
      if (testCampaignId) {
        await Campaign.findByIdAndDelete(testCampaignId);
        console.log(`  🧹 Deleted test campaign ${testCampaignId}`);
      }
    } catch (e) {
      console.warn('Cleanup warning:', e.message);
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('🔌 Test server closed.');
    }
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB.\n');

    console.log('================================================================');
    console.log(`📊 ADMIN PANEL TEST SUITE SUMMARY:`);
    console.log(`   Total Passed: ${passCount}`);
    console.log(`   Total Failed: ${failCount}`);
    console.log('================================================================\n');

    process.exit(failCount === 0 ? 0 : 1);
  }
}

runAdminPanelTestSuite();
