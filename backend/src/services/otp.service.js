import crypto from 'crypto';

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
