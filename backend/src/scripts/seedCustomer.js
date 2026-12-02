import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.model.js';

const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error('MONGO_URI not set in .env');
  process.exit(1);
}

const EMAIL = 'customer@customer.com';
const PASSWORD = 'customer123';

const seedCustomer = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const existing = await User.findOne({ email: EMAIL }).select('+password');

    if (existing) {
      existing.name = existing.name || 'Test Customer';
      existing.phone = existing.phone || '+1234567111';
      existing.password = PASSWORD;
      existing.role = 'customer';
      existing.isVerified = true;
      existing.isActive = true;
      await existing.save();
      console.log(`Customer account updated: ${EMAIL} / ${PASSWORD}`);
    } else {
      await User.create({
        name: 'Test Customer',
        email: EMAIL,
        password: PASSWORD,
        phone: '+1234567111',
        role: 'customer',
        isVerified: true,
        isActive: true,
      });
      console.log(`Customer account created: ${EMAIL} / ${PASSWORD}`);
    }
  } catch (err) {
    console.error('Seed failed:', err.message);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
    process.exit(0);
  }
};

seedCustomer();
