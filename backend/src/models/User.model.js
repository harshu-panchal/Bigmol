import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
    {
        fcmTokens: [{
            token: { type: String, trim: true },
            platform: { type: String, enum: ['web', 'android', 'ios'], default: 'web' },
            deviceId: { type: String, trim: true },
            createdAt: { type: Date, default: Date.now },
        }],
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, index: true },
        // Customers who signed up with a mobile code have no password.
        password: { type: String, required() { return !this.isPhoneVerified; }, select: false },
        phone: { type: String, trim: true },
        isPhoneVerified: { type: Boolean, default: false },
        avatar: { type: String }, // Cloudinary URL
        role: { type: String, enum: ['customer', 'delivery'], default: 'customer', index: true },
        isVerified: { type: Boolean, default: false },
        isActive: { type: Boolean, default: true, index: true },
        blockReason: { type: String, trim: true, maxlength: 300 }, // why an admin blocked this customer
        blockedAt: { type: Date },
        otp: { type: String, select: false },
        otpExpiry: { type: Date, select: false },
        otpAttempts: { type: Number, default: 0, select: false },
        resetOtp: { type: String, select: false },
        resetOtpExpiry: { type: Date, select: false },
        resetOtpVerified: { type: Boolean, default: false, select: false },
        resetOtpAttempts: { type: Number, default: 0, select: false },
        passwordChangedAt: { type: Date },
        refreshTokenHash: { type: String, select: false },
        refreshTokenExpiresAt: { type: Date, select: false },
        passwordResetToken: { type: String, select: false },
        passwordResetExpiry: { type: Date, select: false },
        deliveryOtp: { type: String },
        // Store credit (COD refunds land here); spent at checkout. Statement: WalletTransaction.
        walletBalance: { type: Number, default: 0, min: 0 },
    },
    { timestamps: true }
);

userSchema.index({ role: 1, isActive: 1, createdAt: -1 });
userSchema.index({ phone: 1 });
// One account per confirmed mobile number (older accounts may share an unconfirmed one).
userSchema.index(
    { phone: 1 },
    { name: 'verified_phone_unique', unique: true, partialFilterExpression: { isPhoneVerified: true } }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
    if (!this.isModified('password') || !this.password) return next();
    this.password = await bcrypt.hash(this.password, 12);
    if (!this.isNew && !this.isModified('passwordChangedAt')) {
        this.passwordChangedAt = new Date(Date.now() - 1000);
    }
    next();
});

// Compare password
userSchema.methods.comparePassword = async function (candidatePassword) {
    if (!this.password) return false;
    return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model('User', userSchema);
export { User };
export default User;
