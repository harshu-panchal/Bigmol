import { getSettings } from '../../../services/settings.service.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import Admin from '../../../models/Admin.model.js';
import { generateTokens } from '../../../utils/generateToken.js';
import { createNotification } from '../../../services/notification.service.js';
import { sendEmail } from '../../../services/email.service.js';
import { resetPasswordWithCode, sendPasswordResetCode } from '../../../services/passwordReset.service.js';
import { encryptField, BANK_SELECT, BANK_CHANGE_HOLD_HOURS, bankSummary } from '../../../utils/fieldCrypto.js';
import { validateTaxIds, taxIdsForStorage, readTaxIds, maskPan, documentsStatus } from '../../../utils/taxIds.js';
import { invalidateAccountStatusCache } from '../../../middlewares/authorize.js';

// What a seller sees of their own tax details: PAN masked, GSTIN in full.
const taxSummary = (vendor) => {
    const { pan, gstin } = readTaxIds(vendor);
    return { pan: maskPan(pan), hasPan: Boolean(pan), gstin, status: documentsStatus(vendor) };
};

// Profile responses never carry the stored (encrypted) PAN field.
const sellerView = (vendorDoc) => {
    const vendor = typeof vendorDoc?.toObject === 'function' ? vendorDoc.toObject() : { ...vendorDoc };
    const { documents, ...rest } = vendor;
    return { ...rest, taxDetails: taxSummary(vendor) };
};
import {
    decodeRefreshTokenOrThrow,
    persistRefreshSession,
    revokeMatchingRefreshSession,
    rotateRefreshSession,
} from '../../../services/refreshToken.service.js';

// POST /api/vendor/auth/register
export const register = asyncHandler(async (req, res) => {
    const { name, email, password, phone, storeName, storeDescription, address } = req.body;
    const tax = validateTaxIds({ pan: req.body.pan, gstin: req.body.gstin });

    const normalizedEmail = String(email || '').trim().toLowerCase();
    const existing = await Vendor.findOne({ email: normalizedEmail });
    if (existing) throw new ApiError(409, 'Email already registered.');

    const { general } = await getSettings();
    const vendor = await Vendor.create({
        name: String(name || '').trim(),
        email: normalizedEmail,
        password,
        phone: String(phone || '').trim(),
        storeName: String(storeName || '').trim(),
        storeDescription: String(storeDescription || '').trim(),
        address,
        documents: { pan: encryptField(tax.pan), gst: tax.gstin },
        // Admin → Settings → General decides whether new sellers wait for review.
        status: general.vendorApprovalRequired === false ? 'approved' : 'pending',
        commissionRate: Number(general.defaultCommissionRate ?? 10),
    });

    // Notify all active admins about a new vendor registration request.
    const admins = await Admin.find({ isActive: true }).select('_id');
    await Promise.all(
        admins.map((admin) =>
            createNotification({
                recipientId: admin._id,
                recipientType: 'admin',
                title: 'New Vendor Registration',
                message: vendor.status === 'approved'
                    ? `${vendor.storeName || vendor.name} has registered (auto-approved).`
                    : `${vendor.storeName || vendor.name} has registered and is awaiting review.`,
                type: 'system',
                data: {
                    vendorId: String(vendor._id),
                    vendorEmail: vendor.email,
                    status: vendor.status,
                },
            })
        )
    );

    res.status(201).json(new ApiResponse(201, { email: vendor.email }, vendor.status === 'approved' ? 'Account created. You can log in now.' : 'Registration submitted. You can log in once an admin approves it.'));
});

// POST /api/vendor/auth/forgot-password: texts a code to the registered mobile number
export const forgotPassword = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findOne({ email: req.body.email.trim().toLowerCase() });
    await sendPasswordResetCode(vendor);
    res.status(200).json(new ApiResponse(200, null, 'If the account exists, a code has been sent to its registered mobile number.'));
});

// POST /api/vendor/auth/reset-password
export const resetPassword = asyncHandler(async (req, res) => {
    const { email, otp, password } = req.body;
    const vendor = await Vendor.findOne({ email: email.trim().toLowerCase() });
    await resetPasswordWithCode(vendor, otp, password);
    invalidateAccountStatusCache('vendor', vendor._id);
    res.status(200).json(new ApiResponse(200, null, 'Password reset successful. Please login.'));
});

