import path from 'path';
import { fileURLToPath } from 'url';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import Admin from '../../../models/Admin.model.js';
import { generateTokens } from '../../../utils/generateToken.js';
import { createNotification } from '../../../services/notification.service.js';
import { resetPasswordWithCode, sendPasswordResetCode } from '../../../services/passwordReset.service.js';
import { cleanupLocalFiles } from '../../../services/upload.service.js';
import {
    decodeRefreshTokenOrThrow,
    persistRefreshSession,
    revokeMatchingRefreshSession,
    rotateRefreshSession,
} from '../../../services/refreshToken.service.js';
import { invalidateAccountStatusCache } from '../../../middlewares/authorize.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../../../../');

const getUploadedPath = (file) => {
    if (!file?.filename) return '';
    return `/uploads/delivery-docs/${file.filename}`;
};

// POST /api/delivery/auth/register
export const register = asyncHandler(async (req, res) => {
    const { name, email, password, phone, address, vehicleType, vehicleNumber } = req.body;

    const drivingLicenseFile = req.files?.drivingLicense?.[0];
    const aadharCardFile = req.files?.aadharCard?.[0];

    if (!drivingLicenseFile || !aadharCardFile) {
        throw new ApiError(400, 'Driving license and Aadhar card are required.');
    }

    const normalizedEmail = String(email || '').trim().toLowerCase();
    let deliveryBoy = null;

    try {
        const existing = await DeliveryBoy.findOne({ email: normalizedEmail });
        if (existing) throw new ApiError(409, 'Email already registered.');

        deliveryBoy = await DeliveryBoy.create({
            name: String(name || '').trim(),
            email: normalizedEmail,
            password,
            phone: String(phone || '').trim(),
            address: String(address || '').trim(),
            vehicleType: String(vehicleType || '').trim(),
            vehicleNumber: String(vehicleNumber || '').trim(),
            documents: {
                drivingLicense: getUploadedPath(drivingLicenseFile),
                aadharCard: getUploadedPath(aadharCardFile),
            },
            applicationStatus: 'pending',
            isActive: false,
            isAvailable: false,
            status: 'offline',
        });

        const admins = await Admin.find({ isActive: true }).select('_id');
        await Promise.all(
            admins.map((admin) =>
                createNotification({
                    recipientId: admin._id,
                    recipientType: 'admin',
                    title: 'New Delivery Registration',
                    message: `${deliveryBoy.name} has registered as delivery partner and is awaiting approval.`,
                    type: 'system',
                    data: {
                        deliveryBoyId: String(deliveryBoy._id),
                        deliveryEmail: deliveryBoy.email,
                        applicationStatus: deliveryBoy.applicationStatus,
                    },
                })
            )
        );

        res.status(201).json(
            new ApiResponse(201, { email: deliveryBoy.email }, 'Registration submitted. Awaiting admin approval.')
        );
    } catch (error) {
        const shouldCleanupLocalDocs = !deliveryBoy;
        if (shouldCleanupLocalDocs) {
            await cleanupLocalFiles([
                drivingLicenseFile?.path,
                aadharCardFile?.path,
            ]);
        }
        throw error;
    }
});

// POST /api/delivery/auth/forgot-password: texts a code to the registered mobile number
export const forgotPassword = asyncHandler(async (req, res) => {
    const deliveryBoy = await DeliveryBoy.findOne({ email: req.body.email.trim().toLowerCase() });
    await sendPasswordResetCode(deliveryBoy);
    res.status(200).json(new ApiResponse(200, null, 'If the account exists, a code has been sent to its registered mobile number.'));
});

// POST /api/delivery/auth/reset-password
export const resetPassword = asyncHandler(async (req, res) => {
    const { email, otp, password } = req.body;
    const deliveryBoy = await DeliveryBoy.findOne({ email: email.trim().toLowerCase() });
    await resetPasswordWithCode(deliveryBoy, otp, password);
    invalidateAccountStatusCache('delivery', deliveryBoy._id);
    res.status(200).json(new ApiResponse(200, null, 'Password reset successful. Please login.'));
});

// POST /api/delivery/auth/login
export const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const deliveryBoy = await DeliveryBoy.findOne({ email: normalizedEmail }).select('+password');
    if (!deliveryBoy) throw new ApiError(401, 'Invalid credentials.');

    const isMatch = await deliveryBoy.comparePassword(password);
    if (!isMatch) throw new ApiError(401, 'Invalid credentials.');

    if (deliveryBoy.applicationStatus === 'pending') {
        throw new ApiError(403, 'Your account is pending admin approval.');
    }
    if (deliveryBoy.applicationStatus === 'rejected') {
        throw new ApiError(
            403,
            `Your delivery application was rejected${deliveryBoy.rejectionReason ? `: ${deliveryBoy.rejectionReason}` : '.'}`
        );
    }
    if (!deliveryBoy.isActive) throw new ApiError(403, 'Account is deactivated. Contact admin.');

    const { accessToken, refreshToken } = generateTokens({ id: deliveryBoy._id, role: 'delivery', email: deliveryBoy.email });
    await persistRefreshSession(deliveryBoy, refreshToken);
    res.status(200).json(new ApiResponse(200, {
        accessToken,
        refreshToken,
        deliveryBoy: {
            id: deliveryBoy._id,
            name: deliveryBoy.name,
            email: deliveryBoy.email,
            phone: deliveryBoy.phone,
            isAvailable: deliveryBoy.isAvailable,
            status: deliveryBoy.status || (deliveryBoy.isAvailable ? 'available' : 'offline'),
        }
    }, 'Login successful.'));
});

