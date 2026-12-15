import crypto from 'crypto';
import { sendEmail } from './email.service.js';

export const OTP_MAX_ATTEMPTS = 5;

const getOtpSigningKey = () => {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET must be configured for OTP hashing.');
    return secret;
};

export const generateOtpCode = () => crypto.randomInt(100000, 1000000).toString();

export const hashOtp = (purpose, accountId, otp) =>
    crypto
        .createHmac('sha256', getOtpSigningKey())
        .update(`${purpose}:${String(accountId)}:${String(otp || '').trim()}`)
        .digest('hex');

export const isValidOtpHash = (purpose, accountId, providedOtp, storedHash) => {
    if (!storedHash || !providedOtp) return false;
    const expected = hashOtp(purpose, accountId, providedOtp);
    if (String(storedHash).length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(String(storedHash)), Buffer.from(expected));
};

/**
 * Generates a 6-digit OTP, stores its HMAC hash, and sets expiry (10 minutes)
 * @param {Object} user - Mongoose user/vendor document
 * @param {string} type - Purpose label (for logging)
 */
export const sendOTP = async (user, type = 'verification') => {
    const otp = generateOtpCode();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    user.otp = hashOtp('verify', user._id, otp);
    user.otpExpiry = otpExpiry;
    user.otpAttempts = 0;
    await user.save({ validateBeforeSave: false });

    try {
        await sendEmail({
            to: user.email,
            subject: 'Your verification code',
            text: `Your verification code is ${otp}. It expires in 10 minutes.`,
            html: `<p>Your verification code is <strong>${otp}</strong>. It expires in 10 minutes.</p>`,
        });
    } catch (err) {
        // Keep auth flow working in environments where SMTP is not configured.
        console.warn(`[OTP] Email send failed for ${user.email}: ${err.message}`);
        if (process.env.NODE_ENV !== 'production') {
            console.log(`[OTP] ${type} OTP generated for ${user.email}`);
        }
    }

    return otp;
};