// POST /api/vendor/auth/login
export const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const vendor = await Vendor.findOne({ email: normalizedEmail }).select('+password');
    if (!vendor) throw new ApiError(401, 'Invalid credentials.');

    const isMatch = await vendor.comparePassword(password);
    if (!isMatch) throw new ApiError(401, 'Invalid credentials.');

    if (vendor.status === 'pending') throw new ApiError(403, 'Your account is pending admin approval.');
    if (vendor.status === 'suspended') throw new ApiError(403, `Your account has been suspended. Reason: ${vendor.suspensionReason || 'Contact support.'}`);
    if (vendor.status === 'rejected') throw new ApiError(403, 'Your vendor application was rejected.');

    const { accessToken, refreshToken } = generateTokens({ id: vendor._id, role: 'vendor', email: vendor.email });
    await persistRefreshSession(vendor, refreshToken);
    res.status(200).json(new ApiResponse(200, { accessToken, refreshToken, vendor: { id: vendor._id, name: vendor.name, storeName: vendor.storeName, email: vendor.email, storeLogo: vendor.storeLogo, deliveryMode: vendor.deliveryMode || 'shiprocket' } }, 'Login successful.'));
});

// POST /api/vendor/auth/refresh
export const refresh = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    const decoded = decodeRefreshTokenOrThrow(refreshToken);
    const vendor = await Vendor.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt status suspensionReason');

    if (!vendor) throw new ApiError(401, 'Invalid refresh token.');
    if (vendor.status === 'pending') throw new ApiError(403, 'Your account is pending admin approval.');
    if (vendor.status === 'suspended') throw new ApiError(403, `Your account has been suspended. Reason: ${vendor.suspensionReason || 'Contact support.'}`);
    if (vendor.status === 'rejected') throw new ApiError(403, 'Your vendor application was rejected.');

    const tokens = await rotateRefreshSession(
        vendor,
        { id: vendor._id, role: 'vendor', email: vendor.email },
        refreshToken
    );

    return res.status(200).json(new ApiResponse(200, tokens, 'Session refreshed successfully.'));
});

// POST /api/vendor/auth/logout
export const logout = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    if (refreshToken) {
        try {
            const decoded = decodeRefreshTokenOrThrow(refreshToken);
            const vendor = await Vendor.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt');
            if (vendor) {
                await revokeMatchingRefreshSession(vendor, refreshToken);
            }
        } catch {
            // Keep logout idempotent.
        }
    }

    return res.status(200).json(new ApiResponse(200, null, 'Logged out successfully.'));
});

// GET /api/vendor/auth/profile
export const getProfile = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.user.id).select('-password -otp -otpExpiry');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    res.status(200).json(new ApiResponse(200, sellerView(vendor), 'Profile fetched.'));
});

// GET /api/vendor/auth/tax-details
export const getTaxDetails = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.user.id).select('documents documentsVerifiedAt').lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    res.status(200).json(new ApiResponse(200, taxSummary(vendor), 'Tax details fetched.'));
});

// PUT /api/vendor/auth/tax-details { pan, gstin, currentPassword }
// Changing them means an admin has to check them again.
export const updateTaxDetails = asyncHandler(async (req, res) => {
    const { currentPassword } = req.body || {};
    if (!currentPassword) throw new ApiError(400, 'Enter your password to change your tax details.');
    const vendor = await Vendor.findById(req.user.id).select('+password documents documentsVerifiedAt');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    // 400, not 401: 401 makes the app log the seller out.
    if (!(await vendor.comparePassword(String(currentPassword)))) throw new ApiError(400, 'Incorrect password. Enter the password you use to log in to the seller panel.');

    const current = readTaxIds(vendor);
    // A blank PAN keeps the one on file (the seller only sees it masked).
    const tax = validateTaxIds({ pan: req.body.pan || current.pan, gstin: req.body.gstin });
    const changed = tax.pan !== current.pan || tax.gstin !== current.gstin;
    if (!changed) return res.status(200).json(new ApiResponse(200, taxSummary(vendor), 'Nothing changed.'));

    await Vendor.updateOne(
        { _id: vendor._id },
        { $set: taxIdsForStorage(tax), $unset: { documentsVerifiedAt: '', documentsVerifiedBy: '' } },
    );
    const fresh = await Vendor.findById(vendor._id).select('documents documentsVerifiedAt').lean();
    res.status(200).json(new ApiResponse(200, taxSummary(fresh), 'Tax details saved. The marketplace team will check them.'));
});

