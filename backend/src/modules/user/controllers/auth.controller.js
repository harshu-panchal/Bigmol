import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import User from '../../../models/User.model.js';
import { generateTokens } from '../../../utils/generateToken.js';
import { sendOTP, generateOtpCode, hashOtp, isValidOtpHash, OTP_MAX_ATTEMPTS } from '../../../services/otp.service.js';
import { sendEmail } from '../../../services/email.service.js';
import {
    uploadLocalFileToCloudinaryAndCleanup,
    deleteFromCloudinary,
    cleanupLocalFiles,
} from '../../../services/upload.service.js';
import {
    decodeRefreshTokenOrThrow,
    persistRefreshSession,
    revokeMatchingRefreshSession,
    rotateRefreshSession,
} from '../../../services/refreshToken.service.js';

const extractCloudinaryPublicId = (url = '') => {
    const raw = String(url || '').trim();
    if (!raw || !raw.includes('/upload/')) return null;
    try {
        const afterUpload = raw.split('/upload/')[1] || '';
        const withoutTransform = afterUpload.includes('/') ? afterUpload.substring(afterUpload.indexOf('/') + 1) : afterUpload;
        const cleaned = withoutTransform.replace(/^v\d+\//, '');
        const withoutExtension = cleaned.replace(/\.[^/.]+$/, '');
        return withoutExtension || null;
    } catch {
        return null;
    }
};

// POST /api/user/auth/register
export const register = asyncHandler(async (req, res) => {
    const { name, email, password, phone } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedPhone = String(phone || '').replace(/\D/g, '').slice(-10);

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) throw new ApiError(409, 'Email already registered.');

    const user = await User.create({
        name: String(name || '').trim(),
        email: normalizedEmail,
        password,
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
    });
    await sendOTP(user, 'email_verification');

    res.status(201).json(new ApiResponse(201, { email: user.email }, 'Registration successful. Please verify your email.'));
});

// POST /api/user/auth/verify-otp
export const verifyOTP = asyncHandler(async (req, res) => {
    const { email, otp } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+otp +otpExpiry +otpAttempts');
    if (!user || !user.otp || !user.otpExpiry) {
        throw new ApiError(400, 'Invalid or expired OTP.');
    }
    if (user.otpExpiry < new Date()) {
        throw new ApiError(400, 'OTP has expired. Please request a new one.');
    }
    if ((user.otpAttempts || 0) >= OTP_MAX_ATTEMPTS) {
        user.otp = undefined;
        user.otpExpiry = undefined;
        await user.save({ validateBeforeSave: false });
        throw new ApiError(429, 'Too many failed OTP attempts. Please request a new OTP.');
    }
    if (!isValidOtpHash('verify', user._id, otp, user.otp)) {
        user.otpAttempts = (user.otpAttempts || 0) + 1;
        if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
            user.otp = undefined;
            user.otpExpiry = undefined;
        }
        await user.save({ validateBeforeSave: false });
        throw new ApiError(400, 'Invalid or expired OTP.');
    }

    user.isVerified = true;
    user.otp = undefined;
    user.otpExpiry = undefined;
    user.otpAttempts = 0;
    await user.save();

    const { accessToken, refreshToken } = generateTokens({ id: user._id, role: 'customer', email: user.email });
    await persistRefreshSession(user, refreshToken);
    res.status(200).json(new ApiResponse(200, { accessToken, refreshToken, user: { id: user._id, name: user.name, email: user.email } }, 'Email verified successfully.'));
});

// POST /api/user/auth/login
export const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!user) throw new ApiError(401, 'Invalid email or password.');

    const isMatch = await user.comparePassword(password);
    if (!isMatch) throw new ApiError(401, 'Invalid email or password.');

    if (!user.isActive) throw new ApiError(403, 'Your account has been deactivated.');
    if (!user.isVerified) {
        await sendOTP(user, 'email_verification');
        throw new ApiError(403, 'Email not verified. A new OTP has been sent to your email.');
    }

    const { accessToken, refreshToken } = generateTokens({ id: user._id, role: 'customer', email: user.email });
    await persistRefreshSession(user, refreshToken);
    res.status(200).json(new ApiResponse(200, { accessToken, refreshToken, user: { id: user._id, name: user.name, email: user.email, avatar: user.avatar } }, 'Login successful.'));
});

