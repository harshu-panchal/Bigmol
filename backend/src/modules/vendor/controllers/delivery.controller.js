import mongoose from 'mongoose';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import Order from '../../../models/Order.model.js';
import ApiError from '../../../utils/ApiError.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import { sendEmail } from '../../../services/email.service.js';
import {
    recordHistory,
    isCodOrder,
    isGroupCashSettled,
    computeVendorCodAmounts,
} from '../../../services/orderLifecycle.service.js';
import { emitOrderRealtime } from '../../../services/realtime.service.js';
import { invalidateAccountStatusCache } from '../../../middlewares/authorize.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { cleanupLocalFiles } from '../../../services/upload.service.js';

const DELIVERY_DOCS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../uploads/delivery-docs');
const docPath = (file) => (file?.filename ? `/uploads/delivery-docs/${file.filename}` : '');
const docFile = (stored) => (stored && stored.startsWith('/uploads/delivery-docs/') ? path.join(DELIVERY_DOCS_DIR, path.basename(stored)) : '');
const uploadedDocs = (req) => ({
    drivingLicense: req.files?.drivingLicense?.[0],
    aadharCard: req.files?.aadharCard?.[0],
});

const ACTIVE_STATUSES = ['pending', 'processing', 'shipped'];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toVendorRider = (boy, stats = {}) => {
    const { password, fcmTokens, resetOtp, resetOtpExpiry, resetOtpVerified, refreshTokenHash, refreshTokenExpiresAt, documents, ...rest } = boy;
    return {
        ...rest,
        id: boy._id,
        documents: {
            drivingLicense: Boolean(documents?.drivingLicense),
            aadharCard: Boolean(documents?.aadharCard),
        },
        status: boy.isActive ? 'active' : 'inactive',
        onlineStatus: boy.status || (boy.isAvailable === false ? 'offline' : 'available'),
        stats: {
            totalDeliveries: stats.totalDeliveries || 0,
            pendingDeliveries: stats.pendingDeliveries || 0,
            cashInHand: r2(stats.cashInHand),
        },
    };
};

const statsForVendorRiders = async (ids, vendorId) => {
    const map = new Map();
    if (!ids.length) return map;
    const idSet = new Set(ids.map(String));
    const orders = await Order.find({
        isDeleted: { $ne: true },
        $or: [
            { deliveryBoyId: { $in: ids } },
            { vendorItems: { $elemMatch: { vendorId, deliveryBoyId: { $in: ids } } } },
        ],
    }).select('status paymentMethod isCashSettled total subtotal discount shipping codCharge tax deliveryBoyId vendorItems').lean();

    for (const order of orders) {
        const group = (order.vendorItems || []).find((g) => String(g.vendorId) === String(vendorId));
        const riderId = String(group?.deliveryBoyId || order.deliveryBoyId || '');
        if (!idSet.has(riderId)) continue;
        const partStatus = String(group?.status || order.status || 'pending');
        const entry = map.get(riderId) || { totalDeliveries: 0, pendingDeliveries: 0, cashInHand: 0 };
        if (partStatus === 'delivered') {
            entry.totalDeliveries += 1;
            const settled = group ? isGroupCashSettled(order, group) : Boolean(order.isCashSettled);
            if (isCodOrder(order) && !settled) {
                const vendorAmounts = group ? computeVendorCodAmounts(order) : null;
                const amount = group
                    ? Number(vendorAmounts?.get(String(vendorId)) || 0)
                    : Number(order.total || 0);
                entry.cashInHand = r2(entry.cashInHand + amount);
            }
        } else if (ACTIVE_STATUSES.includes(partStatus)) {
            entry.pendingDeliveries += 1;
        }
        map.set(riderId, entry);
    }
    return map;
};

/**
 * Shared helper to create a vendor-owned delivery boy (used both from CRUD and inline dispatch).
 */
export const createRiderForVendor = async (vendorId, payload) => {
    const email = String(payload.email || '').trim().toLowerCase();
    const phone = String(payload.phone || '').trim();
    const existed = await DeliveryBoy.findOne({ $or: [{ email }, { phone }] }).select('email phone').lean();
    if (existed) {
        throw new ApiError(409, existed.email === email ? 'A delivery partner with this email already exists.' : 'A delivery partner with this phone already exists.');
    }

    const boy = await DeliveryBoy.create({
        name: String(payload.name || '').trim(),
        email,
        password: payload.password,
        phone,
        address: String(payload.address || '').trim(),
        vehicleType: String(payload.vehicleType || 'Bike').trim(),
        vehicleNumber: String(payload.vehicleNumber || '').trim(),
        vendorId,
        createdByRole: 'vendor',
        documents: payload.documents || {},
        applicationStatus: 'approved',
        isActive: typeof payload.isActive === 'boolean' ? payload.isActive : true,
        isAvailable: typeof payload.isActive === 'boolean' ? payload.isActive : true,
        status: typeof payload.isActive === 'boolean' && !payload.isActive ? 'offline' : 'available',
    });

    sendEmail({
        to: boy.email,
        subject: 'Your delivery partner account is ready',
        text: `Hi ${boy.name}, your delivery partner account has been created. Log in to the delivery portal with ${boy.email}.`,
        html: `<p>Hi ${boy.name},</p><p>Your delivery partner account has been created.</p><p>Log in to the delivery portal with <strong>${boy.email}</strong>.</p>`,
    }).catch((err) => console.warn(`[Vendor rider welcome email] Failed for ${boy.email}: ${err.message}`));

    return boy;
};