// PUT /api/vendor/auth/profile
export const updateProfile = asyncHandler(async (req, res) => {
    const allowed = [
        'name',
        'phone',
        'storeName',
        'storeDescription',
        'storeLogo',
        'address',
        'shippingEnabled',
        'deliveryMode',
        'freeShippingThreshold',
        'defaultShippingRate',
        'shippingMethods',
        'handlingTime',
    ];
    const updates = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    if ('deliveryMode' in updates && !['shiprocket', 'manual'].includes(updates.deliveryMode)) {
        throw new ApiError(400, 'Delivery mode must be shiprocket or manual.');
    }
    if ('name' in updates) {
        updates.name = String(updates.name || '').trim().replace(/\s+/g, ' ');
        if (updates.name.length < 2 || updates.name.length > 80) throw new ApiError(400, 'Enter your full name (2 to 80 characters).');
    }
    if ('phone' in updates) {
        updates.phone = String(updates.phone || '').replace(/[\s-]/g, '');
        if (!/^(\+91)?[6-9]\d{9}$/.test(updates.phone)) throw new ApiError(400, 'Enter a valid 10-digit Indian mobile number.');
    }
    if ('storeName' in updates) {
        updates.storeName = String(updates.storeName || '').trim();
        if (!updates.storeName) throw new ApiError(400, 'Store name is required.');
    }
    const vendor = await Vendor.findByIdAndUpdate(req.user.id, updates, { new: true, runValidators: true }).select('-password -otp -otpExpiry');
    res.status(200).json(new ApiResponse(200, sellerView(vendor), 'Profile updated.'));
});

// POST /api/vendor/auth/change-password { currentPassword, newPassword }
// Signs out every other device and returns fresh tokens for this one.
export const changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) throw new ApiError(400, 'Enter your current and new password.');
    if (String(newPassword).length < 8) throw new ApiError(400, 'New password must be at least 8 characters.');
    if (String(newPassword) === String(currentPassword)) throw new ApiError(400, 'New password must be different from the current one.');

    const vendor = await Vendor.findById(req.user.id).select('+password');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    // 400, not 401: 401 makes the app log the seller out.
    if (!(await vendor.comparePassword(String(currentPassword)))) throw new ApiError(400, 'Current password is incorrect.');

    vendor.password = String(newPassword);
    vendor.passwordChangedAt = new Date(Date.now() - 1000);
    await vendor.save();
    invalidateAccountStatusCache('vendor', vendor._id);

    // A new refresh session replaces the stored one, so other devices can't refresh any more.
    const { accessToken, refreshToken } = generateTokens({ id: vendor._id, role: 'vendor', email: vendor.email });
    await persistRefreshSession(vendor, refreshToken);

    createNotification({
        recipientId: vendor._id,
        recipientType: 'vendor',
        title: 'Password changed',
        message: 'Your password was changed and other devices were signed out. If this wasn\'t you, reset your password now and contact support.',
        type: 'system',
        data: { kind: 'password_change' },
    }).catch(() => {});
    sendEmail({
        to: vendor.email,
        subject: 'Your seller account password was changed',
        html: `<p>Hi ${vendor.name || vendor.storeName},</p>
<p>The password for your seller account was changed on ${new Date().toUTCString()}. All other devices were signed out.</p>
<p><strong>If you didn't do this</strong>, use "Forgot password" on the seller login page right away and contact support.</p>`,
    }).catch((err) => console.error('Password change email failed:', err.message));

    res.status(200).json(new ApiResponse(200, { accessToken, refreshToken, passwordChangedAt: vendor.passwordChangedAt }, 'Password changed.'));
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// POST /api/vendor/auth/change-email { currentPassword, newEmail }
// Switches the login email, signs out other devices, returns fresh tokens.
export const changeEmail = asyncHandler(async (req, res) => {
    const { currentPassword } = req.body || {};
    const newEmail = String(req.body?.newEmail || '').trim().toLowerCase();
    if (!currentPassword) throw new ApiError(400, 'Enter your password to change your login email.');
    if (!EMAIL_RE.test(newEmail) || newEmail.length > 254) throw new ApiError(400, 'Enter a valid email address.');

    const vendor = await Vendor.findById(req.user.id).select('+password');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    // 400, not 401: 401 makes the app log the seller out.
    if (!(await vendor.comparePassword(String(currentPassword)))) throw new ApiError(400, 'Incorrect password. Enter the password you use to log in to the seller panel.');
    if (newEmail === vendor.email) throw new ApiError(400, 'That is already your login email.');
    if (await Vendor.exists({ email: newEmail, _id: { $ne: vendor._id } })) {
        throw new ApiError(409, 'This email is already used by another seller account.');
    }

    const oldEmail = vendor.email;
    vendor.email = newEmail;
    try {
        await vendor.save({ validateBeforeSave: false });
    } catch (err) {
        if (err?.code === 11000) throw new ApiError(409, 'This email was just taken by another account.');
        throw err;
    }

    const { accessToken, refreshToken } = generateTokens({ id: vendor._id, role: 'vendor', email: newEmail });
    await persistRefreshSession(vendor, refreshToken);

    createNotification({
        recipientId: vendor._id,
        recipientType: 'vendor',
        title: 'Login email changed',
        message: `Your login email is now ${newEmail}. Other devices were signed out.`,
        type: 'system',
        data: { kind: 'email_change' },
    }).catch(() => {});
    sendEmail({
        to: oldEmail,
        subject: 'Your seller login email was changed',
        html: `<p>The login email for your seller account was changed from ${oldEmail} to ${newEmail} on ${new Date().toUTCString()}.</p>
<p><strong>If you didn't do this</strong>, contact marketplace support right away.</p>`,
    }).catch(() => {});

    res.status(200).json(new ApiResponse(200, { email: newEmail, accessToken, refreshToken }, 'Login email changed.'));
});

