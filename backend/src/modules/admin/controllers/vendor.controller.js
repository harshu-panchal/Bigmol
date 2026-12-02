import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import Product from '../../../models/Product.model.js';
import Commission from '../../../models/Commission.model.js';
import Order from '../../../models/Order.model.js';
import { sendEmail } from '../../../services/email.service.js';
import { createNotification } from '../../../services/notification.service.js';
import { cancelVendorPart } from '../../../services/orderLifecycle.service.js';
import { clearResponseCache } from '../../../middlewares/responseCache.js';
import { readTaxIds, maskPan, documentsStatus } from '../../../utils/taxIds.js';

const escapeRegex = (value = '') => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Seller groups still waiting for the seller to accept or ship.
const OPEN_GROUP_STATUSES = ['pending', 'processing'];

/**
 * What the admin pages get for a seller. commissionRate stays a fraction
 * (0.12 = 12%) for the existing pages; commissionPercent is the same number as %.
 * Phone push tokens and leftover fields are not sent.
 */
const toApiVendor = (vendorDoc, extra = {}) => {
    const { exposeFullPan = false, ...extraFields } = extra || {};
    const vendor = typeof vendorDoc?.toObject === 'function' ? vendorDoc.toObject() : (vendorDoc || {});
    const { fcmTokens, processingTime, documents, password, ...rest } = vendor;
    const percent = Number(vendor.commissionRate);
    const tax = readTaxIds(vendor);
    return {
        ...rest,
        id: vendor?._id ? String(vendor._id) : String(vendor?.id || ''),
        commissionRate: Number.isFinite(percent) ? percent / 100 : 0,
        commissionPercent: Number.isFinite(percent) ? percent : 0,
        taxDetails: {
            pan: exposeFullPan ? tax.pan : maskPan(tax.pan),
            hasPan: Boolean(tax.pan),
            gstin: tax.gstin,
            status: documentsStatus(vendor),
            verifiedAt: vendor.documentsVerifiedAt || null,
        },
        ...extraFields,
    };
};

// Orders, sales and earnings per seller, from commission records (cancelled ones
// left out), plus open orders and product counts. One query each for any number of sellers.
const statsForVendors = async (ids) => {
    const [commissionRows, openRows, productRows] = await Promise.all([
        Commission.aggregate([
            { $match: { vendorId: { $in: ids }, status: { $ne: 'cancelled' } } },
            {
                $group: {
                    _id: '$vendorId',
                    orders: { $addToSet: '$orderId' },
                    sales: { $sum: { $cond: [{ $eq: ['$type', 'adjustment'] }, 0, '$subtotal'] } },
                    earnings: { $sum: '$vendorEarnings' },
                },
            },
        ]),
        Order.aggregate([
            { $match: { 'vendorItems.vendorId': { $in: ids }, isDeleted: { $ne: true } } },
            { $unwind: '$vendorItems' },
            { $match: { 'vendorItems.vendorId': { $in: ids }, 'vendorItems.status': { $in: OPEN_GROUP_STATUSES } } },
            { $group: { _id: '$vendorItems.vendorId', n: { $sum: 1 } } },
        ]),
        Product.aggregate([
            { $match: { vendorId: { $in: ids } } },
            { $group: { _id: '$vendorId', n: { $sum: 1 } } },
        ]),
    ]);
    const map = new Map();
    for (const id of ids) map.set(String(id), { orders: 0, sales: 0, earnings: 0, openOrders: 0, products: 0 });
    for (const r of commissionRows) Object.assign(map.get(String(r._id)) || {}, { orders: r.orders.length, sales: r2(r.sales), earnings: r2(r.earnings) });
    for (const r of openRows) Object.assign(map.get(String(r._id)) || {}, { openOrders: r.n });
    for (const r of productRows) Object.assign(map.get(String(r._id)) || {}, { products: r.n });
    return map;
};