// POST /api/delivery/auth/refresh
export const refresh = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    const decoded = decodeRefreshTokenOrThrow(refreshToken);
    const deliveryBoy = await DeliveryBoy.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt applicationStatus rejectionReason isActive');

    if (!deliveryBoy) throw new ApiError(401, 'Invalid refresh token.');
    if (deliveryBoy.applicationStatus === 'pending') {
        throw new ApiError(403, 'Your account is pending admin approval.');
    }
    if (deliveryBoy.applicationStatus === 'rejected') {
        throw new ApiError(
            403,
            `Your delivery application was rejected${deliveryBoy.rejectionReason ? `: ${deliveryBoy.rejectionReason}` : '.'}`
        );
    }
    if (!deliveryBoy.isActive) throw new ApiError(403, 'Account is deactivated. Contact admin.');

    const tokens = await rotateRefreshSession(
        deliveryBoy,
        { id: deliveryBoy._id, role: 'delivery', email: deliveryBoy.email },
        refreshToken
    );

    return res.status(200).json(new ApiResponse(200, tokens, 'Session refreshed successfully.'));
});

// POST /api/delivery/auth/logout
export const logout = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    if (refreshToken) {
        try {
            const decoded = decodeRefreshTokenOrThrow(refreshToken);
            const deliveryBoy = await DeliveryBoy.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt');
            if (deliveryBoy) {
                await revokeMatchingRefreshSession(deliveryBoy, refreshToken);
            }
        } catch {
            // Keep logout idempotent.
        }
    }

    return res.status(200).json(new ApiResponse(200, null, 'Logged out successfully.'));
});

// GET /api/delivery/auth/profile
export const getProfile = asyncHandler(async (req, res) => {
    const deliveryBoy = await DeliveryBoy.findById(req.user.id).lean();
    if (!deliveryBoy) throw new ApiError(404, 'Delivery boy not found.');
    res.status(200).json(new ApiResponse(200, deliveryBoy, 'Profile fetched.'));
});

// PUT /api/delivery/auth/profile
export const updateProfile = asyncHandler(async (req, res) => {
    const { name, phone, email, address, vehicleType, vehicleNumber, currentLocation, isAvailable, status } = req.body;
    const update = {};

    if (typeof name === 'string') {
        const trimmedName = name.trim();
        if (!trimmedName) throw new ApiError(400, 'Name is required.');
        update.name = trimmedName;
    }

    if (typeof phone === 'string') {
        const trimmedPhone = phone.trim();
        if (!trimmedPhone) throw new ApiError(400, 'Phone is required.');
        update.phone = trimmedPhone;
    }

    if (typeof email === 'string') {
        const normalizedEmail = email.trim().toLowerCase();
        if (!normalizedEmail) throw new ApiError(400, 'Email is required.');
        const existingEmail = await DeliveryBoy.findOne({
            email: normalizedEmail,
            _id: { $ne: req.user.id },
        });
        if (existingEmail) throw new ApiError(409, 'Email is already in use.');
        update.email = normalizedEmail;
    }

    if (typeof address === 'string') update.address = address.trim();
    if (typeof vehicleType === 'string') update.vehicleType = vehicleType.trim();
    if (typeof vehicleNumber === 'string') update.vehicleNumber = vehicleNumber.trim();
    if (typeof currentLocation === 'object' && currentLocation !== null) update.currentLocation = currentLocation;

    if (typeof status === 'string') {
        const normalized = status.toLowerCase();
        const allowed = ['available', 'busy', 'offline'];
        if (!allowed.includes(normalized)) {
            throw new ApiError(400, `Status must be one of: ${allowed.join(', ')}`);
        }
        update.status = normalized;
        update.isAvailable = normalized !== 'offline';
    } else if (typeof isAvailable === 'boolean') {
        update.isAvailable = isAvailable;
        update.status = isAvailable ? 'available' : 'offline';
    }

    const deliveryBoy = await DeliveryBoy.findByIdAndUpdate(
        req.user.id,
        update,
        { new: true, runValidators: true }
    );
    if (!deliveryBoy) throw new ApiError(404, 'Delivery boy not found.');
    res.status(200).json(new ApiResponse(200, deliveryBoy, 'Profile updated.'));
});

// PATCH /api/delivery/auth/location
export const updateLocation = asyncHandler(async (req, res) => {
    const { lat, lng } = req.body;

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new ApiError(400, 'Latitude and longitude must be valid numbers.');
    }

    const deliveryBoy = await DeliveryBoy.findByIdAndUpdate(
        req.user.id,
        { currentLocation: { lat, lng } },
        { new: true }
    ).select('currentLocation updatedAt');

    if (!deliveryBoy) throw new ApiError(404, 'Delivery boy not found.');

    res.status(200).json(new ApiResponse(200, deliveryBoy, 'Location updated.'));
});

// POST /api/delivery/auth/avatar
export const updateAvatar = asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Avatar image is required.');

    const deliveryBoy = await DeliveryBoy.findById(req.user.id).select('+avatar');
    if (!deliveryBoy) throw new ApiError(404, 'Delivery boy not found.');

    const oldAvatar = deliveryBoy.avatar;
    const avatarPath = `/uploads/delivery-avatars/${req.file.filename}`;
    deliveryBoy.avatar = avatarPath;
    await deliveryBoy.save();

    if (oldAvatar && oldAvatar.startsWith('/uploads/') && oldAvatar !== avatarPath) {
        const oldResolved = path.resolve(BACKEND_ROOT, oldAvatar.replace(/^\/+/, ''));
        const newResolved = path.resolve(req.file.path);
        if (oldResolved !== newResolved) {
            await cleanupLocalFiles([oldResolved]);
        }
    }

    res.status(200).json(new ApiResponse(200, { avatar: avatarPath }, 'Avatar updated.'));
});
