import 'dotenv/config';
import mongoose from 'mongoose';
import DeliveryBoy from '../models/DeliveryBoy.model.js';

const MONGO_URI = process.env.MONGO_URI;
const SEED_PASSWORD = process.env.SEED_DELIVERY_PASSWORD;
const FORCE_RESET = process.argv.includes('--reset') || process.env.SEED_RESET === 'true';

if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
  console.error('Refusing to run seedDelivery in production.');
  process.exit(1);
}

if (!MONGO_URI || !SEED_PASSWORD) {
  console.error('MONGO_URI and SEED_DELIVERY_PASSWORD must be set in .env');
  process.exit(1);
}

const seedDelivery = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const email = 'delivery@delivery.com';
    const existing = await DeliveryBoy.findOne({ email }).select('+password');

    if (existing) {
      if (!FORCE_RESET) {
        console.log('Delivery account already exists; pass --reset to overwrite password.');
        return;
      }
      existing.name = 'Delivery Agent';
      existing.phone = existing.phone || '+1234567000';
      existing.password = SEED_PASSWORD;
      existing.isActive = true;
      existing.applicationStatus = 'approved';
      existing.isAvailable = true;
      existing.status = 'available';
      existing.vehicleType = existing.vehicleType || 'Bike';
      existing.vehicleNumber = existing.vehicleNumber || 'DL-01-AB-1234';
      await existing.save();
      console.log('Delivery account updated: delivery@delivery.com');
    } else {
      await DeliveryBoy.create({
        name: 'Delivery Agent',
        email,
        password: SEED_PASSWORD,
        phone: '+1234567000',
        isActive: true,
        applicationStatus: 'approved',
        isAvailable: true,
        status: 'available',
        vehicleType: 'Bike',
        vehicleNumber: 'DL-01-AB-1234',
      });
      console.log('Delivery account created: delivery@delivery.com');
    }
  } catch (err) {
    console.error('Seed failed:', err.message);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
    process.exit(0);
  }
};

seedDelivery();
