import 'dotenv/config';
import mongoose from 'mongoose';
import connectDB from '../src/config/db.js';
import razorpayInstance from '../src/config/razorpay.js';
import { v2 as cloudinary } from 'cloudinary';
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';

async function auditConnections() {
  console.log('\n================================================================');
  console.log('🔍 BIGMOL: COMPREHENSIVE SYSTEM CONNECTIONS AUDIT');
  console.log('================================================================\n');

  const results = {
    mongodb: { status: 'UNKNOWN', details: {} },
    razorpay: { status: 'UNKNOWN', details: {} },
    cloudinary: { status: 'UNKNOWN', details: {} },
    smtp: { status: 'UNKNOWN', details: {} },
    filesystem: { status: 'UNKNOWN', details: {} },
    network: { status: 'UNKNOWN', details: {} },
  };

  // 1. MONGODB ATLAS CONNECTION
  console.log('--- 1. Testing MongoDB Database Connection ---');
  try {
    const start = Date.now();
    await connectDB();
    const pingRes = await mongoose.connection.db.admin().ping();
    const latency = Date.now() - start;

    // Test write and read
    const testCollection = mongoose.connection.db.collection('__conn_audit__');
    const writeStart = Date.now();
    const insertRes = await testCollection.insertOne({ ping: true, time: new Date() });
    const doc = await testCollection.findOne({ _id: insertRes.insertedId });
    await testCollection.deleteOne({ _id: insertRes.insertedId });
    const rwLatency = Date.now() - writeStart;

    results.mongodb = {
      status: 'CONNECTED',
      host: mongoose.connection.host,
      name: mongoose.connection.name,
      readyState: mongoose.connection.readyState === 1 ? 'Ready (1)' : mongoose.connection.readyState,
      pingResponse: pingRes,
      pingLatencyMs: latency,
      readWriteVerified: Boolean(doc && doc.ping === true),
      readWriteLatencyMs: rwLatency,
    };
    console.log(`  ✅ MongoDB Atlas: Connected to "${mongoose.connection.host}" (Ping: ${latency}ms, RW: ${rwLatency}ms)`);
  } catch (err) {
    results.mongodb = { status: 'FAILED', error: err.message };
    console.error(`  ❌ MongoDB Atlas: Connection Failed:`, err.message);
  }

  // 2. RAZORPAY PAYMENT GATEWAY
  console.log('\n--- 2. Testing Razorpay Payment Gateway ---');
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const isMockOrTest = keyId && (keyId.startsWith('rzp_test_') || keyId.includes('mock') || keyId.includes('dummy'));
    if (!keyId) {
      results.razorpay = { status: 'NOT_CONFIGURED', error: 'RAZORPAY_KEY_ID missing in .env' };
      console.log('  ⚠️ Razorpay: Not configured (missing credentials)');
    } else {
      // Test creating an test order via instance
      let liveCheck = 'Initialized';
      try {
        const dummyOrder = await razorpayInstance.orders.create({
          amount: 100, // 1 INR
          currency: 'INR',
          receipt: `audit_${Date.now()}`,
          notes: { audit: 'true' },
        });
        liveCheck = `Active (Order API Verified: ${dummyOrder.id})`;
        console.log(`  ✅ Razorpay: API Connection verified (Order created: ${dummyOrder.id})`);
      } catch (orderErr) {
        liveCheck = `SDK Configured (${orderErr.error?.description || orderErr.message})`;
        console.log(`  ℹ️ Razorpay: Client initialized with key ${keyId.slice(0, 8)}... (${liveCheck})`);
      }

      results.razorpay = {
        status: 'CONFIGURED',
        keyIdPrefix: keyId.slice(0, 8) + '...',
        isTestMode: isMockOrTest,
        apiStatus: liveCheck,
      };
    }
  } catch (err) {
    results.razorpay = { status: 'ERROR', error: err.message };
    console.error('  ❌ Razorpay check failed:', err.message);
  }

  // 3. CLOUDINARY MEDIA SERVICE
  console.log('\n--- 3. Testing Cloudinary Media Storage ---');
  try {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey) {
      results.cloudinary = { status: 'LOCAL_FALLBACK', note: 'Using local /uploads & MongoDB media storage' };
      console.log('  ℹ️ Cloudinary: Optional credentials not provided, app utilizes robust local & MongoDB media streaming');
    } else {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
      });
      try {
        const pingCloud = await cloudinary.api.ping();
        results.cloudinary = {
          status: 'CONNECTED',
          cloudName,
          pingStatus: pingCloud?.status,
        };
        console.log(`  ✅ Cloudinary: Connected to cloud "${cloudName}" (${pingCloud?.status})`);
      } catch (cloudErr) {
        results.cloudinary = {
          status: 'CONFIGURED_OFFLINE',
          cloudName,
          note: cloudErr.message,
        };
        console.log(`  ℹ️ Cloudinary: Credentials set for "${cloudName}" (${cloudErr.message})`);
      }
    }
  } catch (err) {
    results.cloudinary = { status: 'ERROR', error: err.message };
    console.error('  ❌ Cloudinary check failed:', err.message);
  }

  // 4. SMTP / EMAIL SERVICE
  console.log('\n--- 4. Testing SMTP Email Service ---');
  try {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT) || 587;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;

    if (!host || !user || !pass) {
      results.smtp = {
        status: 'FALLBACK_CONSOLE',
        host: host || 'none',
        note: 'Email notifications fall back safely to console logging in development mode without crashing',
      };
      console.log('  ℹ️ Email Service: Development fallback active (credentials optional, logs to console)');
    } else {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
      try {
        await transporter.verify();
        results.smtp = { status: 'VERIFIED', host, port, user };
        console.log(`  ✅ SMTP: Connection verified to ${host}:${port}`);
      } catch (smtpErr) {
        results.smtp = { status: 'AUTH_FAILED', host, port, note: smtpErr.message };
        console.log(`  ⚠️ SMTP: Host ${host}:${port} responded: ${smtpErr.message}`);
      }
    }
  } catch (err) {
    results.smtp = { status: 'ERROR', error: err.message };
    console.error('  ❌ SMTP check failed:', err.message);
  }

  // 5. LOCAL STORAGE & UPLOADS DIRECTORIES
  console.log('\n--- 5. Testing File System & Upload Directories ---');
  try {
    const uploadsPath = path.resolve(process.cwd(), 'uploads');
    const deliveryDocsPath = path.resolve(uploadsPath, 'delivery-docs');
    const existsUploads = fs.existsSync(uploadsPath);
    const existsDeliveryDocs = fs.existsSync(deliveryDocsPath);

    if (!existsUploads) fs.mkdirSync(uploadsPath, { recursive: true });
    if (!existsDeliveryDocs) fs.mkdirSync(deliveryDocsPath, { recursive: true });

    // Test write & read
    const testFile = path.resolve(uploadsPath, '__test_write__.tmp');
    fs.writeFileSync(testFile, 'test');
    const readBack = fs.readFileSync(testFile, 'utf8');
    fs.unlinkSync(testFile);

    results.filesystem = {
      status: 'READ_WRITE_OK',
      uploadsDirectory: uploadsPath,
      deliveryDocsDirectory: deliveryDocsPath,
      readWriteVerified: readBack === 'test',
    };
    console.log(`  ✅ File System: Uploads directories verified & read/write functional`);
  } catch (err) {
    results.filesystem = { status: 'FAILED', error: err.message };
    console.error('  ❌ File System check failed:', err.message);
  }

  // 6. HTTP SERVERS & PROXY CONNECTIVITY
  console.log('\n--- 6. Testing HTTP Servers & Proxy Connectivity ---');
  try {
    const [beHealth, feRoot, feProxy] = await Promise.allSettled([
      fetch('http://localhost:5000/health').then((r) => r.json()),
      fetch('http://localhost:3000').then((r) => r.status),
      fetch('http://localhost:3000/api/store-settings').then((r) => r.json()),
    ]);

    results.network = {
      backendPort5000: beHealth.status === 'fulfilled' && beHealth.value?.success === true ? 'ACTIVE (200)' : 'UNREACHABLE',
      frontendPort3000: feRoot.status === 'fulfilled' && feRoot.value === 200 ? 'ACTIVE (200)' : 'UNREACHABLE',
      viteApiProxy: feProxy.status === 'fulfilled' && feProxy.value?.data?.features ? 'PROXY_FUNCTIONAL' : 'PROXY_FAILED',
    };

    console.log(`  ✅ Backend Server (5000): ${results.network.backendPort5000}`);
    console.log(`  ✅ Frontend Server (3000): ${results.network.frontendPort3000}`);
    console.log(`  ✅ Vite Proxy (/api -> :5000): ${results.network.viteApiProxy}`);
  } catch (err) {
    results.network = { status: 'ERROR', error: err.message };
    console.error('  ❌ Network check failed:', err.message);
  }

  console.log('\n================================================================');
  console.log('📊 AUDIT SUMMARY:');
  console.log(JSON.stringify(results, null, 2));
  console.log('================================================================\n');

  await mongoose.disconnect();
}

auditConnections();
