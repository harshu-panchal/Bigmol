import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import User, { ensureUserIndexes } from '../../../models/User.model.js';
import { generateTokens } from '../../../utils/generateToken.js';
import { consumePhoneOtp, sendPhoneOtp } from '../../../services/phoneOtp.service.js';
import { resetPasswordWithCode, sendPasswordResetCode } from '../../../services/passwordReset.service.js';
import {
    optimizeLocalFileToMediaAndCleanup,
    deleteStoredAsset,
    cleanupLocalFiles,
} from '../../../services/upload.service.js';
import {
    decodeRefreshTokenOrThrow,
    persistRefreshSession,
    revokeMatchingRefreshSession,
    rotateRefreshSession,
} from '../../../services/refreshToken.service.js';
import { invalidateAccountStatusCache } from '../../../middlewares/authorize.js';

const openSession = async (user) => {
    const { accessToken, refreshToken } = generateTokens({
        id: user._id,
        role: 'customer',
        ...(user.email ? { email: user.email } : {}),
    });
    await persistRefreshSession(user, refreshToken);
    return {
        accessToken,
        refreshToken,
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            avatar: user.avatar,
            hasPassword: Boolean(user.password),
        },
    };
};

// Older accounts can share a number: prefer the confirmed one, then the one with a verified email.
const findByPhone = (phone) =>
    User.findOne({ phone }).sort({ isPhoneVerified: -1, isVerified: -1, createdAt: 1 }).select('+password');

const assertCanUsePhone = async ({ mode, phone }) => {
    const user = await findByPhone(phone);
    if (mode === 'login') {
        if (!user) throw new ApiError(404, 'No account found with this mobile number. Please create one.');
        if (!user.isActive) throw new ApiError(403, 'Your account has been deactivated.');
        return user;
    }
    if (user) throw new ApiError(409, 'This mobile number already has an account. Please log in.');
    return null;
};

// POST /api/user/auth/phone/send-otp
export const sendPhoneCode = asyncHandler(async (req, res) => {
    await assertCanUsePhone(req.body);
    await sendPhoneOtp(req.body.phone);
    res.status(200).json(new ApiResponse(200, null, 'A 6-digit code has been sent to your mobile number.'));
});

// POST /api/user/auth/phone/verify-otp
export const verifyPhoneCode = asyncHandler(async (req, res) => {
    const { mode, phone, otp, name } = req.body;
    await consumePhoneOtp(phone, otp);

    let user = await assertCanUsePhone(req.body);
    if (!user) {
        await ensureUserIndexes();
        user = await User.create({ name, phone, isPhoneVerified: true });
    } else if (!user.isPhoneVerified) {
        user.isPhoneVerified = true; // saved with the session below
        invalidateAccountStatusCache('customer', user._id);
    }

    const session = await openSession(user);
    const created = mode === 'register';
    res.status(created ? 201 : 200).json(
        new ApiResponse(created ? 201 : 200, session, created ? 'Account created.' : 'Login successful.')
    );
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

    res.status(200).json(new ApiResponse(200, await openSession(user), 'Login successful.'));
});

// POST /api/user/auth/refresh
export const refresh = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    const decoded = decodeRefreshTokenOrThrow(refreshToken);
    const user = await User.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt');

    if (!user) throw new ApiError(401, 'Invalid refresh token.');
    if (!user.isActive) throw new ApiError(403, 'Your account has been deactivated.');

    const tokens = await rotateRefreshSession(
        user,
        { id: user._id, role: 'customer', ...(user.email ? { email: user.email } : {}) },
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

// POST /api/user/auth/forgot-password: texts a code to the registered mobile number
export const forgotPassword = asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.body.email.trim().toLowerCase() });
    await sendPasswordResetCode(user?.isActive ? user : null);
    res.status(200).json(new ApiResponse(200, null, 'If the account exists, a code has been sent to its registered mobile number.'));
});

// POST /api/user/auth/reset-password
export const resetPassword = asyncHandler(async (req, res) => {
    const { email, otp, password } = req.body;
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    await resetPasswordWithCode(user?.isActive ? user : null, otp, password);
    invalidateAccountStatusCache('customer', user._id);
    res.status(200).json(new ApiResponse(200, null, 'Password reset successful. Please login.'));
});

// GET /api/user/auth/profile
export const getProfile = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id).lean();
    if (!user) throw new ApiError(404, 'User not found.');
    res.status(200).json(new ApiResponse(200, user, 'Profile fetched.'));
});

// PUT /api/user/auth/profile
export const updateProfile = asyncHandler(async (req, res) => {
    const { name, phone } = req.body;
    const normalizedName = String(name || '').trim();
    const normalizedPhone = String(phone || '').replace(/\D/g, '').slice(-10);

    const current = await User.findById(req.user.id).select('phone');
    if (!current) throw new ApiError(404, 'User not found.');
    // A registered mobile number is locked; it can only be added when the account has none.
    if (current.phone && normalizedPhone && normalizedPhone !== current.phone) {
        throw new ApiError(400, 'Your registered mobile number cannot be changed.');
    }

    const updatePayload = { name: normalizedName };
    if (!current.phone && normalizedPhone) updatePayload.phone = normalizedPhone;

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
    invalidateAccountStatusCache('customer', user._id);

    res.status(200).json(new ApiResponse(200, null, 'Password changed successfully.'));
});

// POST /api/user/auth/profile/avatar
export const uploadProfileAvatar = asyncHandler(async (req, res) => {
    if (!req.file?.path) {
        throw new ApiError(400, 'Avatar image file is required.');
    }

    let uploaded = null;
    try {
        uploaded = await optimizeLocalFileToMediaAndCleanup(
            req.file.path,
            'users/avatars',
            { maxWidth: 512, maxHeight: 512, quality: 82 }
        );

        const existingUser = await User.findById(req.user.id).select('avatar').lean();
        if (!existingUser) throw new ApiError(404, 'User not found.');
        const previousAvatar = String(existingUser.avatar || '').trim();

        const user = await User.findByIdAndUpdate(
            req.user.id,
            { avatar: uploaded.url },
            { new: true, runValidators: true }
        );
        if (!user) throw new ApiError(404, 'User not found.');

        if (previousAvatar && previousAvatar !== uploaded.url) {
            await deleteStoredAsset({ url: previousAvatar }).catch(() => null);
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
        } else {
            await deleteStoredAsset(uploaded).catch(() => null);
        }
        throw error;
    }
});
