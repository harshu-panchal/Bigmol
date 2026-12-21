import mongoose from 'mongoose';
import { attachPasswordAuth } from '../utils/password.js';

const deliveryBoySchema = new mongoose.Schema(
    {
        fcmTokens: [{
            token: { type: String, trim: true },
            platform: { type: String, enum: ['web', 'android', 'ios'], default: 'web' },
            deviceId: { type: String, trim: true },
            createdAt: { type: Date, default: Date.now },
        }],
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true },
        password: { type: String, required: true, select: false },
        phone: { type: String, required: true },
        address: { type: String, trim: true },
        vehicleType: { type: String, trim: true },
        vehicleNumber: { type: String, trim: true },
        avatar: { type: String },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null, index: true },
        createdByRole: { type: String, enum: ['admin', 'vendor', 'self'], default: 'self' },
        applicationStatus: {
            type: String,
            enum: ['pending', 'approved', 'rejected'],
            default: 'pending',
            index: true,
        },
        rejectionReason: { type: String, trim: true },
        documents: {
            drivingLicense: { type: String, trim: true },
            aadharCard: { type: String, trim: true },
        },
        passwordChangedAt: { type: Date },
        refreshTokenHash: { type: String, select: false },
        refreshTokenExpiresAt: { type: Date, select: false },
        isActive: { type: Boolean, default: true },
        isAvailable: { type: Boolean, default: true },
        status: {
            type: String,
            enum: ['available', 'busy', 'offline'],
            default: 'available',
        },
        currentLocation: {
            lat: { type: Number },
            lng: { type: Number },
        },
        totalDeliveries: { type: Number, default: 0 },
        rating: { type: Number, default: 0 },
        ratingCount: { type: Number, default: 0 },
        cashCollected: { type: Number, default: 0 },
    },
    { timestamps: true }
);

attachPasswordAuth(deliveryBoySchema);

deliveryBoySchema.index({ isActive: 1, status: 1 });
deliveryBoySchema.index({ applicationStatus: 1, isActive: 1, createdAt: -1 });
deliveryBoySchema.index({ vendorId: 1, applicationStatus: 1, isActive: 1 });
deliveryBoySchema.index({ vendorId: 1, createdAt: -1 });
deliveryBoySchema.index({ phone: 1 });

const DeliveryBoy = mongoose.model('DeliveryBoy', deliveryBoySchema);
export default DeliveryBoy;
