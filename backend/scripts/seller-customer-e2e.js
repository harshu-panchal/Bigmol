import 'dotenv/config';
import http from 'http';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import app from '../src/app.js';
import Product from '../src/models/Product.model.js';
import Category from '../src/models/Category.model.js';
import Brand from '../src/models/Brand.model.js';
import Order from '../src/models/Order.model.js';
import Vendor from '../src/models/Vendor.model.js';
import User from '../src/models/User.model.js';

const PORT = 5098;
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

async function runSellerCustomerEdgeToEdge() {
  console.log('\n================================================================');
  console.log('🛍️  BIGMOL: SELLER <-> CUSTOMER EDGE-TO-EDGE REFLECTION TEST SUITE');
  console.log('================================================================\n');

  let testProductId = null;
  let testOrderId = null;

  try {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
    console.log(`🌐 Test server listening on ${BASE_URL}\n`);

    // ------------------------------------------------------------------------
    // STEP 1: AUTHENTICATION (Seller & Customer)
    // ------------------------------------------------------------------------
    console.log('--- [Step 1: Authenticate Seller and Customer] ---');
    
    // Vendor Login
    const vendorLogin = await request('/api/vendor/auth/login', {
      method: 'POST',
      body: { email: 'fashionhub@example.com', password: 'vendor123' },
    });
    assert(vendorLogin.status === 200 && vendorLogin.data?.data?.accessToken, 'Seller Login (Fashion Hub)');
    const vendorToken = vendorLogin.data?.data?.accessToken;
    const vendorId = vendorLogin.data?.data?.vendor?.id || vendorLogin.data?.data?.vendor?._id;

    // Customer Login
    const userLogin = await request('/api/user/auth/login', {
      method: 'POST',
      body: { email: 'testuser@example.com', password: 'Test@1234' },
    });
    assert(userLogin.status === 200 && userLogin.data?.data?.accessToken, 'Customer Login (Test User)');
    const userToken = userLogin.data?.data?.accessToken;
    const userId = userLogin.data?.data?.user?.id || userLogin.data?.data?.user?._id;

    // Find or create test category and brand
    let category = await Category.findOne({ name: 'Clothing' });
    if (!category) category = await Category.findOne();
    let brand = await Brand.findOne();

    // ------------------------------------------------------------------------
    // STEP 2: SELLER ADDS A NEW PRODUCT
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 2: Seller Adds Product to Inventory] ---');
    const initialProductPayload = {
      name: `Edge-to-Edge Premium Jacket ${Date.now()}`,
      description: 'Waterproof all-weather insulated jacket with modern fit',
      price: 1999,
      originalPrice: 2999,
      unit: 'Piece',
      categoryId: String(category._id),
      brandId: brand ? String(brand._id) : undefined,
      stockQuantity: 25,
      lowStockThreshold: 5,
      isVisible: true,
      image: 'https://images.unsplash.com/photo-1551028719-00167b16eac5',
      images: ['https://images.unsplash.com/photo-1551028719-00167b16eac5'],
      variants: {
        sizes: ['M', 'L'],
        colors: [],
        attributes: [],
        prices: { 'm|': 1999, 'l|': 2199 },
        stockMap: { 'm|': 15, 'l|': 10 },
      },
    };

    const createRes = await request('/api/vendor/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: initialProductPayload,
    });
    assert(createRes.status === 201 && createRes.data?.data?._id, 'Seller created product with stock = 25 (M:15, L:10)');
    const createdProduct = createRes.data?.data;
    testProductId = createdProduct?._id;

    // ------------------------------------------------------------------------
    // STEP 3: CUSTOMER SEES SELLER PRODUCT IMMEDIATELY IN STOREFRONT
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 3: Verify Customer Views New Seller Product] ---');
    
    // 3.1 Public product detail endpoint
    const customerProductRes = await request(`/api/products/${testProductId}`);
    assert(customerProductRes.status === 200, 'Customer fetches product by ID (/api/products/:id)');
    const customerProduct = customerProductRes.data?.data;
    assert(customerProduct?.name === initialProductPayload.name, 'Customer sees correct product name');
    assert(customerProduct?.price === 1999, 'Customer sees correct selling price ₹1999');
    assert(customerProduct?.originalPrice === 2999, 'Customer sees correct MRP ₹2999');
    assert(customerProduct?.stock === 'in_stock', 'Customer sees stock status "in_stock"');
    assert(customerProduct?.stockQuantity === 25, 'Customer sees total stock quantity = 25');

    // 3.2 Public catalog listing
    const catalogListRes = await request(`/api/products?search=${encodeURIComponent(initialProductPayload.name)}`);
    assert(catalogListRes.status === 200 && catalogListRes.data?.data?.products?.some((p) => p._id === testProductId), 'Customer sees new product in public search/catalog');

    // 3.3 Vendor storefront
    const vendorStoreRes = await request(`/api/vendors/${vendorId}/products`);
    assert(vendorStoreRes.status === 200 && vendorStoreRes.data?.data?.products?.some((p) => p._id === testProductId), 'Customer sees product on Seller Store page');

    // ------------------------------------------------------------------------
    // STEP 4: SELLER UPDATES STOCK TO 0 (OUT OF STOCK)
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 4: Seller Updates Inventory to 0 (Out of Stock)] ---');
    const outOfStockRes = await request(`/api/vendor/products/${testProductId}/stock`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: { stockQuantity: 0, stock: 'out_of_stock' },
    });
    assert(outOfStockRes.status === 200 && outOfStockRes.data?.data?.stock === 'out_of_stock', 'Seller updated product stock to 0');

    // Customer side reflection:
    const customerOosRes = await request(`/api/products/${testProductId}`);
    assert(customerOosRes.status === 200, 'Customer refetches product');
    assert(customerOosRes.data?.data?.stock === 'out_of_stock', 'Customer immediately sees product is OUT OF STOCK');
    assert(customerOosRes.data?.data?.stockQuantity === 0, 'Customer sees stock quantity is 0');

    // Customer attempts to order out-of-stock item:
    const failedOrderRes = await request('/api/user/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: {
        items: [{ productId: testProductId, quantity: 1, variant: { size: 'M' } }],
        shippingAddress: {
          name: 'Test Customer',
          phone: '9876543210',
          address: '123 Market St',
          city: 'Mumbai',
          state: 'Maharashtra',
          zipCode: '400001',
          country: 'India',
        },
        paymentMethod: 'cod',
      },
    });
    assert(failedOrderRes.status === 400, 'Customer checkout REJECTED because product is out of stock', `status: ${failedOrderRes.status}`);

    // ------------------------------------------------------------------------
    // STEP 5: SELLER RESTOCKS TO 30 ITEMS & LOW STOCK THRESHOLD
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 5: Seller Restocks Inventory to 30] ---');
    const restockRes = await request(`/api/vendor/products/${testProductId}/stock`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: {
        stockQuantity: 30,
        lowStockThreshold: 10,
        variants: {
          sizes: ['M', 'L'],
          colors: [],
          attributes: [],
          prices: { 'm|': 1999, 'l|': 2199 },
          stockMap: { 'm|': 18, 'l|': 12 },
        },
      },
    });
    assert(restockRes.status === 200, 'Seller restocked inventory');

    // Customer side reflection:
    const customerRestockedRes = await request(`/api/products/${testProductId}`);
    assert(customerRestockedRes.data?.data?.stock === 'in_stock', 'Customer sees product is back IN STOCK');
    assert(customerRestockedRes.data?.data?.stockQuantity === 30, 'Customer sees updated stockQuantity = 30');

    // ------------------------------------------------------------------------
    // STEP 6: SELLER MODIFIES PRICE & DETAILS
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 6: Seller Modifies Product Price & Description] ---');
    const updateProductRes = await request(`/api/vendor/products/${testProductId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: {
        price: 1799,
        originalPrice: 2499,
        description: 'Updated: Premium winter thermal edition with removable hood',
      },
    });
    assert(updateProductRes.status === 200, 'Seller updated price to ₹1799 and description');

    // Customer side reflection:
    const customerUpdatedRes = await request(`/api/products/${testProductId}`);
    assert(customerUpdatedRes.data?.data?.price === 1799, 'Customer sees new discounted price ₹1799');
    assert(customerUpdatedRes.data?.data?.originalPrice === 2499, 'Customer sees new MRP ₹2499');
    assert(customerUpdatedRes.data?.data?.description?.includes('removable hood'), 'Customer sees updated product description');

    // ------------------------------------------------------------------------
    // STEP 7: CUSTOMER PLACES ORDER & INVENTORY DEDUCTION REFLECTS ON SELLER
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 7: Customer Places Order -> Realtime Stock Deduction] ---');
    const orderPayload = {
      items: [
        {
          productId: testProductId,
          quantity: 3,
          variant: { size: 'M' },
        },
      ],
      shippingAddress: {
        name: 'Test Customer',
        email: 'testuser@example.com',
        phone: '9876543210',
        address: '456 Commercial Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        zipCode: '560001',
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
    if (placeOrderRes.status !== 201) {
      console.error('Order creation failed with status:', placeOrderRes.status, 'body:', placeOrderRes.text);
    }
    assert(placeOrderRes.status === 201 && placeOrderRes.data?.data?.orderId, 'Customer placed COD order for 3 units');
    testOrderId = placeOrderRes.data?.data?.orderId;

    // Customer product detail reflection: total stock should have dropped by 3 (from 30 to 27)
    const customerPostOrderRes = await request(`/api/products/${testProductId}`);
    assert(customerPostOrderRes.data?.data?.stockQuantity === 27, 'Customer sees stock reduced by 3 (now 27)');

    // Seller panel reflection:
    const sellerProductRes = await request(`/api/vendor/products/${testProductId}`, {
      headers: { Authorization: `Bearer ${vendorToken}` },
    });
    assert(sellerProductRes.status === 200, 'Seller product detail fetched');
    assert(sellerProductRes.data?.data?.stockQuantity === 27, 'Seller panel reflects remaining stock = 27');

    // Seller receives the order in Vendor Orders:
    const sellerOrdersRes = await request('/api/vendor/orders', {
      headers: { Authorization: `Bearer ${vendorToken}` },
    });
    assert(sellerOrdersRes.status === 200, 'Seller orders list fetched');
    const receivedOrder = sellerOrdersRes.data?.data?.orders?.find((o) => o.orderId === testOrderId);
    assert(Boolean(receivedOrder), 'Seller received Customer order in vendor queue', `Order ID: ${testOrderId}`);
    assert(receivedOrder?.shippingAddress?.city === 'Bengaluru', 'Seller sees correct customer shipping city');

    // Seller checks inventory report:
    const inventoryReportRes = await request('/api/vendor/inventory/reports', {
      headers: { Authorization: `Bearer ${vendorToken}` },
    });
    assert(inventoryReportRes.status === 200, 'Seller inventory report fetched');
    const reportItem = inventoryReportRes.data?.data?.rows?.find((r) => r.id === testProductId);
    assert(Boolean(reportItem), 'Product appears in Seller Inventory Report');
    assert(reportItem?.currentStock === 27, 'Inventory report displays current stock = 27');
    assert(reportItem?.sold >= 3, 'Inventory report tracks sold units >= 3');

    // ------------------------------------------------------------------------
    // STEP 8: SELLER UPDATES ORDER STATUS -> REFLECTS ON CUSTOMER PANEL
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 8: Seller Updates Order Status -> Customer Order Tracking] ---');
    const statusUpdateRes = await request(`/api/vendor/orders/${testOrderId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: { status: 'processing', reason: 'Order confirmed and being packed' },
    });
    assert(statusUpdateRes.status === 200, 'Seller moved order status to "processing"');

    // Customer checks their order status:
    const customerOrderDetailRes = await request(`/api/user/orders/${testOrderId}`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert(customerOrderDetailRes.status === 200, 'Customer fetched order detail');
    const vendorPartStatus = customerOrderDetailRes.data?.data?.vendorItems?.find((v) => String(v.vendorId) === String(vendorId))?.status;
    assert(vendorPartStatus === 'processing', 'Customer order tracking immediately shows seller status "processing"');

    // ------------------------------------------------------------------------
    // STEP 9: SELLER VISIBILITY / ACTIVE TOGGLE
    // ------------------------------------------------------------------------
    console.log('\n--- [Step 9: Seller Hides Product -> Storefront Omission] ---');
    const hideProductRes = await request(`/api/vendor/products/${testProductId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: { isVisible: false },
    });
    assert(hideProductRes.status === 200, 'Seller toggled isVisible = false');

    // Customer catalog search should now omit the hidden product:
    const catalogAfterHide = await request(`/api/products?search=${encodeURIComponent(initialProductPayload.name)}`);
    const isHiddenInCatalog = !catalogAfterHide.data?.data?.products?.some((p) => p._id === testProductId);
    assert(isHiddenInCatalog, 'Customer catalog search omits hidden product');

    // Seller makes it visible again:
    const unhideProductRes = await request(`/api/vendor/products/${testProductId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: { isVisible: true },
    });
    assert(unhideProductRes.status === 200, 'Seller restored isVisible = true');

    const catalogAfterUnhide = await request(`/api/products?search=${encodeURIComponent(initialProductPayload.name)}`);
    const isVisibleInCatalog = catalogAfterUnhide.data?.data?.products?.some((p) => p._id === testProductId);
    assert(isVisibleInCatalog, 'Customer catalog search again shows product');

  } catch (err) {
    console.error('Fatal error during test run:', err);
    failCount++;
  } finally {
    // ------------------------------------------------------------------------
    // CLEANUP
    // ------------------------------------------------------------------------
    console.log('\n--- [Cleanup Test Artifacts] ---');
    try {
      if (testProductId) {
        await Product.findByIdAndDelete(testProductId);
        console.log(`  🧹 Deleted test product ${testProductId}`);
      }
      if (testOrderId) {
        await Order.deleteOne({ orderId: testOrderId });
        console.log(`  🧹 Deleted test order ${testOrderId}`);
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
    console.log(`📊 EDGE-TO-EDGE TEST SUMMARY:`);
    console.log(`   Total Passed: ${passCount}`);
    console.log(`   Total Failed: ${failCount}`);
    console.log('================================================================\n');

    process.exit(failCount === 0 ? 0 : 1);
  }
}

runSellerCustomerEdgeToEdge();
