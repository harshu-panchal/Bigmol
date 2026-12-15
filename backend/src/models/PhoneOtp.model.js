import mongoose from 'mongoose';

// One row per mobile number: the current login/register code plus its send limits.
const phoneOtpSchema = new mongoose.Schema({
    phone: { type: String, required: true, unique: true },
    otpHash: { type: String },
    otpExpiry: { type: Date },
    attempts: { type: Number, default: 0 },
    sentAt: { type: Date },
    windowStart: { type: Date }, // start of the current hourly send window
    sendCount: { type: Number, default: 0 },
    purgeAt: { type: Date, expires: 0 },
});

export default mongoose.model('PhoneOtp', phoneOtpSchema);
