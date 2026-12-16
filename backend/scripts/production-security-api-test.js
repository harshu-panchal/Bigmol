import 'dotenv/config';
import http from 'http';
import crypto from 'crypto';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import app from '../src/app.js';
import User from '../src/models/User.model.js';
import PhoneOtp from '../src/models/PhoneOtp.model.js';
import { hashOtp } from '../src/services/otp.service.js';
import Product from '../src/models/Product.model.js';
import Category from '../src/models/Category.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Coupon from '../src/models/Coupon.model.js';
import Order from '../src/models/Order.model.js';
import DeliveryBoy from '../src/models/DeliveryBoy.model.js';

const PORT = 5097;
const BASE_URL = `http://127.0.0.1:${PORT}`;

let server;
let passCount = 0;
let failCount = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    console.log(`  PASS: ${testName}`);
    passCount++;
  } else {
    console.error(`  FAIL: ${testName}${details ? ` (${details})` : ''}`);
    failCount++;
  }
}

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = {
    ...(options.rawBody ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };
  const config = {
    method: options.method || 'GET',
    headers,
  };
  if (options.rawBody !== undefined) {
    config.body = options.rawBody;
  } else if (options.body && typeof options.body === 'object') {
    config.body = JSON.stringify(options.body);
  }
  const res = await fetch(url, config);
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // non-json response
  }
  return { status: res.status, headers: res.headers, data, text };
}

