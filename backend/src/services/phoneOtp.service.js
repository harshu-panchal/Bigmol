import PhoneOtp from '../models/PhoneOtp.model.js';
import ApiError from '../utils/ApiError.js';
import { generateOtpCode, hashOtp, isValidOtpHash, OTP_MAX_ATTEMPTS } from './otp.service.js';
import { sendOtpSms } from './sms.service.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_GAP_MS = 30 * 1000;
const WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;

export const sendPhoneOtp = async (phone) => {
    const otp = generateOtpCode();
    const now = new Date();
    const windowCutoff = new Date(now - WINDOW_MS);
    const otpHash = hashOtp('phone', phone, otp);

    // The limits are part of the query, so parallel requests can't slip past them.
    // When a limit blocks the match, the upsert hits the unique phone index instead.
    try {
        await PhoneOtp.updateOne(
            {
                phone,
                sentAt: { $not: { $gt: new Date(now - RESEND_GAP_MS) } },
                $or: [
                    { windowStart: { $not: { $gt: windowCutoff } } },
                    { sendCount: { $lt: MAX_SENDS_PER_WINDOW } },
                ],
            },
            [{
                $set: {
                    otpHash,
                    otpExpiry: new Date(now.getTime() + OTP_TTL_MS),
                    attempts: 0,
                    sentAt: now,
                    purgeAt: new Date(now.getTime() + WINDOW_MS + OTP_TTL_MS),
                    sendCount: { $cond: [{ $gt: ['$windowStart', windowCutoff] }, { $add: ['$sendCount', 1] }, 1] },
                    windowStart: { $cond: [{ $gt: ['$windowStart', windowCutoff] }, '$windowStart', now] },
                },
            }],
            { upsert: true }
        );
    } catch (err) {
        if (err.code !== 11000) throw err;
        const row = await PhoneOtp.findOne({ phone }).select('sentAt').lean();
        const coolingDown = row?.sentAt > new Date(now - RESEND_GAP_MS);
        throw new ApiError(429, coolingDown
            ? 'Please wait 30 seconds before asking for another code.'
            : 'Too many codes sent to this number. Please try again in an hour.');
    }

    try {
        await sendOtpSms(phone, otp);
    } catch (err) {
        // Let the customer retry at once. Only a clear rejection is taken off the hourly count:
        // after a timeout or an unknown reply the SMS may still have gone out.
        await PhoneOtp.updateOne({ phone, otpHash }, {
            $unset: { otpHash: 1, otpExpiry: 1, sentAt: 1 },
            ...(err.smsRejected ? { $inc: { sendCount: -1 } } : {}),
        });
        throw err;
    }
};

/** Throws unless the code is right. A right code works once. */
export const consumePhoneOtp = async (phone, otp) => {
    // Count the attempt before checking it, so parallel guesses can't exceed the limit.
    const row = await PhoneOtp.findOneAndUpdate(
        { phone, otpHash: { $exists: true }, otpExpiry: { $gt: new Date() }, attempts: { $lt: OTP_MAX_ATTEMPTS } },
        { $inc: { attempts: 1 } }
    ).lean();
    if (!row) throw new ApiError(400, 'This code has expired. Please request a new one.');
    if (!isValidOtpHash('phone', phone, otp, row.otpHash)) {
        throw new ApiError(400, 'That code is not correct. Please check it and try again.');
    }
    const used = await PhoneOtp.updateOne({ phone, otpHash: row.otpHash }, { $unset: { otpHash: 1, otpExpiry: 1 } });
    if (!used.modifiedCount) throw new ApiError(400, 'This code has already been used. Please request a new one.');
};