// GET /api/admin/vendors
export const getAllVendors = asyncHandler(async (req, res) => {
    const { status, page = 1, limit = 20, search } = req.query;
    const numericPage = Math.max(parseInt(page, 10) || 1, 1);
    const numericLimit = Math.max(parseInt(limit, 10) || 20, 1);
    const skip = (numericPage - 1) * numericLimit;
    const filter = {};

    const allowedStatuses = new Set(['pending', 'approved', 'suspended', 'rejected']);
    if (typeof status === 'string' && status !== 'all' && allowedStatuses.has(status)) {
        filter.status = status;
    }

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
        const safeRegex = new RegExp(escapeRegex(trimmedSearch), 'i');
        filter.$or = [{ name: safeRegex }, { email: safeRegex }, { storeName: safeRegex }, { phone: safeRegex }];
    }

    const [vendors, total] = await Promise.all([
        Vendor.find(filter).select('-password -otp -otpExpiry').sort({ createdAt: -1 }).skip(skip).limit(numericLimit).lean(),
        Vendor.countDocuments(filter),
    ]);
    const stats = await statsForVendors(vendors.map((v) => v._id));

    res.status(200).json(
        new ApiResponse(200, {
            vendors: vendors.map((v) => toApiVendor(v, { stats: stats.get(String(v._id)) })),
            total,
            page: numericPage,
            pages: Math.ceil(total / numericLimit),
        }, 'Vendors fetched.')
    );
});

// GET /api/admin/vendors/:id
export const getVendorDetail = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.params.id).select('-password -otp -otpExpiry').lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const stats = (await statsForVendors([vendor._id])).get(String(vendor._id));

    res.status(200).json(new ApiResponse(200, toApiVendor(vendor, { stats, productCount: stats.products, exposeFullPan: true }), 'Vendor detail fetched.'));
});

const notifySeller = async (vendor, status, reason) => {
    const store = vendor.storeName || vendor.name;
    const messages = {
        approved: `Your seller account for ${store} has been approved. You can now log in and start selling.`,
        rejected: `Your seller account for ${store} was not approved. Reason: ${reason}`,
        suspended: `Your seller account for ${store} has been suspended. Reason: ${reason}`,
    };
    const message = messages[status];
    await createNotification({
        recipientId: vendor._id,
        recipientType: 'vendor',
        title: 'Seller account status updated',
        message,
        type: 'system',
        data: { status, reason: reason || '' },
    }).catch(() => {});
    try {
        await sendEmail({
            to: vendor.email,
            subject: `Seller account ${status}`,
            text: message,
            html: `<p>${message}</p>`,
        });
    } catch (err) {
        console.warn(`Vendor status email failed for ${vendor.email}: ${err.message}`);
    }
};

// PATCH /api/admin/vendors/:id/status
// { status: approved|suspended|rejected, reason?, documentsChecked?, cancelOpenOrders? }
export const updateVendorStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    const reason = String(req.body.reason || '').trim();
    const allowed = ['approved', 'suspended', 'rejected'];
    if (!allowed.includes(status)) throw new ApiError(400, `Status must be one of: ${allowed.join(', ')}`);

    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    if (vendor.status === status) throw new ApiError(400, `This seller is already ${status}.`);
    if (status !== 'approved' && !reason) {
        throw new ApiError(400, `Give a reason. The seller is told why their account was ${status}.`);
    }

    if (status === 'approved') {
        // Approving needs the seller's PAN, checked by an admin (now or before).
        const docs = documentsStatus(vendor);
        if (docs === 'missing') {
            throw new ApiError(400, 'This seller has no PAN on file. Ask them to add it (Store Settings → Tax details) before approving.');
        }
        if (docs === 'unverified' && req.body.documentsChecked !== true) {
            throw new ApiError(400, 'Check the seller’s PAN and GSTIN, then confirm you have checked them.');
        }
        if (docs === 'unverified') {
            vendor.documentsVerifiedAt = new Date();
            vendor.documentsVerifiedBy = req.user?.id;
        }
    }

    vendor.status = status;
    vendor.suspensionReason = status === 'approved' ? '' : reason;
    await vendor.save({ validateBeforeSave: false });

    // Suspending: optionally cancel orders the seller can no longer accept or ship.
    let cancelled = 0;
    let stillOpen = 0;
    if (status === 'suspended') {
        const open = await Order.find({
            isDeleted: { $ne: true },
            vendorItems: { $elemMatch: { vendorId: vendor._id, status: { $in: OPEN_GROUP_STATUSES } } },
        }).select('_id').lean();
        if (req.body.cancelOpenOrders === true) {
            for (const o of open) {
                try {
                    await cancelVendorPart(o._id, vendor._id, { actorId: req.user?.id, reason: `Seller suspended: ${reason}`, role: 'admin' });
                    cancelled += 1;
                } catch (err) {
                    console.warn(`[Suspend seller] Could not cancel order ${o._id}: ${err.message}`);
                    stillOpen += 1;
                }
            }
        } else {
            stillOpen = open.length;
        }
    }

    await notifySeller(vendor, status, reason);
    clearResponseCache();

    const parts = [`Seller ${status}.`];
    if (cancelled) parts.push(`${cancelled} open order${cancelled === 1 ? ' was' : 's were'} cancelled and the customers refunded.`);
    if (stillOpen) parts.push(`${stillOpen} order${stillOpen === 1 ? ' is' : 's are'} still waiting for this seller.`);
    const stats = (await statsForVendors([vendor._id])).get(String(vendor._id));
    res.status(200).json(new ApiResponse(200, toApiVendor(vendor, { stats, cancelledOrders: cancelled, stillOpenOrders: stillOpen }), parts.join(' ')));
});