// POST /api/user/auth/refresh
export const refresh = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    const decoded = decodeRefreshTokenOrThrow(refreshToken);
    const user = await User.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt isActive isVerified');

    if (!user) throw new ApiError(401, 'Invalid refresh token.');
    if (!user.isActive) throw new ApiError(403, 'Your account has been deactivated.');
    if (!user.isVerified) throw new ApiError(403, 'Please verify your email first.');

    const tokens = await rotateRefreshSession(
        user,
        { id: user._id, role: 'customer', email: user.email },
        refreshToken
    );

    return res.status(200).json(
        new ApiResponse(200, tokens, 'Session refreshed successfully.')
    );
});

// POST /api/user/auth/logout
export const logout = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    if (refreshToken) {
        try {
            const decoded = decodeRefreshTokenOrThrow(refreshToken);
            const user = await User.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt');
            if (user) {
                await revokeMatchingRefreshSession(user, refreshToken);
            }
        } catch {
            // Keep logout idempotent.
        }
    }
    return res.status(200).json(new ApiResponse(200, null, 'Logged out successfully.'));
});

// POST /api/user/auth/resend-otp
export const resendOTP = asyncHandler(async (req, res) => {
    const { email } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (user && !user.isVerified) {
        await sendOTP(user, 'email_verification');
    }
    res.status(200).json(new ApiResponse(200, null, 'If the account is eligible, an OTP has been sent.'));
});

// POST /api/user/auth/forgot-password
export const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+resetOtp +resetOtpExpiry +resetOtpVerified +resetOtpAttempts');

    // Generic response to avoid account enumeration.
    if (!user || !user.isVerified || !user.isActive) {
        return res.status(200).json(new ApiResponse(200, null, 'If the email exists, a reset OTP has been sent.'));
    }

    const otp = generateOtpCode();
    user.resetOtp = hashOtp('reset', user._id, otp);
    user.resetOtpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    user.resetOtpVerified = false;
    user.resetOtpAttempts = 0;
    await user.save({ validateBeforeSave: false });

    try {
        await sendEmail({
            to: user.email,
            subject: 'Password reset OTP',
            text: `Your password reset OTP is ${otp}. It expires in 10 minutes.`,
            html: `<p>Your password reset OTP is <strong>${otp}</strong>. It expires in 10 minutes.</p>`,
        });
    } catch (err) {
        console.warn(`[User Forgot Password] Email send failed for ${user.email}: ${err.message}`);
        if (process.env.NODE_ENV !== 'production') {
            console.log(`[User Forgot Password] Reset OTP generated for ${user.email}`);
        }
    }

    return res.status(200).json(new ApiResponse(200, null, 'If the email exists, a reset OTP has been sent.'));
});

// POST /api/user/auth/verify-reset-otp
export const verifyResetOTP = asyncHandler(async (req, res) => {
    const { email, otp } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+resetOtp +resetOtpExpiry +resetOtpVerified +resetOtpAttempts');
    if (!user || !user.resetOtp || !user.resetOtpExpiry) {
        throw new ApiError(400, 'Invalid or expired reset OTP.');
    }
    if (user.resetOtpExpiry < new Date()) throw new ApiError(400, 'Reset OTP has expired.');
    if ((user.resetOtpAttempts || 0) >= OTP_MAX_ATTEMPTS) {
        user.resetOtp = undefined;
        user.resetOtpExpiry = undefined;
        user.resetOtpVerified = false;
        await user.save({ validateBeforeSave: false });
        throw new ApiError(429, 'Too many failed OTP attempts. Please request a new reset OTP.');
    }
    if (!isValidOtpHash('reset', user._id, otp, user.resetOtp)) {
        user.resetOtpAttempts = (user.resetOtpAttempts || 0) + 1;
        if (user.resetOtpAttempts >= OTP_MAX_ATTEMPTS) {
            user.resetOtp = undefined;
            user.resetOtpExpiry = undefined;
        }
        await user.save({ validateBeforeSave: false });
        throw new ApiError(400, 'Invalid or expired reset OTP.');
    }

    user.resetOtpVerified = true;
    user.resetOtpAttempts = 0;
    await user.save({ validateBeforeSave: false });

    return res.status(200).json(new ApiResponse(200, null, 'Reset OTP verified.'));
});

