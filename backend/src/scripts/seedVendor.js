import 'dotenv/config';
import mongoose from 'mongoose';
import Vendor from '../models/Vendor.model.js';

const MONGO_URI = process.env.MONGO_URI;
const SEED_PASSWORD = process.env.SEED_VENDOR_PASSWORD;
const FORCE_RESET = process.argv.includes('--reset') || process.env.SEED_RESET === 'true';

if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('Refusing to run seedVendor in production.');
  process.exit(1);
}

if (!MONGO_URI || !SEED_PASSWORD) {
  console.error('MONGO_URI and SEED_VENDOR_PASSWORD must be set in .env');
  process.exit(1);
}

const seedVendor = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const email = 'fashionhub@example.com';
    const existing = await Vendor.findOne({ email }).select('+password');

    if (existing) {
      if (!FORCE_RESET) {
        console.log('Vendor already exists; pass --reset to overwrite password.');
        return;
      }
      existing.name = 'Fashion Hub';
      existing.storeName = existing.storeName || 'Fashion Hub Store';
      existing.phone = existing.phone || '+1234567890';
      existing.password = SEED_PASSWORD;
      existing.status = 'approved';
      existing.isVerified = true;
      existing.commissionRate = 10;
      await existing.save();
      console.log('Vendor credentials updated: fashionhub@example.com');
    } else {
      await Vendor.create({
        name: 'Fashion Hub',
        email,
        password: SEED_PASSWORD,
        phone: '+1234567890',
        storeName: 'Fashion Hub Store',
        storeDescription: 'Seeded vendor account',
        status: 'approved',
        isVerified: true,
        commissionRate: 10,
      });
      console.log('Vendor created: fashionhub@example.com');
    }
  } catch (err) {
    console.error('Seed failed:', err.message);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
    process.exit(0);
  }
};

seedVendor();
