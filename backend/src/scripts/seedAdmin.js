import 'dotenv/config';
import mongoose from 'mongoose';
import Admin from '../models/Admin.model.js';

const MONGO_URI = process.env.MONGO_URI;
const SEED_PASSWORD = process.env.SEED_ADMIN_PASSWORD;
const FORCE_RESET = process.argv.includes('--reset') || process.env.SEED_RESET === 'true';

if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
    console.error('❌ Refusing to run seedAdmin in production.');
    process.exit(1);
}

if (!MONGO_URI || !SEED_PASSWORD) {
    console.error('❌ MONGO_URI and SEED_ADMIN_PASSWORD must be set in .env');
    process.exit(1);
}

const seedAdmin = async () => {
    try {
        await mongoose.connect(MONGO_URI);
        console.log('✅ Connected to MongoDB');

        const existing = await Admin.findOne({ email: 'admin@admin.com' });

        if (existing) {
            if (!FORCE_RESET) {
                console.log('ℹ️ Admin already exists; pass --reset to overwrite password.');
                return;
            }
            existing.password = SEED_PASSWORD;
            existing.name = 'Super Admin';
            existing.role = 'superadmin';
            existing.isActive = true;
            await existing.save();
            console.log('✅ Admin credentials updated: admin@admin.com');
        } else {
            await Admin.create({
                name: 'Super Admin',
                email: 'admin@admin.com',
                password: SEED_PASSWORD,
                role: 'superadmin',
                isActive: true,
            });
            console.log('✅ Admin created: admin@admin.com');
        }
    } catch (err) {
        console.error('❌ Seed failed:', err.message);
    } finally {
        await mongoose.disconnect();
        console.log('🔌 Disconnected from MongoDB');
        process.exit(0);
    }
};

seedAdmin();