// POST /api/user/auth/reset-password
export const resetPassword = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+password +resetOtp +resetOtpExpiry +resetOtpVerified +resetOtpAttempts');
    if (!user || !user.resetOtpVerified || !user.resetOtp || !user.resetOtpExpiry) {
        throw new ApiError(400, 'Invalid or unverified password reset request.');
    }
    if (user.resetOtpExpiry < new Date()) throw new ApiError(400, 'Reset OTP has expired.');

    user.password = password;
    user.passwordChangedAt = new Date(Date.now() - 1000);
    user.resetOtp = undefined;
    user.resetOtpExpiry = undefined;
    user.resetOtpVerified = false;
    user.resetOtpAttempts = 0;
    user.refreshTokenHash = undefined;
    user.refreshTokenExpiresAt = undefined;
    await user.save();

    return res.status(200).json(new ApiResponse(200, null, 'Password reset successful. Please login.'));
});

// GET /api/user/auth/profile
export const getProfile = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user) throw new ApiError(404, 'User not found.');
    res.status(200).json(new ApiResponse(200, user, 'Profile fetched.'));
});

// PUT /api/user/auth/profile
export const updateProfile = asyncHandler(async (req, res) => {
    const { name, phone } = req.body;
    const normalizedName = String(name || '').trim();
    const normalizedPhone = String(phone || '').replace(/\D/g, '').slice(-10);

    const updatePayload = {
        name: normalizedName,
        phone: normalizedPhone || undefined,
    };

    const user = await User.findByIdAndUpdate(
        req.user.id,
        updatePayload,
        { new: true, runValidators: true }
    );
    if (!user) throw new ApiError(404, 'User not found.');
    res.status(200).json(new ApiResponse(200, user, 'Profile updated.'));
});

// POST /api/user/auth/change-password
export const changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
        throw new ApiError(400, 'Current password and new password are required.');
    }

    const user = await User.findById(req.user.id).select('+password');
    if (!user) throw new ApiError(404, 'User not found.');

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) throw new ApiError(400, 'Current password is incorrect.');
    if (String(currentPassword) === String(newPassword)) {
        throw new ApiError(400, 'New password must be different from current password.');
    }
    if (String(newPassword).length < 6) {
        throw new ApiError(400, 'New password must be at least 6 characters.');
    }

    user.password = newPassword;
    user.refreshTokenHash = undefined;
    user.refreshTokenExpiresAt = undefined;
    await user.save();

    res.status(200).json(new ApiResponse(200, null, 'Password changed successfully.'));
});

// POST /api/user/auth/profile/avatar
export const uploadProfileAvatar = asyncHandler(async (req, res) => {
    if (!req.file?.path) {
        throw new ApiError(400, 'Avatar image file is required.');
    }

    let uploaded = null;
    try {
        uploaded = await uploadLocalFileToCloudinaryAndCleanup(
            req.file.path,
            'users/avatars'
        );

        const existingUser = await User.findById(req.user.id).select('avatar');
        if (!existingUser) throw new ApiError(404, 'User not found.');
        const previousAvatar = String(existingUser.avatar || '').trim();

        const user = await User.findByIdAndUpdate(
            req.user.id,
            { avatar: uploaded.url },
            { new: true, runValidators: true }
        );
        if (!user) throw new ApiError(404, 'User not found.');

        const previousPublicId = extractCloudinaryPublicId(previousAvatar);
        if (previousPublicId && previousPublicId !== uploaded.publicId) {
            await deleteFromCloudinary(previousPublicId).catch(() => null);
        }

        return res.status(200).json(
            new ApiResponse(
                200,
                { user, avatar: uploaded.url, publicId: uploaded.publicId },
                'Profile picture updated successfully.'
            )
        );
    } catch (error) {
        if (!uploaded) {
            await cleanupLocalFiles([req.file?.path]);
        }
        if (uploaded?.publicId) {
            await deleteFromCloudinary(uploaded.publicId).catch(() => null);
        }
        throw error;
    }
});