async function runSecurityAndApiTests() {
  console.log('\n======================================================');
  console.log('BIGMOL PRODUCTION SECURITY, PAYMENT & API REGRESSION SUITE');
  console.log('======================================================\n');

  const cleanup = {
    users: [],
    products: [],
    coupons: [],
    orders: [],
  };
  const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  try {
    await connectDB();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
    console.log(`Test server listening on ${BASE_URL}\n`);

    // 1. Health & Security Headers
    const healthRes = await request('/health');
    assert(
      healthRes.status === 200 && healthRes.data?.db === 'connected',
      'GET /health returns 200 and connected DB readiness status',
      `status=${healthRes.status}`
    );
    assert(
      !healthRes.headers.get('x-powered-by'),
      'X-Powered-By header is stripped by Helmet'
    );

    // 2. Hardened Static Upload Guards (/uploads/tmp & //delivery-docs)
    const tmpUploadRes = await request('/uploads/tmp/nonexistent-secret.pdf');
    assert(
      tmpUploadRes.status === 403,
      'GET /uploads/tmp/* blocked with 403',
      `status=${tmpUploadRes.status}`
    );

    const doubleSlashDocRes = await request('/uploads//delivery-docs/nonexistent.pdf');
    assert(
      doubleSlashDocRes.status === 403,
      'GET /uploads//delivery-docs/* (path normalization) blocked with 403 without valid docToken',
      `status=${doubleSlashDocRes.status}`
    );

    const encodedSlashDocRes = await request('/uploads/%2Fdelivery-docs/nonexistent.pdf');
    assert(
      encodedSlashDocRes.status === 403,
      'GET /uploads/%2Fdelivery-docs/* blocked with 403',
      `status=${encodedSlashDocRes.status}`
    );

    // 3. NoSQL Injection / $ Operator Body Sanitization
    const nosqlLoginRes = await request('/api/user/auth/login', {
      method: 'POST',
      body: { email: { $gt: '' }, password: { $ne: '' } },
    });
    assert(
      nosqlLoginRes.status === 400 && !nosqlLoginRes.data?.data?.accessToken,
      'NoSQL $gt/$ne login payload rejected with 400 and never mints token',
      `status=${nosqlLoginRes.status}`
    );

    // 4. Auth Logins (Customer, Vendor, Delivery)
    const [custLogin, vendorLogin, deliveryLogin] = await Promise.all([
      request('/api/user/auth/login', {
        method: 'POST',
        body: { email: 'testuser@example.com', password: 'Test@1234' },
      }),
      request('/api/vendor/auth/login', {
        method: 'POST',
        body: { email: 'fashionhub@example.com', password: 'vendor123' },
      }),
      request('/api/delivery/auth/login', {
        method: 'POST',
        body: { email: 'delivery@delivery.com', password: 'delivery123' },
      }),
    ]);

    const userToken = custLogin.data?.data?.accessToken;
    const vendorToken = vendorLogin.data?.data?.accessToken;
    const vendorId = vendorLogin.data?.data?.vendor?.id || vendorLogin.data?.data?.vendor?._id;
    const deliveryToken = deliveryLogin.data?.data?.accessToken;
    const deliveryBoyId = deliveryLogin.data?.data?.deliveryBoy?.id || deliveryLogin.data?.data?.deliveryBoy?._id;

    assert(Boolean(userToken && vendorToken && deliveryToken), 'Seeded test accounts authenticate cleanly');

    // Clean any leftovers from previous interrupted runs
    await Product.deleteMany({ name: /^SecTest /i });
    await User.deleteMany({ email: /^otptest_/i });

    // 5. Vendor Product Mass-Assignment Protection (vendorId, rating, reviewCount stripped/ignored)
    const category = await Category.findOne({ isActive: true }).lean();
    assert(Boolean(category?._id), 'Active category exists in DB');

    const massAssignRes = await request('/api/vendor/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: {
        name: 'SecTest Mass Assign Item',
        description: 'Testing unknown field protection',
        price: 499,
        categoryId: String(category._id),
        stockQuantity: 10,
        vendorId: '000000000000000000000001',
        rating: 5,
        reviewCount: 999,
      },
    });
    const massProd = massAssignRes.data?.data;
    if (massProd?._id) cleanup.products.push(massProd._id);
    assert(
      massAssignRes.status === 400 ||
        (massAssignRes.status === 201 &&
          String(massProd?.vendorId) === String(vendorId) &&
          Number(massProd?.rating || 0) === 0 &&
          Number(massProd?.reviewCount || 0) === 0),
      'POST /api/vendor/products prevents mass-assignment of vendorId, rating, and reviewCount',
      `status=${massAssignRes.status} vendorId=${massProd?.vendorId} rating=${massProd?.rating} reviewCount=${massProd?.reviewCount}`
    );

    // Create clean product via API to verify nominal create works
    const createProdRes = await request('/api/vendor/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${vendorToken}` },
      body: {
        name: `SecTest Verified Product ${Date.now()}`,
        description: 'Clean product for automated security regression checks',
        price: 499,
        originalPrice: 699,
        categoryId: String(category._id),
        stockQuantity: 25,
        isVisible: true,
        codAllowed: true,
        cancelable: true,
        returnable: true,
      },
    });
    const createdProdId = createProdRes.data?.data?._id || createProdRes.data?.data?.id;
    if (createdProdId) cleanup.products.push(createdProdId);
    assert(
      createProdRes.status === 201 && Boolean(createdProdId),
      'POST /api/vendor/products creates clean product cleanly',
      `status=${createProdRes.status} ${createProdRes.text?.slice(0, 120)}`
    );

    // 6. OTP Hashing & Brute-Force Lockout
    // The code is written straight to the database, so no SMS is sent.
    const tempEmail = `otptest_${Date.now()}@example.com`;
    const tempPhone = `6${String(Date.now()).slice(-9)}`;
    const tempUser = await User.create({ name: 'OTP Security Test', email: tempEmail, password: 'Password@123', phone: tempPhone });
    cleanup.users.push(tempUser._id);
    const putCode = (otp) => PhoneOtp.updateOne(
      { phone: tempPhone },
      { $set: { otpHash: hashOtp('phone', tempPhone, otp), otpExpiry: new Date(Date.now() + 600000), attempts: 0, purgeAt: new Date(Date.now() + 600000) } },
      { upsert: true }
    );
    const resetWith = (otp) => request('/api/user/auth/reset-password', {
      method: 'POST',
      body: { email: tempEmail, otp, password: 'NewPass@123', confirmPassword: 'NewPass@123' },
    });
    const loginWith = (password) => request('/api/user/auth/login', { method: 'POST', body: { email: tempEmail, password } });

    assert((await loginWith('Password@123')).status === 200, 'Password login works without email verification');

    await putCode('123456');
    for (let i = 0; i < 5; i++) await resetWith('000000');
    assert((await resetWith('123456')).status === 400, '5 wrong reset codes lock out even the right code');

    await putCode('123456');
    const resetRes = await resetWith('123456');
    assert(resetRes.status === 200, 'The right SMS code resets the password', `status=${resetRes.status}`);
    assert((await resetWith('123456')).status === 400, 'A reset code works only once');
    assert(
      (await loginWith('Password@123')).status === 401 && (await loginWith('NewPass@123')).status === 200,
      'Only the new password logs in after a reset'
    );
    const unknownRes = await request('/api/user/auth/forgot-password', { method: 'POST', body: { email: `otptest_none_${Date.now()}@example.com` } });
    assert(unknownRes.status === 200, 'Forgot password does not reveal unknown emails');
    await PhoneOtp.deleteOne({ phone: tempPhone });

    // 7. Fixed Coupon Subtotal Cap Validation
    const couponCode = `SECCAP${Date.now()}`;
    const tempCoupon = await Coupon.create({
      code: couponCode,
      name: 'High Fixed Cap Test',
      type: 'fixed',
      value: 5000,
      minOrderValue: 0,
      isActive: true,
    });
    cleanup.coupons.push(tempCoupon._id);

    const validateCouponRes = await request('/api/coupons/validate', {
      method: 'POST',
      body: { code: couponCode, cartTotal: 499 },
    });
    assert(
      validateCouponRes.status === 200 && validateCouponRes.data?.data?.discount === 499,
      'Fixed coupon discount above cartTotal is strictly capped at cartTotal (499)',
      validateCouponRes.text
    );

    // 8. Shipping / PIN check validation
    const invalidPinRes = await request(`/api/shipping/check?productId=${createdProdId}&pincode=000123`);
    assert(invalidPinRes.status === 400, 'Invalid PIN 000123 rejected on /api/shipping/check with 400');

    const validPinRes = await request(`/api/shipping/check?productId=${createdProdId}&pincode=110001&quantity=1`);
    assert(validPinRes.status === 200 && validPinRes.data?.data?.pincode === '110001', 'Valid PIN 110001 returns delivery quote');

    // 9. Razorpay Webhook Signature Verification (Raw Body)
    process.env.RAZORPAY_WEBHOOK_SECRET = 'sec_test_webhook_secret_123456';
    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { order_id: 'order_nonexistent_test', amount: 49900, currency: 'INR' } } },
    });

    const badSigWebhook = await request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': '0000000000000000000000000000000000000000000000000000000000000000',
      },
      rawBody: webhookBody,
    });
    assert(badSigWebhook.status === 400, 'Razorpay webhook with invalid HMAC signature returns 400');

    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(Buffer.from(webhookBody, 'utf8'))
      .digest('hex');
    const validSigWebhook = await request('/api/payments/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validSig,
      },
      rawBody: webhookBody,
    });
    assert(
      validSigWebhook.status === 200,
      'Razorpay webhook verifies rawBody HMAC-SHA256 cleanly',
      `status=${validSigWebhook.status} ${validSigWebhook.text}`
    );

    // 10. Place COD Order with same_day / standard + IDOR Check + Public Tracking Redaction + Idempotent Cancel
    const idempotencyKey = `sec-idem-${Date.now()}`;
    const orderPayload = {
      items: [{ productId: String(createdProdId), quantity: 1 }],
      shippingAddress: {
        name: 'Security Test User',
        email: 'testuser@example.com',
        phone: '9876543210',
        address: '101 Security Enclave',
        city: 'New Delhi',
        state: 'Delhi',
        zipCode: '110001',
        country: 'India',
      },
      paymentMethod: 'cod',
      shippingOption: 'same_day',
    };

    const placeSameDayRes = await request('/api/user/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userToken}`,
        'x-idempotency-key': idempotencyKey,
      },
      body: orderPayload,
    });
    const sameDayOrderId = placeSameDayRes.data?.data?.orderId;
    if (sameDayOrderId) cleanup.orders.push(sameDayOrderId);
    assert(
      placeSameDayRes.status !== 400 || !/must be one of \[standard, express\]/i.test(placeSameDayRes.text || ''),
      'Checkout Joi schema accepts same_day shippingOption without rejecting at validator layer',
      placeSameDayRes.text
    );

    const stdOrderRes = await request('/api/user/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userToken}`,
        'x-idempotency-key': `sec-std-${Date.now()}`,
      },
      body: { ...orderPayload, shippingOption: 'standard' },
    });
    const orderId = stdOrderRes.data?.data?.orderId;
    if (orderId) cleanup.orders.push(orderId);
    const stockBeforeCancel = (await Product.findById(createdProdId).lean())?.stockQuantity;
    assert(stdOrderRes.status === 201 && Boolean(orderId), 'Customer places standard COD order cleanly', stdOrderRes.text);

    // Assign a delivery boy temporarily on Order to test public tracking redaction
    if (orderId && deliveryBoyId) {
      await Order.updateOne(
        { orderId },
        {
          $set: {
            deliveryBoyId,
            'vendorItems.0.deliveryBoyId': deliveryBoyId,
          },
        }
      );
      const trackRes = await request(`/api/orders/track/${orderId}`);
      const trackData = trackRes.data?.data;
      const riderObj = trackData?.deliveryBoyId;
      assert(
        trackRes.status === 200 &&
          riderObj &&
          riderObj.phone === undefined &&
          riderObj.vehicleNumber === undefined &&
          riderObj.currentLocation === undefined,
        'Public /api/orders/track/:id redacts rider phone, vehicleNumber, and live GPS location',
        JSON.stringify(riderObj)
      );
    }

    // Cancel idempotency & stock restoration
    const cancel1 = await request(`/api/user/orders/${orderId}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { reason: 'Security test cancel' },
    });
    const prodAfterFirstCancel = await Product.findById(createdProdId).lean();
    const cancel2 = await request(`/api/user/orders/${orderId}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { reason: 'Duplicate cancel call' },
    });
    const prodAfterSecondCancel = await Product.findById(createdProdId).lean();
    assert(
      cancel1.status === 200 &&
        prodAfterFirstCancel?.stockQuantity === stockBeforeCancel + 1 &&
        prodAfterSecondCancel?.stockQuantity === prodAfterFirstCancel?.stockQuantity,
      'Order cancellation restores stock accurately and repeat cancel does not double-restore stock',
      `c1=${cancel1.status}, c2=${cancel2.status}, before=${stockBeforeCancel}, first=${prodAfterFirstCancel?.stockQuantity}, second=${prodAfterSecondCancel?.stockQuantity}`
    );

    // 11. Unauthenticated / Cross-Role Verification: Review Helpful requires Auth & valid ObjectId
    const unauthHelpful = await request(`/api/user/reviews/not-an-id/helpful`, { method: 'POST' });
    assert(
      unauthHelpful.status === 401,
      'POST /api/user/reviews/:id/helpful rejects unauthenticated requests with 401',
      `status=${unauthHelpful.status}`
    );

    const invalidObjIdHelpful = await request(`/api/user/reviews/not-an-id/helpful`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert(
      invalidObjIdHelpful.status === 400,
      'POST /api/user/reviews/:id/helpful rejects invalid ObjectId with 400',
      `status=${invalidObjIdHelpful.status}`
    );

    // 12. Verify Payment IDOR protection (other customer or mismatched order fails cleanly)
    const verifyMissingOrder = await request('/api/user/payments/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: {
        razorpay_order_id: 'order_nonexistent_idor_check',
        razorpay_payment_id: 'pay_nonexistent_idor_check',
        razorpay_signature: '0'.repeat(64),
      },
    });
    assert(
      verifyMissingOrder.status === 404,
      'POST /api/user/payments/verify rejects non-owned / non-existent Razorpay order with 404',
      `status=${verifyMissingOrder.status}`
    );
  } catch (err) {
    console.error('FATAL SECURITY TEST ERROR:', err);
    failCount++;
  } finally {
    if (prevWebhookSecret === undefined) {
      delete process.env.RAZORPAY_WEBHOOK_SECRET;
    } else {
      process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret;
    }

    if (cleanup.orders.length) await Order.deleteMany({ orderId: { $in: cleanup.orders } });
    if (cleanup.coupons.length) await Coupon.deleteMany({ _id: { $in: cleanup.coupons } });
    if (cleanup.products.length) await Product.deleteMany({ _id: { $in: cleanup.products } });
    if (cleanup.users.length) await User.deleteMany({ _id: { $in: cleanup.users } });

    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('\nTest server stopped.');
    }
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }

  console.log('\n======================================================');
  console.log(`SECURITY & API TEST RESULTS: ${passCount} PASSED / ${failCount} FAILED`);
  console.log('======================================================\n');

  process.exit(failCount > 0 ? 1 : 0);
}

runSecurityAndApiTests();
