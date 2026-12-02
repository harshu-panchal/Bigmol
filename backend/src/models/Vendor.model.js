import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const vendorSchema = new mongoose.Schema(
    {
        fcmTokens: [{
            token: { type: String, trim: true },
            platform: { type: String, enum: ['web', 'android', 'ios'], default: 'web' },
            deviceId: { type: String, trim: true },
            createdAt: { type: Date, default: Date.now },
        }],
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, index: true },
        password: { type: String, required: true, select: false },
        phone: { type: String },
        storeName: { type: String, required: true },
        storeLogo: { type: String },
        storeDescription: { type: String },
        status: {
            type: String,
            enum: ['pending', 'approved', 'suspended', 'rejected'],
            default: 'pending',
            index: true,
        },
        suspensionReason: { type: String },
        commissionRate: { type: Number, default: 10, min: 0, max: 100 },
        isVerified: { type: Boolean, default: false },
        rating: { type: Number, default: 0 },
        reviewCount: { type: Number, default: 0 },
        totalSales: { type: Number, default: 0 },
        totalEarnings: { type: Number, default: 0 },
        shippingEnabled: { type: Boolean, default: true },
        deliveryMode: {
            type: String,
            enum: ['shiprocket', 'manual'],
            default: 'shiprocket',
        },
        // Unset = use Admin → Settings → Shipping.
        freeShippingThreshold: { type: Number, min: 0 },
        defaultShippingRate: { type: Number, min: 0 },
        shippingMethods: {
            type: [{ type: String, enum: ['standard', 'express', 'overnight'] }],
            default: ['standard'],
        },
        handlingTime: { type: Number, default: 1, min: 0 }, // days to pack before handing to courier
        shippingRules: {
            blockedPincodes: [String], // no delivery to these PINs / prefixes
            holidays: [Date], // no dispatch on these dates
            codCharge: { type: Number, min: 0 }, // unset = Admin → Settings → Shipping
            codMaxOrderValue: { type: Number, min: 0 }, // 0 / unset = no limit
            codBlockedPincodes: [String],
        },
        // Opt-in campaigns where this seller agreed to participate and selected products
        campaigns: [{
            campaignId: { type: String, required: true },
            campaignName: { type: String },
            joined: { type: Boolean, default: true },
            joinedAt: { type: Date, default: Date.now },
            allEligibleProducts: { type: Boolean, default: true },
            selectedProductIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
        }],
        address: {
            street: String,
            city: String,
            state: String,
            zipCode: String,
            country: String,
        },
        bankDetails: {
            accountName: { type: String, select: false },
            accountNumber: { type: String, select: false },
            bankName: { type: String, select: false },
            ifscCode: { type: String, select: false },
        },
        // accountNumber and upiId are stored encrypted (see utils/fieldCrypto.js).
        upiId: { type: String, select: false },
        // Last change to bank details / UPI; payouts are held for a while after it.
        bankDetailsUpdatedAt: { type: Date },
        // Tax details for KYC. gst = GSTIN (optional; small sellers may not have one).
        // pan is stored encrypted (utils/fieldCrypto.js). Aadhaar is not collected.
        documents: {
            gst: String,
            pan: String,
            aadhar: String,
            businessLicense: String,
        },
        documentsVerifiedAt: { type: Date }, // when an admin checked PAN / GSTIN
        documentsVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
        otp: { type: String, select: false },
        otpExpiry: { type: Date, select: false },
        otpAttempts: { type: Number, default: 0, select: false },
        resetOtp: { type: String, select: false },
        resetOtpExpiry: { type: Date, select: false },
        resetOtpVerified: { type: Boolean, default: false, select: false },
        resetOtpAttempts: { type: Number, default: 0, select: false },
        refreshTokenHash: { type: String, select: false },
        refreshTokenExpiresAt: { type: Date, select: false },
        joinDate: { type: Date, default: Date.now },
        passwordChangedAt: { type: Date },
        // Login email change: a code goes to the new address; only its hash is kept.
        pendingEmail: { type: String, lowercase: true, trim: true, select: false },
        emailChangeOtpHash: { type: String, select: false },
        emailChangeOtpExpiry: { type: Date, select: false },
        emailChangeAttempts: { type: Number, default: 0, select: false },
    },
    { timestamps: true }
);

vendorSchema.index({ status: 1, rating: -1, reviewCount: -1, createdAt: -1 });
vendorSchema.index({ status: 1, createdAt: -1 });

vendorSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    this.password = await bcrypt.hash(this.password, 12);
    if (!this.isNew && !this.isModified('passwordChangedAt')) {
        this.passwordChangedAt = new Date(Date.now() - 1000);
    }
    next();
});

vendorSchema.methods.comparePassword = async function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password);
};

const Vendor = mongoose.model('Vendor', vendorSchema);
export { Vendor };
export default Vendor;
