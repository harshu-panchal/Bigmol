import 'dotenv/config';
import http from 'http';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import app from '../src/app.js';
import Product from '../src/models/Product.model.js';
import Category from '../src/models/Category.model.js';
import Brand from '../src/models/Brand.model.js';
import Order from '../src/models/Order.model.js';
import ReturnRequest from '../src/models/ReturnRequest.model.js';
import DeliveryBoy from '../src/models/DeliveryBoy.model.js';
import Vendor from '../src/models/Vendor.model.js';
import User from '../src/models/User.model.js';

const PORT = 5099;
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

async function runEndToEndTests() {
  console.log('\n======================================================');
  console.log('🚀 BIGMOL END-TO-END MULTI-PANEL LIFECYCLE TEST SUITE');
  console.log('======================================================\n');

  try {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
    console.log(`🌐 Test server listening on ${BASE_URL}\n`);

    // ------------------------------------------------------------------------
    // PHASE 1: System Health & Public Catalog
    // ------------------------------------------------------------------------
    console.log('--- [Phase 1: Public Storefront & Health Check] ---');
    const health = await request('/health');
    assert(health.status === 200 && health.data?.success === true, 'GET /health returns 200 OK');

    const publicProducts = await request('/api/products?limit=5');
    assert(publicProducts.status === 200, 'GET /api/products returns catalog products');

    const publicCategories = await request('/api/categories/all');
    assert(publicCategories.status === 200, 'GET /api/categories/all returns categories list');

    const publicBrands = await request('/api/brands/all');
    assert(publicBrands.status === 200, 'GET /api/brands/all returns brands list');

    const publicVendors = await request('/api/vendors/all');
    assert(publicVendors.status === 200, 'GET /api/vendors/all returns active vendors');

    // ------------------------------------------------------------------------
    // PHASE 2: Multi-Role Authentication & Profile Verification
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 2: Authentication across all 4 Panels] ---');
    
    // 2.1 Admin Login
    const adminLogin = await request('/api/admin/auth/login', {
      method: 'POST',
      body: { email: 'admin@admin.com', password: 'admin123' },
    });
    assert(adminLogin.status === 200 && adminLogin.data?.data?.accessToken, 'Admin Login successful');
    const adminToken = adminLogin.data?.data?.accessToken;

    const adminProfile = await request('/api/admin/auth/profile', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(adminProfile.status === 200 && adminProfile.data?.data?.email === 'admin@admin.com', 'Admin profile verified');

    // 2.2 Vendor Login
    const vendorLogin = await request('/api/vendor/auth/login', {
      method: 'POST',
      body: { email: 'fashionhub@example.com', password: 'vendor123' },
    });
    assert(vendorLogin.status === 200 && vendorLogin.data?.data?.accessToken, 'Vendor Login successful');
    const vendorToken = vendorLogin.data?.data?.accessToken;
    const vendorId = vendorLogin.data?.data?.vendor?.id || vendorLogin.data?.data?.vendor?._id;

    const vendorProfile = await request('/api/vendor/auth/profile', {
      headers: { Authorization: `Bearer ${vendorToken}` },
    });
    assert(vendorProfile.status === 200 && vendorProfile.data?.data?.email === 'fashionhub@example.com', 'Vendor profile verified');

    // 2.3 Delivery Partner Login
    const deliveryLogin = await request('/api/delivery/auth/login', {
      method: 'POST',
      body: { email: 'delivery@delivery.com', password: 'delivery123' },
    });
    assert(deliveryLogin.status === 200 && deliveryLogin.data?.data?.accessToken, 'Delivery Partner Login successful');
    const deliveryToken = deliveryLogin.data?.data?.accessToken;
    const deliveryBoyId = deliveryLogin.data?.data?.deliveryBoy?.id || deliveryLogin.data?.data?.deliveryBoy?._id;

    const deliveryProfile = await request('/api/delivery/auth/profile', {
      headers: { Authorization: `Bearer ${deliveryToken}` },
    });
    assert(deliveryProfile.status === 200 && deliveryProfile.data?.data?.email === 'delivery@delivery.com', 'Delivery Partner profile verified');

    // 2.4 Customer / User Login
    const userLogin = await request('/api/user/auth/login', {
      method: 'POST',
      body: { email: 'testuser@example.com', password: 'Test@1234' },
    });
    assert(userLogin.status === 200 && userLogin.data?.data?.accessToken, 'Customer Login successful');
    const userToken = userLogin.data?.data?.accessToken;
    const userId = userLogin.data?.data?.user?.id || userLogin.data?.data?.user?._id;

    const userProfile = await request('/api/user/auth/profile', {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert(userProfile.status === 200 && userProfile.data?.data?.email === 'testuser@example.com', 'Customer profile verified');

    // ------------------------------------------------------------------------
    // PHASE 3: Admin & Vendor Catalog Setup
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 3: Catalog Setup & Product Creation] ---');
    
    // Find or create category
    let testCategory = await Category.findOne({ name: 'E2E Test Electronics' });
    if (!testCategory) {
      const catRes = await request('/api/admin/categories', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { name: 'E2E Test Electronics', description: 'Categories for automated test' },
      });
      testCategory = catRes.data?.data;
    }
    assert(Boolean(testCategory?._id), 'Admin verified/created category: E2E Test Electronics');

    // Find or create brand
    let testBrand = await Brand.findOne({ name: 'E2E Bigmol Brand' });
    if (!testBrand) {
      const brandRes = await request('/api/admin/brands', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { name: 'E2E Bigmol Brand', description: 'Brand for automated test' },
      });
      testBrand = brandRes.data?.data;
    }
    assert(Boolean(testBrand?._id), 'Admin verified/created brand: E2E Bigmol Brand');

    // Vendor creates a product
    const testSkuProduct = {
      name: `E2E Smart Headset ${Date.now()}`,
      description: 'High fidelity wireless headphones for automated test',
      price: 1499,
      originalPrice: 1999,
      categoryId: String(testCategory._id),
      brandId: String(testBrand._id),
      stock: 'in_stock',
      stockQuantity: 50,
      image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e',
      images: ['https://images.unsplash.com/photo-1505740420928-5e560c06d30e'],
    };

    const createProductRes = await request('/api/vendor/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: testSkuProduct,
    });
    assert(createProductRes.status === 201 && createProductRes.data?.data?._id, 'Vendor successfully created product');
    const createdProduct = createProductRes.data?.data;

    // Vendor updates stock
    const updateStockRes = await request(`/api/vendor/products/${createdProduct._id}/stock`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: { stockQuantity: 45, stock: 'in_stock' },
    });
    assert(updateStockRes.status === 200, 'Vendor updated product inventory quantity');

    // ------------------------------------------------------------------------
    // PHASE 4: Customer Shopping, Address & Order Placement (COD)
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 4: Customer Ordering Flow] ---');

    // Customer adds address
    const addressRes = await request('/api/user/addresses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: {
        name: 'Home',
        fullName: 'Test Customer',
        phone: '9876543210',
        address: '123 Test Street, Cyber City',
        city: 'Gurugram',
        state: 'Haryana',
        zipCode: '122001',
        country: 'India',
        isDefault: true,
      },
    });
    assert(addressRes.status === 201 || addressRes.status === 200, 'Customer added shipping address');

    // Customer places order
    const orderPayload = {
      items: [
        {
          productId: String(createdProduct._id),
          quantity: 2,
        },
      ],
      shippingAddress: {
        name: 'Test Customer',
        email: 'testuser@example.com',
        phone: '9876543210',
        address: '123 Test Street, Cyber City',
        city: 'Gurugram',
        state: 'Haryana',
        zipCode: '122001',
        country: 'India',
      },
      paymentMethod: 'cod',
      shippingOption: 'standard',
    };

    const placeOrderRes = await request('/api/user/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: orderPayload,
    });
    const orderId = placeOrderRes.data?.data?.orderId;
    assert(placeOrderRes.status === 201 && Boolean(orderId), 'Customer placed COD order successfully', placeOrderRes.text);
    
    // Fetch full order doc from MongoDB for ID tracking
    const orderDoc = await Order.findOne({ orderId });
    const orderDbId = orderDoc?._id;
    console.log(`    ℹ️ Generated Order ID: ${orderId} (DB ID: ${orderDbId}), Total: ₹${orderDoc?.total}`);

    // Customer views order
    const userOrderRes = await request(`/api/user/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert(userOrderRes.status === 200 && userOrderRes.data?.data?.orderId === orderId, 'Customer fetched order details');

    // ------------------------------------------------------------------------
    // PHASE 5: Vendor Fulfillment & Packing
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 5: Vendor Fulfillment] ---');

    const vendorOrdersRes = await request('/api/vendor/orders', {
      headers: { Authorization: `Bearer ${vendorToken}` },
    });
    assert(vendorOrdersRes.status === 200, 'Vendor fetched order queue');

    // Vendor marks order status to 'processing'
    const vendorProcessRes = await request(`/api/vendor/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: { status: 'processing' },
    });
    assert(vendorProcessRes.status === 200, 'Vendor acknowledged and marked order "processing"', vendorProcessRes.text);

    // ------------------------------------------------------------------------
    // PHASE 6: Admin Logistics & Delivery Assignment
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 6: Admin Delivery Assignment] ---');

    const assignDeliveryRes = await request(`/api/admin/orders/${orderId}/assign-delivery`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { deliveryBoyId: String(deliveryBoyId) },
    });
    assert(assignDeliveryRes.status === 200, `Admin assigned Delivery Partner to order ${orderId}`, assignDeliveryRes.text);

    // ------------------------------------------------------------------------
    // PHASE 7: Delivery Partner Handshake & OTP Verification
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 7: Delivery Partner Handshake & OTP Delivery] ---');

    // Delivery boy checks assigned orders
    const deliveryOrdersRes = await request('/api/delivery/orders', {
      headers: { Authorization: `Bearer ${deliveryToken}` },
    });
    assert(deliveryOrdersRes.status === 200, 'Delivery Partner retrieved assigned orders queue');

    // Delivery boy accepts assigned order (issues Seller Pickup OTP)
    const acceptAssignRes = await request(`/api/delivery/orders/${orderId}/respond`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${deliveryToken}` },
      body: { action: 'accept' },
    });
    assert(acceptAssignRes.status === 200, 'Delivery Partner accepted order assignment', acceptAssignRes.text);

    // Vendor retrieves Seller Pickup OTP for the order
    const vendorOrderDetailRes = await request(`/api/vendor/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${vendorToken}` },
    });
    const sellerPickupOtp = vendorOrderDetailRes.data?.data?.vendorItems?.[0]?.sellerPickupCode;
    assert(Boolean(sellerPickupOtp && /^\d{6}$/.test(String(sellerPickupOtp))), 'Vendor retrieved 6-digit Seller Pickup OTP');

    // Delivery boy verifies Seller Pickup OTP & marks status 'shipped' (which generates Delivery OTP)
    const shipRes = await request(`/api/delivery/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${deliveryToken}` },
      body: { status: 'shipped', otp: String(sellerPickupOtp) },
    });
    assert(shipRes.status === 200, 'Delivery Partner verified seller pickup OTP & moved order to "shipped" / in-transit', shipRes.text);

    // Retrieve generated OTP
    let deliveryOtp;
    const debugOtpRes = await request(`/api/delivery/orders/${orderId}/debug-otp`, {
      headers: { Authorization: `Bearer ${deliveryToken}` },
    });
    if (debugOtpRes.status === 200 && debugOtpRes.data?.data?.otp) {
      deliveryOtp = debugOtpRes.data.data.otp;
    } else {
      // Direct DB lookup for OTP in test mode
      const orderInDb = await Order.findById(orderDbId).select('+deliveryOtpDebug');
      deliveryOtp = orderInDb?.deliveryOtpDebug;
    }
    assert(Boolean(deliveryOtp && String(deliveryOtp).length === 6), `Generated secure 6-digit Delivery OTP: ${deliveryOtp}`);

    // Complete delivery with OTP
    const deliverRes = await request(`/api/delivery/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${deliveryToken}` },
      body: { status: 'delivered', otp: deliveryOtp },
    });
    assert(deliverRes.status === 200 && deliverRes.data?.data?.status === 'delivered', 'Order successfully verified with OTP & marked "delivered"', deliverRes.text);

    // Verify order in database reflects delivered & paid
    const updatedOrder = await Order.findById(orderDbId);
    assert(updatedOrder?.status === 'delivered' && updatedOrder?.paymentStatus === 'paid', 'Order paymentStatus updated to "paid" upon COD delivery');

    // ------------------------------------------------------------------------
    // PHASE 8: Admin Cash Settlement
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 8: COD Cash Reconciliation & Settlement] ---');

    const riderCashRes = await request(`/api/admin/delivery-boys/${deliveryBoyId}/cash`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const expectedCash = Number(riderCashRes.data?.data?.expectedAmount || updatedOrder?.total || 0);
    assert(riderCashRes.status === 200 && expectedCash > 0, `Fetched rider unsettled cash: ₹${expectedCash}`);

    const settleRes = await request(`/api/admin/delivery-boys/${deliveryBoyId}/settle-cash`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { amountReceived: expectedCash, reference: `E2E-SETTLE-${Date.now()}` },
    });
    assert(settleRes.status === 200, `Admin settled cash collected with Delivery Partner (Settled Amount: ₹${settleRes.data?.data?.settledAmount || 0})`, settleRes.text);

    // ------------------------------------------------------------------------
    // PHASE 9: Customer Rating & Reviews
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 9: Customer Ratings & Product Reviews] ---');

    // Rate delivery partner
    const rateDeliveryRes = await request(`/api/user/orders/${orderId}/rate-delivery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { rating: 5, comment: 'Super fast delivery and courteous agent!' },
    });
    assert(rateDeliveryRes.status === 200, 'Customer successfully rated Delivery Partner', rateDeliveryRes.text);

    // Review product
    const reviewRes = await request('/api/user/reviews', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: {
        productId: String(createdProduct._id),
        orderId: String(orderDbId),
        rating: 5,
        comment: 'Crystal clear treble and solid bass. Highly recommended!',
      },
    });
    assert(reviewRes.status === 201 || reviewRes.status === 200, 'Customer submitted verified product review', reviewRes.text);

    // ------------------------------------------------------------------------
    // PHASE 10: Returns & Reverse Logistics Lifecycle
    // ------------------------------------------------------------------------
    console.log('\n--- [Phase 10: Reverse Logistics / Return Request Lifecycle] ---');

    // Customer uploads a photo of the item (required for a return)
    const photoForm = new FormData();
    const onePixelPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    photoForm.append('images', new Blob([onePixelPng], { type: 'image/png' }), 'item.png');
    const photoRes = await fetch(`${BASE_URL}/api/user/returns/images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: photoForm,
    });
    const photoJson = await photoRes.json().catch(() => null);
    const returnPhotos = photoJson?.data?.urls || [];
    if (photoRes.status !== 201 || returnPhotos.length !== 1) {
      throw new Error(`Return photo upload failed: ${photoRes.status} ${JSON.stringify(photoJson)}`);
    }

    // Customer initiates return
    const returnReqRes = await request(`/api/user/orders/${orderId}/returns`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: {
        reason: 'Color slightly different from expectation',
        images: returnPhotos,
        items: [
          {
            productId: String(createdProduct._id),
            quantity: 1,
            reason: 'Color variant mismatch',
          },
        ],
      },
    });
    const returnRequestId = returnReqRes.data?.data?._id || returnReqRes.data?.data?.id;
    assert(returnReqRes.status === 201 || returnReqRes.status === 200, 'Customer initiated return request', returnReqRes.text);

    // Admin reviews return requests
    const adminReturnsRes = await request('/api/admin/return-requests', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(adminReturnsRes.status === 200, 'Admin fetched return requests queue');

    // Admin approves return request
    const approveReturnRes = await request(`/api/admin/return-requests/${returnRequestId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'approved', adminNote: 'Approved for pickup' },
    });
    assert(approveReturnRes.status === 200, 'Admin approved return request', approveReturnRes.text);

    // Admin assigns delivery partner for return pickup
    const assignPickupRes = await request(`/api/admin/return-requests/${returnRequestId}/assign-delivery`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { deliveryBoyId: String(deliveryBoyId) },
    });
    assert(assignPickupRes.status === 200, 'Admin assigned Delivery Partner for reverse pickup', assignPickupRes.text);

    // Delivery partner views assigned returns
    const deliveryPickupsRes = await request('/api/delivery/returns', {
      headers: { Authorization: `Bearer ${deliveryToken}` },
    });
    assert(deliveryPickupsRes.status === 200, 'Delivery Partner retrieved reverse pickup queue');

    // Delivery partner sends pickup OTP
    const sendPickupOtpRes = await request(`/api/delivery/returns/${returnRequestId}/send-otp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${deliveryToken}` },
    });
    assert(sendPickupOtpRes.status === 200, 'Delivery Partner triggered reverse pickup OTP', sendPickupOtpRes.text);
    
    let pickupOtp = sendPickupOtpRes.data?.data?.debugOtp;
    if (!pickupOtp) {
      const returnInDb = await ReturnRequest.findById(returnRequestId).select('+pickupOtpDebug');
      pickupOtp = returnInDb?.pickupOtpDebug;
    }
    assert(Boolean(pickupOtp), `Retrieved reverse pickup OTP: ${pickupOtp}`);

    // Delivery partner completes pickup with OTP
    const completePickupRes = await request(`/api/delivery/returns/${returnRequestId}/pickup`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${deliveryToken}` },
      body: { otp: pickupOtp },
    });
    assert(completePickupRes.status === 200, 'Delivery Partner verified OTP and marked return item "picked_up"', completePickupRes.text);

    // Clean up test product and test order
    console.log('\n--- [Cleanup Test Artifacts] ---');
    await Product.findByIdAndDelete(createdProduct._id);
    await Order.findByIdAndDelete(orderDbId);
    await ReturnRequest.findByIdAndDelete(returnRequestId);
    console.log('  🧹 Cleaned up temporary test order, product, and return record.');

  } catch (error) {
    console.error('💥 Unhandled exception during E2E test:', error);
    failCount++;
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('🔌 Test server closed.');
    }
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB.\n');

    console.log('======================================================');
    console.log(`📊 TEST EXECUTION SUMMARY:`);
    console.log(`   Total Passed: ${passCount}`);
    console.log(`   Total Failed: ${failCount}`);
    console.log('======================================================\n');

    process.exit(failCount > 0 ? 1 : 0);
  }
}

runEndToEndTests();
