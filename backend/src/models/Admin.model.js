import mongoose from 'mongoose';
import { attachPasswordAuth } from '../utils/password.js';

const adminSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true },
        password: { type: String, required: true, select: false },
        role: { type: String, enum: ['admin', 'superadmin'], default: 'admin' },
        avatar: { type: String },
        isActive: { type: Boolean, default: true },
        passwordChangedAt: { type: Date },
        refreshTokenHash: { type: String, select: false },
        refreshTokenExpiresAt: { type: Date, select: false },
    },
    { timestamps: true }
);

attachPasswordAuth(adminSchema);

const Admin = mongoose.model('Admin', adminSchema);
export { Admin };
export default Admin;
