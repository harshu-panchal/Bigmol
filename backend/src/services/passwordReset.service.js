import ApiError from '../utils/ApiError.js';
import { consumePhoneOtp, sendPhoneOtp } from './phoneOtp.service.js';

// Saved numbers may carry +91, a leading 0, spaces or dashes. Returns '' when it can't receive our SMS.
const smsNumber = (phone) => {
    const digits = String(phone || '').replace(/\D/g, '').replace(/^(91(?=\d{10}$)|0+)/, '');
    return /^[6-9]\d{9}$/.test(digits) ? digits : '';
};

/** Texts a reset code to the account's registered mobile number. Does nothing for a missing account. */
export const sendPasswordResetCode = async (account) => {
    const phone = smsNumber(account?.phone);
    if (phone) await sendPhoneOtp(phone);
};

/** Sets the new password if the SMS code is right, and signs the account out everywhere. */
export const resetPasswordWithCode = async (account, otp, password) => {
    const phone = smsNumber(account?.phone);
    if (!phone) throw new ApiError(400, 'This code has expired. Please request a new one.');
    await consumePhoneOtp(phone, otp);

    account.password = password;
    account.passwordChangedAt = new Date(Date.now() - 1000);
    account.refreshTokenHash = undefined;
    account.refreshTokenExpiresAt = undefined;
    await account.save();
};