// GET /api/vendor/auth/bank-details — masked summary, never the full account number.
export const getBankDetails = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.user.id).select(BANK_SELECT).lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    res.status(200).json(new ApiResponse(200, bankSummary(vendor), 'Bank details fetched.'));
});

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_RE = /^\d{9,18}$/;
const NAME_RE = /^[a-zA-Z][a-zA-Z .'&-]{1,99}$/;

// PUT /api/vendor/auth/bank-details
// { currentPassword, bank: { accountName, accountNumber, confirmAccountNumber, ifscCode, bankName } }
// Replaces the whole bank account. Payouts go to the bank account only (no UPI).
export const updateBankDetails = asyncHandler(async (req, res) => {
    const { currentPassword, bank } = req.body || {};
    if (!bank) throw new ApiError(400, 'Nothing to update.');
    if (!currentPassword) throw new ApiError(400, 'Enter your password to change payout details.');

    const vendor = await Vendor.findById(req.user.id).select(`+password email storeName name ${BANK_SELECT}`);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    if (!(await vendor.comparePassword(String(currentPassword)))) throw new ApiError(400, 'Incorrect password. Enter the password you use to log in to the seller panel.'); // 400, not 401: 401 makes the app log the seller out

    const changed = [];
    const accountName = String(bank.accountName || '').trim().replace(/\s+/g, ' ');
    const bankName = String(bank.bankName || '').trim().replace(/\s+/g, ' ');
    const accountNumber = String(bank.accountNumber || '').replace(/\s+/g, '');
    const confirm = String(bank.confirmAccountNumber || '').replace(/\s+/g, '');
    const ifscCode = String(bank.ifscCode || '').trim().toUpperCase();

    if (!NAME_RE.test(accountName)) throw new ApiError(400, 'Enter the account holder name as on the bank account.');
    if (!ACCOUNT_RE.test(accountNumber)) throw new ApiError(400, 'Account number must be 9 to 18 digits.');
    if (accountNumber !== confirm) throw new ApiError(400, 'The two account numbers do not match.');
    if (!IFSC_RE.test(ifscCode)) throw new ApiError(400, 'Enter a valid 11-character IFSC code, e.g. HDFC0001234.');
    if (bankName.length < 2 || bankName.length > 100) throw new ApiError(400, 'Enter the bank name.');

    vendor.bankDetails = { accountName, bankName, ifscCode, accountNumber: encryptField(accountNumber) };
    changed.push('bank account');
    vendor.bankDetailsUpdatedAt = new Date();
    await vendor.save();

    // Tell the seller on every change, so a hijacked session can't switch payouts quietly.
    const summary = bankSummary(vendor.toObject());
    const what = changed.join(' and ');
    createNotification({
        recipientId: vendor._id,
        recipientType: 'vendor',
        title: 'Payout details changed',
        message: `Your ${what} was changed. Payouts are paused for ${BANK_CHANGE_HOLD_HOURS} hours. If this wasn't you, change your password and contact support now.`,
        type: 'system',
        data: { kind: 'bank_change' },
    }).catch(() => {});
    sendEmail({
        to: vendor.email,
        subject: 'Your payout details were changed',
        html: `<p>Hi ${vendor.name || vendor.storeName},</p>
<p>The ${what} on your seller account was changed on ${new Date().toUTCString()}.</p>
${summary.accountLast4 ? `<p>Payouts now go to ${summary.bankName} account ending ${summary.accountLast4}.</p>` : ''}
<p>For your safety, payouts are paused for ${BANK_CHANGE_HOLD_HOURS} hours.</p>
<p><strong>If you didn't make this change</strong>, reset your password right away and contact support.</p>`,
    }).catch((err) => console.error('Bank change email failed:', err.message));

    res.status(200).json(new ApiResponse(200, summary, 'Payout details updated.'));
});
