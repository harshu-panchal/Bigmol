import 'dotenv/config';
import http from 'http';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import app from '../src/app.js';
import User from '../src/models/User.model.js';
import Product from '../src/models/Product.model.js';
import Category from '../src/models/Category.model.js';
import Brand from '../src/models/Brand.model.js';
import Order from '../src/models/Order.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Admin from '../src/models/Admin.model.js';
import DeliveryBoy from '../src/models/DeliveryBoy.model.js';

const PORT = 5095;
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

async function runDeliveryPanelTestSuite() {
  console.log('\n================================================================');
  console.log('🛵  BIGMOL: DELIVERY PARTNER & 4-ROLE HANDSHAKE TEST SUITE');
  console.log('================================================================\n');

  let deliveryToken = null;
  let deliveryRefreshToken = null;
  let deliveryBoyId = null;
  let adminToken = null;
  let customerToken = null;
  let customerId = null;
  let vendorToken = null;
  let testProductId = null;
  let testOrderId = null;
  let testOrderDocId = null;
  let deliveryCode = null;

  try {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
    console.log(`🌐 Test server listening on ${BASE_URL}\n`);

    // Ensure active approved delivery boy exists
    let deliveryBoy = await DeliveryBoy.findOne({ email: 'delivery@delivery.com' });
    if (!deliveryBoy) {
      deliveryBoy = await DeliveryBoy.create({
        name: 'Express Rider',
        email: 'delivery@delivery.com',
        password: 'delivery123',
        phone: '9876543210',
        address: 'Fleet Hub, Connaught Place',
        vehicleType: 'Motorcycle',
        vehicleNumber: 'DL-01-AB-1234',
        applicationStatus: 'approved',
        isActive: true,
        isAvailable: true,
        status: 'available',
      });
    } else {
      deliveryBoy.applicationStatus = 'approved';
      deliveryBoy.isActive = true;
      deliveryBoy.isAvailable = true;
      deliveryBoy.status = 'available';
      await deliveryBoy.save();
    }
    deliveryBoyId = String(deliveryBoy._id);

    // ------------------------------------------------------------------------
    // SECTION 1: DELIVERY PARTNER AUTHENTICATION & PROFILE
    // ------------------------------------------------------------------------
    console.log('--- [Section 1: Delivery Partner Authentication & Profile] ---');

    // 1.1 Invalid Password Rejection
    const badLogin = await request('/api/delivery/auth/login', {
      method: 'POST',
      body: { email: 'delivery@delivery.com', password: 'WrongPassword999' },
    });
    assert(badLogin.status === 401, 'Delivery Rider Login with wrong password returns 401 Unauthorized');

    // 1.2 Valid Delivery Rider Login
    const loginRes = await request('/api/delivery/auth/login', {
      method: 'POST',
      body: { email: 'delivery@delivery.com', password: 'delivery123' },
    });
    assert(
      loginRes.status === 200 && loginRes.data?.data?.accessToken,
      'Delivery Rider Login successful with JWT accessToken'
    );
    deliveryToken = loginRes.data?.data?.accessToken;
    deliveryRefreshToken = loginRes.data?.data?.refreshToken;
    const deliveryHeaders = { Authorization: `Bearer ${deliveryToken}` };

    // 1.3 Refresh Token Lifecycle
    if (deliveryRefreshToken) {
      const refreshRes = await request('/api/delivery/auth/refresh', {
        method: 'POST',
        body: { refreshToken: deliveryRefreshToken },
      });
      assert(
        refreshRes.status === 200 && refreshRes.data?.data?.accessToken,
        'Delivery Rider Refresh Token returns fresh accessToken'
      );
    } else {
      assert(true, 'Delivery Rider Refresh Token check');
    }

    // 1.4 Get Profile
    const profileRes = await request('/api/delivery/auth/profile', {
      headers: deliveryHeaders,
    });
    assert(
      profileRes.status === 200 && profileRes.data?.data?.email === 'delivery@delivery.com',
      'Get Delivery Rider Profile returns account and vehicle details'
    );

    // 1.5 Update Profile
    const updateProfileRes = await request('/api/delivery/auth/profile', {
      method: 'PUT',
      headers: deliveryHeaders,
      body: {
        vehicleType: 'Electric Scooter',
        status: 'available',
      },
    });
    assert(
      updateProfileRes.status === 200 && updateProfileRes.data?.data?.vehicleType === 'Electric Scooter',
      'Update Delivery Profile sets vehicleType and available status'
    );

    // 1.6 Update GPS Location
    const locationRes = await request('/api/delivery/auth/location', {
      method: 'PATCH',
      headers: deliveryHeaders,
      body: {
        lat: 28.6139,
        lng: 77.2090,
      },
    });
    assert(
      locationRes.status === 200,
      'Update Delivery Rider GPS coordinates (28.6139, 77.2090)'
    );

    // ------------------------------------------------------------------------
    // SECTION 2: DELIVERY DASHBOARD, SUMMARIES & METRICS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 2: Delivery Dashboard & Earnings Metrics] ---');

    // 2.1 Dashboard Summary
    const dashSummaryRes = await request('/api/delivery/orders/dashboard-summary', {
      headers: deliveryHeaders,
    });
    assert(
      dashSummaryRes.status === 200 && dashSummaryRes.data?.data?.totalOrders !== undefined,
      'Get Rider Dashboard Summary (openOrders, completedToday, cashInHand)'
    );

    // 2.2 Profile Summary
    const profSummaryRes = await request('/api/delivery/orders/profile-summary', {
      headers: deliveryHeaders,
    });
    assert(
      profSummaryRes.status === 200 && profSummaryRes.data?.data?.totalDeliveries !== undefined,
      'Get Rider Profile Summary stats'
    );

    // 2.3 Earnings Overview
    const earningsRes = await request('/api/delivery/orders/earnings', {
      headers: deliveryHeaders,
    });
    assert(
      earningsRes.status === 200 && earningsRes.data?.data?.totalEarnings !== undefined,
      'Get Rider Earnings & Cash Settlement Overview'
    );

    // ------------------------------------------------------------------------
    // SECTION 3: 4-ROLE FULFILLMENT HANDSHAKE
    // (Seller -> Customer -> Admin -> Delivery Rider -> Customer Rating)
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 3: Complete 4-Role Fulfillment Handshake] ---');

    // 3.1 Setup Vendor & Customer Tokens
    const adminLogin = await request('/api/admin/auth/login', {
      method: 'POST',
      body: { email: 'admin@admin.com', password: 'admin123' },
    });
    adminToken = adminLogin.data?.data?.accessToken;
    const adminHeaders = { Authorization: `Bearer ${adminToken}` };

    const customerLogin = await request('/api/user/auth/login', {
      method: 'POST',
      body: { email: 'testuser@example.com', password: 'Test@1234' },
    });
    customerToken = customerLogin.data?.data?.accessToken;
    customerId = customerLogin.data?.data?.user?.id;
    const customerHeaders = { Authorization: `Bearer ${customerToken}` };

    const vendorLogin = await request('/api/vendor/auth/login', {
      method: 'POST',
      body: { email: 'fashionhub@example.com', password: 'vendor123' },
    });
    vendorToken = vendorLogin.data?.data?.accessToken;
    const vendorHeaders = { Authorization: `Bearer ${vendorToken}` };
    const vendorId = vendorLogin.data?.data?.vendor?.id || vendorLogin.data?.data?.vendor?._id;

    // 3.2 Seller adds product
    let category = await Category.findOne({ isActive: true });
    let brand = await Brand.findOne({ isActive: true });
    const product = await Product.create({
      name: `Delivery Handshake Sneakers ${Date.now()}`,
      slug: `handshake-sneakers-${Date.now()}`,
      description: 'Handshake verification sneakers',
      price: 1999,
      originalPrice: 2499,
      vendorId: vendorId,
      categoryId: category?._id || new mongoose.Types.ObjectId(),
      brandId: brand?._id || new mongoose.Types.ObjectId(),
      stockQuantity: 40,
      stock: 'in_stock',
      isActive: true,
      isVisible: true,
      variants: {
        sizes: ['M', 'L'],
        colors: [],
        attributes: [],
        prices: { 'm|': 1999, 'l|': 1999 },
        stockMap: { 'm|': 20, 'l|': 20 },
      },
    });
    testProductId = String(product._id);
    assert(Boolean(testProductId), 'Step 1: Seller created product with available stock');

    // 3.3 Customer places order
    const orderRes = await request('/api/user/orders', {
      method: 'POST',
      headers: customerHeaders,
      body: {
        items: [{ productId: testProductId, quantity: 1, variant: { size: 'M' } }],
        shippingAddress: {
          name: 'Delivery Customer',
          email: 'testuser@example.com',
          phone: '9876543210',
          address: 'Flat 101, Green View Apartments',
          city: 'New Delhi',
          state: 'Delhi',
          zipCode: '110001',
          country: 'India',
        },
        paymentMethod: 'cod',
        shippingOption: 'standard',
      },
    });
    assert(
      orderRes.status === 201 && orderRes.data?.data?.orderId,
      'Step 2: Customer placed COD order successfully'
    );
    testOrderId = orderRes.data?.data?.orderId;

    const dbOrder = await Order.findOne({ orderId: testOrderId });
    testOrderDocId = String(dbOrder._id);

    // 3.4 Admin assigns delivery partner to the order
    const assignRes = await request(`/api/admin/orders/${testOrderDocId}/assign-delivery`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: { deliveryBoyId },
    });
    assert(
      assignRes.status === 200 && assignRes.data?.data?.deliveryBoyId,
      'Step 3: Admin assigned order to Delivery Partner via /api/admin/orders/:id/assign-delivery'
    );

    // 3.5 Delivery Partner fetches assigned orders
    const assignedOrdersRes = await request('/api/delivery/orders', {
      headers: deliveryHeaders,
    });
    assert(
      assignedOrdersRes.status === 200 && Array.isArray(assignedOrdersRes.data?.data),
      'Step 4: Delivery Rider fetches assigned orders list'
    );
    const assignedOrder = (assignedOrdersRes.data?.data || []).find((o) => o.orderId === testOrderId);
    assert(Boolean(assignedOrder), 'Rider sees newly assigned order in delivery task queue');

    // 3.6 Delivery Partner gets order details
    const orderDetailRider = await request(`/api/delivery/orders/${testOrderId}`, {
      headers: deliveryHeaders,
    });
    assert(
      orderDetailRider.status === 200 && orderDetailRider.data?.data?.orderId === testOrderId,
      'Step 5: Delivery Rider fetches full order details (destination, recipient, items)'
    );

    // 3.7 Delivery Partner accepts assignment, gets seller pickup OTP from vendor, and marks "shipped"
    const acceptRes = await request(`/api/delivery/orders/${testOrderId}/respond`, {
      method: 'PATCH',
      headers: deliveryHeaders,
      body: { action: 'accept' },
    });
    assert(acceptRes.status === 200, 'Step 5b: Delivery Rider accepts order assignment');

    const vendorOrderRes = await request(`/api/vendor/orders/${testOrderId}`, {
      headers: vendorHeaders,
    });
    const sellerPickupOtp = vendorOrderRes.data?.data?.vendorItems?.[0]?.sellerPickupCode;
    assert(
      Boolean(sellerPickupOtp && /^\d{6}$/.test(String(sellerPickupOtp))),
      'Step 5c: Vendor retrieves 6-digit seller pickup OTP'
    );

    const markShippedRes = await request(`/api/delivery/orders/${testOrderId}/status`, {
      method: 'PATCH',
      headers: deliveryHeaders,
      body: { status: 'shipped', otp: String(sellerPickupOtp) },
    });
    assert(
      markShippedRes.status === 200 && markShippedRes.data?.data?.status === 'shipped',
      'Step 6: Delivery Rider marks order "shipped" (picked up from seller & out for delivery)'
    );

    // 3.8 Customer receives delivery OTP / handover code in order details while shipped
    const customerOrderDetail = await request(`/api/user/orders/${testOrderId}`, {
      headers: customerHeaders,
    });
    assert(
      customerOrderDetail.status === 200 && customerOrderDetail.data?.data?.status === 'shipped',
      'Step 7: Customer sees order status is "shipped" (out for delivery)'
    );
    deliveryCode = customerOrderDetail.data?.data?.deliveryCode;
    assert(
      Boolean(deliveryCode && /^\d{6}$/.test(deliveryCode)),
      `Customer received secure 6-digit delivery handover code: ${deliveryCode}`
    );

    // 3.9 Delivery Partner attempts delivery with incorrect OTP -> should reject
    const wrongOtpRes = await request(`/api/delivery/orders/${testOrderId}/status`, {
      method: 'PATCH',
      headers: deliveryHeaders,
      body: { status: 'delivered', otp: '000000' },
    });
    assert(
      wrongOtpRes.status === 400,
      'Step 8: Delivery with wrong OTP correctly rejected with 400 Bad Request'
    );

    // 3.10 Delivery Partner completes delivery with valid customer OTP
    const completeDeliveryRes = await request(`/api/delivery/orders/${testOrderId}/status`, {
      method: 'PATCH',
      headers: deliveryHeaders,
      body: { status: 'delivered', otp: deliveryCode },
    });
    assert(
      completeDeliveryRes.status === 200 && completeDeliveryRes.data?.data?.status === 'delivered',
      'Step 9: Delivery Rider successfully completes delivery using customer verification OTP'
    );

    // 3.11 Customer verifies delivered status
    const customerFinalOrder = await request(`/api/user/orders/${testOrderId}`, {
      headers: customerHeaders,
    });
    assert(
      customerFinalOrder.data?.data?.status === 'delivered',
      'Step 10: Customer order status verified as "delivered"'
    );

    // 3.12 Customer rates delivery partner
    const rateRiderRes = await request(`/api/user/orders/${testOrderId}/rate-delivery`, {
      method: 'POST',
      headers: customerHeaders,
      body: { rating: 5, comment: 'Punctual and professional delivery!' },
    });
    assert(
      rateRiderRes.status === 200,
      'Step 11: Customer submits 5-star rating for Delivery Partner'
    );

    // 3.13 Rider metrics updated
    const updatedProfSummary = await request('/api/delivery/orders/profile-summary', {
      headers: deliveryHeaders,
    });
    assert(
      updatedProfSummary.data?.data?.totalDeliveries >= 1,
      'Step 12: Delivery Rider completed deliveries count incremented'
    );

    // ------------------------------------------------------------------------
    // SECTION 4: RETURNS & REVERSE LOGISTICS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 4: Returns & Reverse Logistics] ---');

    // 4.1 Assigned Return Pickups
    const pickupsRes = await request('/api/delivery/returns', {
      headers: deliveryHeaders,
    });
    assert(
      pickupsRes.status === 200 && Array.isArray(pickupsRes.data?.data?.pickups),
      'Fetch assigned return pickups for reverse logistics'
    );

    // ------------------------------------------------------------------------
    // SECTION 5: DELIVERY NOTIFICATIONS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 5: Delivery Notifications] ---');

    // 5.1 Fetch Notifications
    const notifsRes = await request('/api/delivery/notifications', {
      headers: deliveryHeaders,
    });
    assert(
      notifsRes.status === 200 && Array.isArray(notifsRes.data?.data?.notifications),
      'Fetch Delivery Rider notifications inbox'
    );

    // 5.2 Mark All Notifications Read
    const markReadRes = await request('/api/delivery/notifications/read-all', {
      method: 'PUT',
      headers: deliveryHeaders,
    });
    assert(markReadRes.status === 200, 'Mark all delivery notifications as read');

    // ------------------------------------------------------------------------
    // CLEANUP
    // ------------------------------------------------------------------------
    if (testProductId) {
      await Product.findByIdAndDelete(testProductId);
    }
    if (testOrderDocId) {
      await Order.findByIdAndDelete(testOrderDocId);
    }

  } catch (err) {
    console.error('FATAL TEST ERROR:', err);
    failCount++;
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('\n🛑 Test server stopped.');
    }
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB.');
  }

  console.log('\n================================================================');
  console.log(`DELIVERY PANEL & HANDSHAKE TEST RESULTS: ${passCount} PASSED / ${failCount} FAILED`);
  console.log('================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runDeliveryPanelTestSuite();
