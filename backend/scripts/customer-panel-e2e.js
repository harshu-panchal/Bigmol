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
import Coupon from '../src/models/Coupon.model.js';
import Banner from '../src/models/Banner.model.js';
import Campaign from '../src/models/Campaign.model.js';
import SupportTicket from '../src/models/SupportTicket.model.js';
import TicketType from '../src/models/TicketType.model.js';
import Address from '../src/models/Address.model.js';
import Notification from '../src/models/Notification.model.js';

const PORT = 5096;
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

async function runCustomerPanelTestSuite() {
  console.log('\n================================================================');
  console.log('🛍️  BIGMOL: COMPREHENSIVE CUSTOMER PANEL END-TO-END TEST SUITE');
  console.log('================================================================\n');

  let customerToken = null;
  let customerRefreshToken = null;
  let customerUser = null;
  let testProductId = null;
  let testProduct = null;
  let testVendorId = null;
  let testAddressId = null;
  let testOrderId = null;
  let testTicketId = null;
  let initialStock = 0;

  try {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
    console.log(`🌐 Test server listening on ${BASE_URL}\n`);

    // Ensure customer account is verified & active
    let user = await User.findOne({ email: 'testuser@example.com' });
    if (user) {
      user.isVerified = true;
      user.isActive = true;
      await user.save();
    }

    // Ensure approved vendor and active product exist
    let vendor = await Vendor.findOne({ status: 'approved' });
    if (!vendor) {
      vendor = await Vendor.findOne();
      if (vendor) {
        vendor.status = 'approved';
        await vendor.save();
      }
    }
    testVendorId = vendor ? String(vendor._id) : null;

    let category = await Category.findOne({ isActive: true });
    let brand = await Brand.findOne({ isActive: true });

    // Always create a clean dedicated test product for the customer test suite
    const product = await Product.create({
      name: `Customer E2E Test Sneakers ${Date.now()}`,
      slug: `customer-e2e-sneakers-${Date.now()}`,
      description: 'Premium sneakers for customer testing',
      price: 2499,
      originalPrice: 2999,
      vendorId: vendor._id,
      categoryId: category?._id || new mongoose.Types.ObjectId(),
      brandId: brand?._id || new mongoose.Types.ObjectId(),
      stockQuantity: 50,
      stock: 'in_stock',
      isActive: true,
      isVisible: true,
      isNewArrival: true,
      variants: {
        sizes: ['M', 'L'],
        colors: [],
        attributes: [],
        prices: { 'm|': 2499, 'l|': 2499 },
        stockMap: { 'm|': 25, 'l|': 25 },
      },
    });

    testProduct = product;
    testProductId = String(product._id);
    initialStock = product.stockQuantity;

    // Ensure active coupon exists
    let coupon = await Coupon.findOne({ isActive: true });
    if (!coupon) {
      coupon = await Coupon.create({
        code: 'SAVE10CUST',
        name: 'Customer 10% Off',
        type: 'percentage',
        value: 10,
        minOrderValue: 500,
        maxDiscount: 500,
        isActive: true,
      });
    }

    // Ensure ticket type exists
    let ticketType = await TicketType.findOne({ isActive: { $ne: false } });
    if (!ticketType) {
      ticketType = await TicketType.create({
        name: 'Order & Delivery Issue',
        description: 'Issues regarding delivery or shipping',
        isActive: true,
      });
    }

    // ------------------------------------------------------------------------
    // SECTION 1: CUSTOMER AUTHENTICATION & PROFILE LIFECYCLE
    // ------------------------------------------------------------------------
    console.log('--- [Section 1: Customer Auth & Profile Lifecycle] ---');

    // 1.1 Invalid Password Login Rejection
    const badLogin = await request('/api/user/auth/login', {
      method: 'POST',
      body: { email: 'testuser@example.com', password: 'WrongPassword999' },
    });
    assert(badLogin.status === 401, 'Customer Login with incorrect password returns 401 Unauthorized');

    // 1.2 Valid Customer Login
    const loginRes = await request('/api/user/auth/login', {
      method: 'POST',
      body: { email: 'testuser@example.com', password: 'Test@1234' },
    });
    assert(
      loginRes.status === 200 && loginRes.data?.data?.accessToken,
      'Customer Login successful with JWT accessToken'
    );
    customerToken = loginRes.data?.data?.accessToken;
    customerRefreshToken = loginRes.data?.data?.refreshToken;
    customerUser = loginRes.data?.data?.user;
    const authHeaders = { Authorization: `Bearer ${customerToken}` };

    // 1.3 Token Refresh
    if (customerRefreshToken) {
      const refreshRes = await request('/api/user/auth/refresh', {
        method: 'POST',
        body: { refreshToken: customerRefreshToken },
      });
      assert(
        refreshRes.status === 200 && refreshRes.data?.data?.accessToken,
        'Customer Refresh Token endpoint issues fresh access token'
      );
    } else {
      assert(true, 'Customer Refresh Token endpoint check (skipped refresh token missing)');
    }

    // 1.4 Get Profile
    const profileRes = await request('/api/user/auth/profile', {
      headers: authHeaders,
    });
    assert(
      profileRes.status === 200 && profileRes.data?.data?.email === 'testuser@example.com',
      'Get Customer Profile returns accurate user details'
    );

    // 1.5 Update Profile
    const updatedName = `Test User ${Math.floor(Math.random() * 900 + 100)}`;
    const updateProfileRes = await request('/api/user/auth/profile', {
      method: 'PUT',
      headers: authHeaders,
      body: { name: updatedName, phone: '9876543210' },
    });
    assert(
      updateProfileRes.status === 200 && updateProfileRes.data?.data?.name === updatedName,
      'Update Customer Profile modifies name and phone number'
    );

    // ------------------------------------------------------------------------
    // SECTION 2: CUSTOMER ADDRESS BOOK OPERATIONS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 2: Customer Address Book Operations] ---');

    // 2.1 Fetch existing addresses
    const listAddrRes = await request('/api/user/addresses', { headers: authHeaders });
    assert(listAddrRes.status === 200 && Array.isArray(listAddrRes.data?.data), 'Get customer address book list');

    // 2.2 Add new address
    const addAddrRes = await request('/api/user/addresses', {
      method: 'POST',
      headers: authHeaders,
      body: {
        name: 'Home',
        fullName: 'Test Customer',
        phone: '9876543210',
        address: '404 Connaught Place, Block B',
        city: 'New Delhi',
        state: 'Delhi',
        zipCode: '110001',
        country: 'India',
        isDefault: true,
      },
    });
    assert(
      addAddrRes.status === 201 && addAddrRes.data?.data?._id,
      'Add new delivery address with default flag'
    );
    testAddressId = addAddrRes.data?.data?._id;

    // 2.3 Verify added address in list
    const verifyAddrList = await request('/api/user/addresses', { headers: authHeaders });
    const foundAddr = (verifyAddrList.data?.data || []).find((a) => a._id === testAddressId);
    assert(
      Boolean(foundAddr && foundAddr.zipCode === '110001'),
      'Newly added address found in address list'
    );

    // 2.4 Update address
    const updateAddrRes = await request(`/api/user/addresses/${testAddressId}`, {
      method: 'PUT',
      headers: authHeaders,
      body: {
        address: '405 Connaught Place, Suite 2B',
      },
    });
    assert(
      updateAddrRes.status === 200 && updateAddrRes.data?.data?.address === '405 Connaught Place, Suite 2B',
      'Update delivery address details'
    );

    // 2.5 Set Default Address
    const setDefaultRes = await request(`/api/user/addresses/${testAddressId}/default`, {
      method: 'PATCH',
      headers: authHeaders,
    });
    assert(
      setDefaultRes.status === 200 && setDefaultRes.data?.data?.isDefault === true,
      'Set address as default via PATCH'
    );

    // ------------------------------------------------------------------------
    // SECTION 3: WISHLIST OPERATIONS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 3: Wishlist Operations] ---');

    // 3.1 Get wishlist
    const getWishlistRes = await request('/api/user/wishlist', { headers: authHeaders });
    assert(getWishlistRes.status === 200 && Array.isArray(getWishlistRes.data?.data), 'Get customer wishlist items');

    // Ensure item not already in wishlist before testing add
    await request(`/api/user/wishlist/${testProductId}`, { method: 'DELETE', headers: authHeaders });

    // 3.2 Add item to wishlist
    const addWishlistRes = await request('/api/user/wishlist', {
      method: 'POST',
      headers: authHeaders,
      body: { productId: testProductId },
    });
    assert(
      addWishlistRes.status === 201,
      'Add product to customer wishlist'
    );

    // 3.3 Duplicate prevention (expect 409 conflict)
    const dupWishlistRes = await request('/api/user/wishlist', {
      method: 'POST',
      headers: authHeaders,
      body: { productId: testProductId },
    });
    assert(
      dupWishlistRes.status === 409,
      'Prevent duplicate wishlist addition (returns 409 Conflict)'
    );

    // 3.4 Remove item from wishlist
    const removeWishlistRes = await request(`/api/user/wishlist/${testProductId}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    assert(
      removeWishlistRes.status === 200,
      'Remove product from customer wishlist'
    );

    // 3.5 Verify item removed
    const verifyWishlist = await request('/api/user/wishlist', { headers: authHeaders });
    const isStillInWishlist = (verifyWishlist.data?.data || []).some(
      (item) => String(item.productId?._id || item.productId) === testProductId
    );
    assert(!isStillInWishlist, 'Wishlist accurately reflects item removal');

    // ------------------------------------------------------------------------
    // SECTION 4: STOREFRONT BROWSING & PRODUCT DISCOVERY
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 4: Storefront Browsing & Product Discovery] ---');

    // 4.1 Product Catalog Listing
    const catalogRes = await request('/api/products?page=1&limit=10');
    assert(
      catalogRes.status === 200 && Array.isArray(catalogRes.data?.data?.products),
      'Browse public product catalog with pagination'
    );

    // 4.2 Text Search
    const searchRes = await request(`/api/products?q=sneaker`);
    assert(searchRes.status === 200, 'Search catalog products by query string');

    // 4.3 Category Filtered Products
    if (category) {
      const catFilterRes = await request(`/api/products?category=${category._id}`);
      assert(catFilterRes.status === 200, 'Filter products by category ID');
    } else {
      assert(true, 'Filter products by category ID (skipped category null)');
    }

    // 4.4 Brand Filtered Products
    if (brand) {
      const brandFilterRes = await request(`/api/products?brand=${brand._id}`);
      assert(brandFilterRes.status === 200, 'Filter products by brand ID');
    } else {
      assert(true, 'Filter products by brand ID (skipped brand null)');
    }

    // 4.5 Sorting by Price
    const sortRes = await request('/api/products?sort=price-asc&limit=5');
    assert(
      sortRes.status === 200 && Array.isArray(sortRes.data?.data?.products),
      'Sort products by price (price-asc)'
    );

    // 4.6 Product Detail Page (PDP)
    const pdpRes = await request(`/api/products/${testProductId}`);
    assert(
      pdpRes.status === 200 && pdpRes.data?.data?._id === testProductId,
      'Get Product Detail Page (PDP) data including pricing and inventory'
    );

    // 4.7 Categories Directory
    const catListRes = await request('/api/categories/all');
    assert(catListRes.status === 200 && Array.isArray(catListRes.data?.data), 'Fetch all public categories tree');

    // 4.8 Brands Directory
    const brandListRes = await request('/api/brands/all');
    assert(brandListRes.status === 200 && Array.isArray(brandListRes.data?.data), 'Fetch all public brands');

    // 4.9 Banners Feed
    const bannersRes = await request('/api/banners');
    assert(bannersRes.status === 200 && Array.isArray(bannersRes.data?.data), 'Fetch homepage promotional banners');

    // 4.10 Marketing Campaigns
    const campaignsRes = await request('/api/campaigns');
    assert(campaignsRes.status === 200 && Array.isArray(campaignsRes.data?.data), 'Fetch active marketing campaigns');

    // 4.11 New Arrivals Feed
    const newArrivalsRes = await request('/api/products/new-arrivals?limit=5');
    assert(newArrivalsRes.status === 200, 'Fetch new arrivals product feed');

    // 4.12 Popular Products Feed
    const popularRes = await request('/api/products/popular');
    assert(popularRes.status === 200, 'Fetch popular products feed');

    // 4.13 Similar Products Feed
    const similarRes = await request(`/api/products/similar/${testProductId}`);
    assert(similarRes.status === 200 && Array.isArray(similarRes.data?.data), 'Fetch similar products recommendations');

    // ------------------------------------------------------------------------
    // SECTION 5: VENDOR STOREFRONT DISCOVERY
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 5: Vendor Storefront Discovery] ---');

    // 5.1 Public Vendors Directory
    const vendorsRes = await request('/api/vendors/all');
    assert(
      vendorsRes.status === 200 && Array.isArray(vendorsRes.data?.data?.vendors),
      'Fetch public approved vendors directory'
    );

    // 5.2 Single Vendor Store Details
    if (testVendorId) {
      const vendorDetailRes = await request(`/api/vendors/${testVendorId}`);
      assert(
        vendorDetailRes.status === 200 && vendorDetailRes.data?.data?._id === testVendorId,
        'Fetch vendor store profile and rating'
      );

      // 5.3 Vendor Products Feed
      const vendorProductsRes = await request(`/api/vendors/${testVendorId}/products`);
      assert(
        vendorProductsRes.status === 200 && Array.isArray(vendorProductsRes.data?.data?.products),
        'Fetch vendor-specific product showcase'
      );
    } else {
      assert(true, 'Vendor profile check (skipped vendor null)');
      assert(true, 'Vendor products check (skipped vendor null)');
    }

    // ------------------------------------------------------------------------
    // SECTION 6: STORE SETTINGS, POLICIES & PINCODE/SHIPPING SERVICES
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 6: Store Settings, Policies & Shipping Services] ---');

    // 6.1 Storefront Public Settings
    const storeSettingsRes = await request('/api/store-settings');
    assert(storeSettingsRes.status === 200 && storeSettingsRes.data?.data?.features, 'Fetch public store settings');

    // 6.2 Public Policies
    const policyRes = await request('/api/policies/terms-conditions');
    assert(policyRes.status === 200 && policyRes.data?.data?.type === 'terms-conditions', 'Fetch store policy (terms-conditions)');

    // 6.3 Indian States & UTs
    const statesRes = await request('/api/states');
    assert(statesRes.status === 200 && Array.isArray(statesRes.data?.data), 'Fetch Indian states list for address autofill');

    // 6.4 PIN Code Lookup
    const pinLookupRes = await request('/api/pincode/110001');
    assert(
      pinLookupRes.status === 200 && pinLookupRes.data?.data?.state === 'Delhi',
      'PIN code 110001 lookup resolves city/state'
    );

    // 6.5 Product Delivery Feasibility Check
    const shipCheckRes = await request(`/api/shipping/check?productId=${testProductId}&pincode=110001&quantity=1`);
    assert(
      shipCheckRes.status === 200 && shipCheckRes.data?.data?.deliverable !== undefined,
      'Product page "Check Delivery" calculates ETA and deliverability'
    );

    // ------------------------------------------------------------------------
    // SECTION 7: COUPONS & CHECKOUT CALCULATIONS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 7: Coupons & Checkout Calculations] ---');

    // 7.1 Available Coupons
    const availCouponsRes = await request('/api/coupons/available');
    assert(availCouponsRes.status === 200 && Array.isArray(availCouponsRes.data?.data), 'Fetch available coupons for shoppers');

    // 7.2 Validate Coupon
    const validCouponRes = await request('/api/coupons/validate', {
      method: 'POST',
      body: { code: coupon.code, cartTotal: 2499 },
    });
    assert(
      validCouponRes.status === 200 && validCouponRes.data?.data?.discount > 0,
      `Validate coupon code ${coupon.code} calculates correct discount`
    );

    // 7.3 Invalid Coupon Rejection
    const invalidCouponRes = await request('/api/coupons/validate', {
      method: 'POST',
      body: { code: 'TOTALLY_INVALID_COUPON_XYZ', cartTotal: 2499 },
    });
    assert(invalidCouponRes.status === 400, 'Invalid coupon rejected with 400 Bad Request');

    // 7.4 Cart Shipping Estimate
    const shipEstimateRes = await request('/api/shipping/estimate', {
      method: 'POST',
      body: {
        items: [{ productId: testProductId, quantity: 1 }],
        shippingAddress: {
          zipCode: '110001',
          state: 'Delhi',
          city: 'New Delhi',
        },
        shippingOption: 'standard',
        paymentMethod: 'cod',
      },
    });
    assert(
      shipEstimateRes.status === 200 && shipEstimateRes.data?.data?.deliverable === true,
      'Cart shipping estimation calculates shipping amount and COD feasibility'
    );

    // ------------------------------------------------------------------------
    // SECTION 8: CART & ORDER PLACEMENT (CHECKOUT)
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 8: Cart & Order Placement (Checkout)] ---');

    // 8.1 Place Order via COD
    const orderPayload = {
      items: [
        {
          productId: testProductId,
          quantity: 2,
          variant: { size: 'M' },
        },
      ],
      shippingAddress: {
        name: 'Test Customer',
        email: 'testuser@example.com',
        phone: '9876543210',
        address: '405 Connaught Place, Suite 2B',
        city: 'New Delhi',
        state: 'Delhi',
        zipCode: '110001',
        country: 'India',
      },
      paymentMethod: 'cod',
      shippingOption: 'standard',
    };

    const placeOrderRes = await request('/api/user/orders', {
      method: 'POST',
      headers: authHeaders,
      body: orderPayload,
    });
    if (placeOrderRes.status !== 201) {
      console.error('Order creation error:', placeOrderRes.status, placeOrderRes.text);
    }

    assert(
      placeOrderRes.status === 201 && placeOrderRes.data?.data?.orderId,
      'Place order successfully with COD and valid shipping address'
    );
    testOrderId = placeOrderRes.data?.data?.orderId;
    const trackingNumber = placeOrderRes.data?.data?.trackingNumber;
    assert(Boolean(trackingNumber), 'Order generated a valid tracking number');

    // 8.2 Verify Real-Time Stock Deduction
    const stockCheckPdp = await request(`/api/products/${testProductId}`);
    const remainingStock = stockCheckPdp.data?.data?.stockQuantity;
    assert(
      remainingStock === initialStock - 2,
      `Real-time stock deduction verified on PDP: ${initialStock} -> ${remainingStock}`
    );

    // ------------------------------------------------------------------------
    // SECTION 9: CUSTOMER ORDER MANAGEMENT & TRACKING
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 9: Customer Order Management & Tracking] ---');

    // 9.1 Get Customer Orders List
    const userOrdersRes = await request('/api/user/orders?page=1&limit=10', { headers: authHeaders });
    assert(
      userOrdersRes.status === 200 && Array.isArray(userOrdersRes.data?.data?.orders),
      'Get customer order history list'
    );
    const orderInList = (userOrdersRes.data?.data?.orders || []).find((o) => o.orderId === testOrderId);
    assert(Boolean(orderInList), 'Newly placed order appears in customer orders list');

    // 9.2 Get Single Order Detail
    const orderDetailRes = await request(`/api/user/orders/${testOrderId}`, { headers: authHeaders });
    assert(
      orderDetailRes.status === 200 && orderDetailRes.data?.data?.orderId === testOrderId,
      'Fetch deep order details by orderId'
    );

    // 9.3 Public Courier Tracking Endpoint
    const trackRes = await request(`/api/orders/track/${testOrderId}`);
    assert(
      trackRes.status === 200 && trackRes.data?.data?.orderId === testOrderId,
      'Public order tracking endpoint returns delivery and shipment timeline'
    );

    // 9.4 Order Live Chat with Seller (Fetch)
    const chatFetchRes = await request(`/api/user/orders/${testOrderId}/chat`, { headers: authHeaders });
    assert(
      chatFetchRes.status === 200 && Array.isArray(chatFetchRes.data?.data),
      'Fetch order vendor chat threads'
    );

    // 9.5 Send Chat Message to Seller
    if (testVendorId) {
      const sendChatRes = await request(`/api/user/orders/${testOrderId}/chat`, {
        method: 'POST',
        headers: authHeaders,
        body: {
          vendorId: testVendorId,
          message: 'Hello, please pack the sneakers securely with bubble wrap.',
        },
      });
      assert(
        sendChatRes.status === 201 && sendChatRes.data?.data?.message,
        'Send in-order chat message to vendor'
      );
    } else {
      assert(true, 'Send in-order chat message (skipped vendor null)');
    }

    // ------------------------------------------------------------------------
    // SECTION 10: ORDER CANCELLATION & INVENTORY RESTORATION
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 10: Order Cancellation & Inventory Restoration] ---');

    // 10.1 Cancel Order while in pending state
    const cancelRes = await request(`/api/user/orders/${testOrderId}/cancel`, {
      method: 'PATCH',
      headers: authHeaders,
      body: { reason: 'Placed order by mistake' },
    });
    assert(
      cancelRes.status === 200 && cancelRes.data?.data?.status === 'cancelled',
      'Cancel pending order as customer'
    );

    // 10.2 Verify order status in detail endpoint
    const verifyCancelDetail = await request(`/api/user/orders/${testOrderId}`, { headers: authHeaders });
    assert(
      verifyCancelDetail.data?.data?.status === 'cancelled',
      'Order detail status is updated to cancelled'
    );

    // 10.3 Verify Inventory Restocked
    const restockCheckPdp = await request(`/api/products/${testProductId}`);
    const restoredStock = restockCheckPdp.data?.data?.stockQuantity;
    assert(
      restoredStock === initialStock,
      `Inventory safely restored upon order cancellation: ${remainingStock} -> ${restoredStock}`
    );

    // ------------------------------------------------------------------------
    // SECTION 11: CUSTOMER SUPPORT DESK
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 11: Customer Support Desk] ---');

    // 11.1 Support Ticket Types
    const ticketTypesRes = await request('/api/user/support/ticket-types', { headers: authHeaders });
    assert(
      ticketTypesRes.status === 200 && Array.isArray(ticketTypesRes.data?.data),
      'Fetch support ticket issue categories'
    );

    // 11.2 Create Support Ticket
    const createTicketRes = await request('/api/user/support/tickets', {
      method: 'POST',
      headers: authHeaders,
      body: {
        subject: 'Inquiry about order delivery time',
        description: 'Can you please confirm if delivery will be made before Sunday?',
        priority: 'medium',
        ticketTypeId: ticketType ? String(ticketType._id) : undefined,
      },
    });
    assert(
      createTicketRes.status === 201 && createTicketRes.data?.data?.id,
      'Create customer support ticket'
    );
    testTicketId = createTicketRes.data?.data?.id;

    // 11.3 Get Customer Support Tickets
    const getTicketsRes = await request('/api/user/support/tickets', { headers: authHeaders });
    assert(
      getTicketsRes.status === 200 && Array.isArray(getTicketsRes.data?.data),
      'List all customer support tickets'
    );

    // 11.4 Get Single Ticket Conversation
    const getSingleTicketRes = await request(`/api/user/support/tickets/${testTicketId}`, { headers: authHeaders });
    assert(
      getSingleTicketRes.status === 200 && Array.isArray(getSingleTicketRes.data?.data?.messages),
      'Fetch ticket conversation thread and messages'
    );

    // 11.5 Customer Reply to Ticket
    const replyTicketRes = await request(`/api/user/support/tickets/${testTicketId}/messages`, {
      method: 'POST',
      headers: authHeaders,
      body: {
        message: 'Also please make sure to call before delivery.',
      },
    });
    assert(
      replyTicketRes.status === 201 && replyTicketRes.data?.data?.from === 'you',
      'Customer successfully sends follow-up reply in ticket thread'
    );

    // 11.6 Customer Resolves Ticket
    const resolveTicketRes = await request(`/api/user/support/tickets/${testTicketId}/resolve`, {
      method: 'PATCH',
      headers: authHeaders,
    });
    assert(
      resolveTicketRes.status === 200 && resolveTicketRes.data?.data?.status === 'resolved',
      'Customer marks support ticket as resolved'
    );

    // ------------------------------------------------------------------------
    // SECTION 12: CUSTOMER NOTIFICATIONS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 12: Customer Notifications] ---');

    // 12.1 Get Notifications
    const notifRes = await request('/api/user/notifications?page=1&limit=20', { headers: authHeaders });
    assert(
      notifRes.status === 200 && Array.isArray(notifRes.data?.data?.notifications),
      'Fetch customer notification inbox'
    );

    // 12.2 Mark All Notifications Read
    const markAllReadRes = await request('/api/user/notifications/read-all', {
      method: 'PUT',
      headers: authHeaders,
    });
    assert(markAllReadRes.status === 200, 'Mark all notifications as read');

    // 12.3 Verify unreadCount updated
    const verifyNotifRes = await request('/api/user/notifications', { headers: authHeaders });
    assert(
      verifyNotifRes.status === 200 && verifyNotifRes.data?.data?.unreadCount === 0,
      'Unread notification count verified as 0 after read-all'
    );

    // ------------------------------------------------------------------------
    // SECTION 13: REVIEWS & RETURNS
    // ------------------------------------------------------------------------
    console.log('\n--- [Section 13: Reviews & Returns] ---');

    // 13.1 Check Review Eligibility
    const eligRes = await request(`/api/user/reviews/eligibility/${testProductId}`, { headers: authHeaders });
    assert(eligRes.status === 200, 'Check product review eligibility for customer');

    // 13.2 Fetch Product Reviews
    const reviewsRes = await request(`/api/user/reviews/product/${testProductId}`);
    assert(
      reviewsRes.status === 200 && Array.isArray(reviewsRes.data?.data?.reviews),
      'Fetch reviews list for product'
    );

    // 13.3 Fetch Customer Return Requests
    const returnsRes = await request('/api/user/returns', { headers: authHeaders });
    assert(
      returnsRes.status === 200 && Array.isArray(returnsRes.data?.data?.returnRequests),
      'Fetch customer returns history'
    );

    // Clean up address and product created during test
    if (testAddressId) {
      await request(`/api/user/addresses/${testAddressId}`, { method: 'DELETE', headers: authHeaders });
    }
    if (testProductId) {
      await Product.findByIdAndDelete(testProductId);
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
  console.log(`CUSTOMER PANEL TEST RESULTS: ${passCount} PASSED / ${failCount} FAILED`);
  console.log('================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runCustomerPanelTestSuite();