// GET /api/vendor/delivery-boys
export const getVendorDeliveryBoys = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search = '', status } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(200, Math.max(1, Number(limit) || 20));

    const filter = { vendorId: req.user.id };
    const term = String(search || '').trim();
    if (term) {
        const rx = new RegExp(escapeRegex(term), 'i');
        filter.$or = [{ name: rx }, { email: rx }, { phone: rx }, { address: rx }, { vehicleNumber: rx }];
    }
    if (status === 'active' || status === 'inactive') {
        filter.isActive = status === 'active';
    }

    const [deliveryBoys, total] = await Promise.all([
        DeliveryBoy.find(filter).sort({ createdAt: -1 }).skip((numericPage - 1) * numericLimit).limit(numericLimit).lean(),
        DeliveryBoy.countDocuments(filter),
    ]);

    const statsMap = await statsForVendorRiders(deliveryBoys.map((b) => b._id), req.user.id);

    res.status(200).json(new ApiResponse(200, {
        deliveryBoys: deliveryBoys.map((b) => toVendorRider(b, statsMap.get(String(b._id)))),
        pagination: {
            total,
            page: numericPage,
            limit: numericLimit,
            pages: Math.ceil(total / numericLimit) || 1,
        },
    }, 'Delivery boys fetched.'));
});

// GET /api/vendor/delivery-boys/:id
export const getVendorDeliveryBoyById = asyncHandler(async (req, res) => {
    const boy = await DeliveryBoy.findOne({ _id: req.params.id, vendorId: req.user.id }).lean();
    if (!boy) throw new ApiError(404, 'Delivery boy not found.');

    const [orders, statsMap] = await Promise.all([
        Order.find({
            isDeleted: { $ne: true },
            $or: [
                { deliveryBoyId: boy._id, 'vendorItems.vendorId': req.user.id },
                { vendorItems: { $elemMatch: { vendorId: req.user.id, deliveryBoyId: boy._id } } },
            ],
        }).sort({ createdAt: -1 }).limit(30).select('orderId status total shippingAddress.name createdAt vendorItems'),
        statsForVendorRiders([boy._id], req.user.id),
    ]);

    res.status(200).json(new ApiResponse(200, {
        ...toVendorRider(boy, statsMap.get(String(boy._id))),
        recentOrders: orders,
    }, 'Delivery boy details fetched.'));
});

// POST /api/vendor/delivery-boys
export const createVendorDeliveryBoy = asyncHandler(async (req, res) => {
    const files = uploadedDocs(req);
    if (!files.drivingLicense || !files.aadharCard) {
        await cleanupLocalFiles([files.drivingLicense?.path, files.aadharCard?.path]);
        throw new ApiError(400, "Upload the delivery boy's driving licence and Aadhaar card.");
    }
    let boy;
    try {
        boy = await createRiderForVendor(req.user.id, {
            ...req.body,
            documents: { drivingLicense: docPath(files.drivingLicense), aadharCard: docPath(files.aadharCard) },
        });
    } catch (err) {
        await cleanupLocalFiles([files.drivingLicense.path, files.aadharCard.path]);
        throw err;
    }
    const created = await DeliveryBoy.findById(boy._id).lean();
    res.status(201).json(new ApiResponse(201, toVendorRider(created), 'Delivery boy created successfully.'));
});

// PUT /api/vendor/delivery-boys/:id
export const updateVendorDeliveryBoy = asyncHandler(async (req, res) => {
    const boy = await DeliveryBoy.findOne({ _id: req.params.id, vendorId: req.user.id }).select('+password');
    if (!boy) throw new ApiError(404, 'Delivery boy not found.');

    const { name, email, phone, address, vehicleType, vehicleNumber, isActive, password } = req.body;
    const normalizedEmail = email ? String(email).trim().toLowerCase() : undefined;
    const normalizedPhone = phone ? String(phone).trim() : undefined;

    const clash = [normalizedEmail ? { email: normalizedEmail } : null, normalizedPhone ? { phone: normalizedPhone } : null].filter(Boolean);
    if (clash.length && await DeliveryBoy.exists({ _id: { $ne: boy._id }, $or: clash })) {
        throw new ApiError(409, 'Another delivery partner already uses this email or phone.');
    }

    if (name !== undefined) boy.name = String(name).trim();
    if (normalizedEmail !== undefined) boy.email = normalizedEmail;
    if (normalizedPhone !== undefined) boy.phone = normalizedPhone;
    if (address !== undefined) boy.address = String(address).trim();
    if (vehicleType !== undefined) boy.vehicleType = String(vehicleType).trim();
    if (vehicleNumber !== undefined) boy.vehicleNumber = String(vehicleNumber).trim();
    if (typeof isActive === 'boolean') {
        boy.isActive = isActive;
        if (!isActive) {
            boy.isAvailable = false;
            boy.status = 'offline';
        }
    }
    if (password && String(password).trim()) {
        boy.password = String(password).trim();
    }
    // Optional: upload or replace documents (lets sellers fill them in for older riders).
    const files = uploadedDocs(req);
    const replaced = [];
    for (const key of ['drivingLicense', 'aadharCard']) {
        if (!files[key]) continue;
        replaced.push(docFile(boy.documents?.[key]));
        boy.set(`documents.${key}`, docPath(files[key]));
    }

    await boy.save();
    if (replaced.length) cleanupLocalFiles(replaced).catch(() => {});
    invalidateAccountStatusCache('delivery', boy._id);
    const fresh = await DeliveryBoy.findById(boy._id).lean();
    res.status(200).json(new ApiResponse(200, toVendorRider(fresh), 'Delivery boy updated successfully.'));
});