// PATCH /api/admin/vendors/:id/documents { verified: true } — mark PAN / GSTIN as checked.
export const verifyVendorDocuments = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    if (documentsStatus(vendor) === 'missing') throw new ApiError(400, 'This seller has no PAN on file yet.');
    if (req.body.verified === true) {
        vendor.documentsVerifiedAt = new Date();
        vendor.documentsVerifiedBy = req.user?.id;
    } else {
        vendor.documentsVerifiedAt = undefined;
        vendor.documentsVerifiedBy = undefined;
    }
    await vendor.save({ validateBeforeSave: false });
    res.status(200).json(new ApiResponse(200, toApiVendor(vendor), req.body.verified === true ? 'Tax details marked as checked.' : 'Tax details marked as not checked.'));
});

// PATCH /api/admin/vendors/:id/commission
// { commissionPercent: 12 } (preferred), or the older { commissionRate: 0.12 }.
// Applies to new orders only; existing orders keep the rate they were placed at.
export const updateCommissionRate = asyncHandler(async (req, res) => {
    let percent;
    if (req.body.commissionPercent !== undefined) {
        percent = Number(req.body.commissionPercent);
    } else {
        // Older callers send a fraction (0.12 = 12%).
        const fraction = Number(req.body.commissionRate);
        percent = Number.isFinite(fraction) ? fraction * 100 : NaN;
    }
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
        throw new ApiError(400, 'Commission must be between 0 and 100%.');
    }
    percent = Math.round(percent * 100) / 100;

    const vendor = await Vendor.findByIdAndUpdate(req.params.id, { commissionRate: percent }, { new: true });
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    res.status(200).json(new ApiResponse(200, toApiVendor(vendor), `Commission set to ${percent}% for new orders.`));
});

// GET /api/admin/vendors/:id/commissions
export const getVendorCommissions = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { page = 1, limit = 20, status = 'all' } = req.query;

    const vendor = await Vendor.findById(id).select('_id');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const numericPage = Math.max(parseInt(page, 10) || 1, 1);
    const numericLimit = Math.max(parseInt(limit, 10) || 20, 1);
    const skip = (numericPage - 1) * numericLimit;

    const filter = { vendorId: vendor._id };
    if (status && status !== 'all') filter.status = status;

    const [commissions, total] = await Promise.all([
        Commission.find(filter).sort({ createdAt: -1 }).skip(skip).limit(numericLimit).lean(),
        Commission.countDocuments(filter),
    ]);

    res.status(200).json(
        new ApiResponse(200, { commissions, total, page: numericPage, pages: Math.ceil(total / numericLimit) }, 'Vendor commissions fetched.')
    );
});