// Release active vendor assignments when a rider is deactivated.
const releaseVendorActiveOrders = async (boy, vendorId, actorId) => {
    const orders = await Order.find({
        isDeleted: { $ne: true },
        $or: [
            { deliveryBoyId: boy._id, 'vendorItems.vendorId': vendorId, status: { $in: ['pending', 'processing'] } },
            { vendorItems: { $elemMatch: { vendorId, deliveryBoyId: boy._id, status: { $in: ['pending', 'processing'] } } } },
        ],
    });
    const released = [];
    for (const order of orders) {
        let modified = false;
        for (const g of order.vendorItems || []) {
            if (String(g.vendorId) === String(vendorId) && String(g.deliveryBoyId || '') === String(boy._id) && ['pending', 'processing'].includes(g.status)) {
                g.deliveryBoyId = undefined;
                g.manualDelivery = undefined;
                g.deliveryMethod = undefined;
                g.riderAcceptance = undefined;
                g.sellerPickupOtpHash = undefined;
                g.sellerPickupOtpExpiry = undefined;
                g.sellerPickupOtpSentAt = undefined;
                g.sellerPickupCode = undefined;
                g.sellerPickupOtpAttempts = 0;
                g.sellerPickupVerifiedAt = undefined;
                modified = true;
            }
        }
        if (String(order.deliveryBoyId || '') === String(boy._id) && ['pending', 'processing'].includes(order.status)) {
            order.deliveryBoyId = undefined;
            modified = true;
        }
        if (modified) {
            recordHistory(order, { scope: 'delivery', vendorId, to: 'rider_unassigned', role: 'vendor', actorId, note: `${boy.name}: rider deactivated` });
            await order.save();
            emitOrderRealtime(order, { event: 'rider_unassigned', vendorId, extraRiderIds: [String(boy._id)] });
            released.push(order.orderId);
        }
    }
    return released;
};

// PATCH /api/vendor/delivery-boys/:id/status
export const updateVendorDeliveryBoyStatus = asyncHandler(async (req, res) => {
    const { isActive } = req.body;
    const boy = await DeliveryBoy.findOne({ _id: req.params.id, vendorId: req.user.id });
    if (!boy) throw new ApiError(404, 'Delivery boy not found.');

    boy.isActive = isActive;
    if (!isActive) {
        boy.isAvailable = false;
        boy.status = 'offline';
    } else {
        boy.isAvailable = true;
        boy.status = 'available';
    }
    await boy.save();
    invalidateAccountStatusCache('delivery', boy._id);

    const released = isActive ? [] : await releaseVendorActiveOrders(boy, req.user.id, req.user.id);
    const fresh = await DeliveryBoy.findById(boy._id).lean();
    res.status(200).json(new ApiResponse(200, {
        ...toVendorRider(fresh),
        releasedOrders: released,
    }, isActive ? 'Delivery boy activated.' : 'Delivery boy deactivated.'));
});

// DELETE /api/vendor/delivery-boys/:id
export const deleteVendorDeliveryBoy = asyncHandler(async (req, res) => {
    const boy = await DeliveryBoy.findOne({ _id: req.params.id, vendorId: req.user.id });
    if (!boy) throw new ApiError(404, 'Delivery boy not found.');

    const activeAssignments = await Order.countDocuments({
        isDeleted: { $ne: true },
        $or: [
            { deliveryBoyId: boy._id, status: { $in: ACTIVE_STATUSES } },
            { vendorItems: { $elemMatch: { deliveryBoyId: boy._id, status: { $in: ACTIVE_STATUSES } } } },
        ],
    });
    if (activeAssignments > 0) {
        throw new ApiError(409, `${boy.name} has ${activeAssignments} active order(s). Complete or reassign them first.`);
    }

    await DeliveryBoy.findByIdAndDelete(boy._id);
    invalidateAccountStatusCache('delivery', boy._id);
    res.status(200).json(new ApiResponse(200, null, 'Delivery boy deleted successfully.'));
});
