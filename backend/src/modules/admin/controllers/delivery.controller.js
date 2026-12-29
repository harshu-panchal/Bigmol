import mongoose from 'mongoose';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import { Order } from '../../../models/Order.model.js';
import CashSettlement from '../../../models/CashSettlement.model.js';
import { ApiError } from '../../../utils/ApiError.js';
import { ApiResponse } from '../../../utils/ApiResponse.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { sendEmail } from '../../../services/email.service.js';
import { createNotification } from '../../../services/notification.service.js';
import { buildDeliveryDocToken } from '../../../utils/docToken.js';
import { recordHistory, getRiderCodSummaryForOrder, isGroupCashSettled } from '../../../services/orderLifecycle.service.js';
import { emitCashSettledRealtime, emitOrderRealtime } from '../../../services/realtime.service.js';
import { invalidateAccountStatusCache } from '../../../middlewares/authorize.js';

const DOC_TOKEN_QUERY_KEY = 'docToken';

// Orders a rider is still working on.
const ACTIVE_STATUSES = ['pending', 'processing', 'shipped'];
const COD_UNSETTLED_BASE = {
    paymentMethod: { $in: ['cod', 'cash'] },
    isCashSettled: { $ne: true },
    isDeleted: { $ne: true },
};
const COD_METRICS_SELECT = 'orderId status paymentMethod isCashSettled total subtotal discount shipping codCharge tax deliveryBoyId vendorItems deliveredAt updatedAt shippingAddress.name';

const riderCodCandidateFilter = (riderId) => ({
    ...COD_UNSETTLED_BASE,
    $and: [
        { $or: [{ status: 'delivered' }, { 'vendorItems.status': 'delivered' }] },
        { $or: [{ deliveryBoyId: riderId }, { 'vendorItems.deliveryBoyId': riderId }] },
    ],
});

const ridersCodCandidateFilter = (riderIds) => ({
    ...COD_UNSETTLED_BASE,
    $and: [
        { $or: [{ status: 'delivered' }, { 'vendorItems.status': 'delivered' }] },
        { $or: [{ deliveryBoyId: { $in: riderIds } }, { 'vendorItems.deliveryBoyId': { $in: riderIds } }] },
    ],
});

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const money = (n) => `₹${r2(n).toLocaleString('en-IN')}`;
const SAFE_HOST_RX = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

const resolvePublicBaseUrl = (req) => {
    if (process.env.API_PUBLIC_URL) {
        return String(process.env.API_PUBLIC_URL).replace(/\/$/, '');
    }
    const rawHost = String(req.get('host') || '').trim();
    const safeHost = SAFE_HOST_RX.test(rawHost) ? rawHost : '';
    return safeHost ? `${req.protocol}://${safeHost}` : '';
};

const buildDocUrl = (req, relativePath = '') => {
    if (!relativePath) return '';
    if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) return relativePath;
    const base = resolvePublicBaseUrl(req);
    const fullPath = base ? `${base}${relativePath}` : relativePath;
    if (relativePath.startsWith('/uploads/delivery-docs/')) {
        const token = buildDeliveryDocToken(relativePath);
        return `${fullPath}?${DOC_TOKEN_QUERY_KEY}=${encodeURIComponent(token)}`;
    }
    return fullPath;
};

// What the admin pages need about a rider. Live GPS location and phone push
// tokens are left out: no admin page uses them.
const toAdminRider = (req, boy, stats = {}) => {
    const { fcmTokens, currentLocation, password, vendorId, ...rest } = boy;
    const populatedVendor = vendorId && typeof vendorId === 'object' ? vendorId : null;
    const resolvedVendorId = populatedVendor?._id || vendorId || null;
    return {
        ...rest,
        id: boy._id,
        vendorId: resolvedVendorId ? String(resolvedVendorId) : null,
        vendorName: populatedVendor?.storeName || populatedVendor?.name || '',
        isVendorRider: Boolean(resolvedVendorId),
        status: boy.isActive ? 'active' : 'inactive',
        onlineStatus: boy.status || 'offline', // available | busy | offline
        applicationStatus: boy.applicationStatus || 'approved',
        documents: {
            drivingLicense: boy.documents?.drivingLicense || '',
            aadharCard: boy.documents?.aadharCard || '',
        },
        documentUrls: {
            drivingLicense: buildDocUrl(req, boy.documents?.drivingLicense || ''),
            aadharCard: buildDocUrl(req, boy.documents?.aadharCard || ''),
        },
        stats: {
            totalDeliveries: stats.totalDeliveries || 0,
            pendingDeliveries: stats.pendingDeliveries || 0,
            cashInHand: r2(stats.cashInHand),
            unsettledOrders: stats.unsettledOrders || 0,
        },
    };
};

const statsFor = async (ids) => {
    if (!ids.length) return [];
    const idSet = new Set(ids.map(String));
    const orders = await Order.find({
        isDeleted: { $ne: true },
        $or: [
            { deliveryBoyId: { $in: ids } },
            { 'vendorItems.deliveryBoyId': { $in: ids } },
        ],
    }).select(COD_METRICS_SELECT).lean();

    const map = new Map();
    const getRow = (rid) => {
        const existing = map.get(rid) || { _id: rid, totalDeliveries: 0, pendingDeliveries: 0, cashInHand: 0, unsettledOrders: 0 };
        map.set(rid, existing);
        return existing;
    };

    for (const order of orders) {
        const groups = Array.isArray(order.vendorItems) ? order.vendorItems : [];
        if (groups.length > 0) {
            for (const g of groups) {
                const rid = String(g?.deliveryBoyId || order.deliveryBoyId || '');
                if (!rid || !idSet.has(rid)) continue;
                const row = getRow(rid);
                const st = String(g.status || order.status || 'pending');
                if (st === 'delivered') row.totalDeliveries += 1;
                else if (ACTIVE_STATUSES.includes(st)) row.pendingDeliveries += 1;
            }
        } else if (order.deliveryBoyId && idSet.has(String(order.deliveryBoyId))) {
            const rid = String(order.deliveryBoyId);
            const row = getRow(rid);
            if (order.status === 'delivered') row.totalDeliveries += 1;
            else if (ACTIVE_STATUSES.includes(order.status)) row.pendingDeliveries += 1;
        }

        const riderIdsInOrder = new Set([
            ...(order.deliveryBoyId ? [String(order.deliveryBoyId)] : []),
            ...groups.map((g) => g?.deliveryBoyId).filter(Boolean).map(String),
        ]);
        for (const rid of riderIdsInOrder) {
            if (!idSet.has(rid)) continue;
            const cod = getRiderCodSummaryForOrder(order, rid);
            if (cod.unsettledAmount > 0) {
                const row = getRow(rid);
                row.cashInHand = r2(row.cashInHand + cod.unsettledAmount);
                row.unsettledOrders += 1;
            }
        }
    }
    return [...map.values()];
};

/**
 * @desc    Riders, with filters and paging
 * @route   GET /api/admin/delivery-boys?search&status&applicationStatus&cash=pending|none&scope=all|platform|vendor&page&limit
 */
export const getAllDeliveryBoys = asyncHandler(async (req, res) => {
    const { page = 1, limit = 10, search = '', status, applicationStatus, cash, scope = 'all', vendorId } = req.query;
    const numericPage = Number(page) || 1;
    const numericLimit = Number(limit) || 10;

    const filter = {};
    if (scope === 'platform') {
        filter.$or = [{ vendorId: null }, { vendorId: { $exists: false } }];
    } else if (vendorId) {
        filter.vendorId = vendorId;
    } else if (scope === 'vendor') {
        filter.vendorId = { $ne: null };
    }
    const term = String(search || '').trim();
    if (term) {
        const rx = new RegExp(escapeRegex(term), 'i');
        const searchCond = [{ name: rx }, { email: rx }, { phone: rx }, { address: rx }, { vehicleNumber: rx }];
        if (filter.$or) {
            filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
            delete filter.$or;
        } else {
            filter.$or = searchCond;
        }
    }
    if (status) filter.isActive = status === 'active';
    if (applicationStatus) filter.applicationStatus = applicationStatus;

    // Cash filter works across all riders, not just the page on screen.
    if (cash === 'pending' || cash === 'none') {
        const codCandidates = await Order.find({
            ...COD_UNSETTLED_BASE,
            $or: [{ status: 'delivered' }, { 'vendorItems.status': 'delivered' }],
        }).select(COD_METRICS_SELECT).lean();
        const owingSet = new Set();
        for (const order of codCandidates) {
            const rids = new Set([
                ...(order.deliveryBoyId ? [String(order.deliveryBoyId)] : []),
                ...(order.vendorItems || []).map((g) => g?.deliveryBoyId).filter(Boolean).map(String),
            ]);
            for (const rid of rids) {
                if (getRiderCodSummaryForOrder(order, rid).unsettledAmount > 0) {
                    owingSet.add(rid);
                }
            }
        }
        const owing = [...owingSet].filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(id));
        filter._id = cash === 'pending' ? { $in: owing } : { $nin: owing };
    }

    const [deliveryBoys, total] = await Promise.all([
        DeliveryBoy.find(filter)
            .populate('vendorId', 'storeName name')
            .sort({ createdAt: -1 })
            .skip((numericPage - 1) * numericLimit)
            .limit(numericLimit)
            .lean(),
        DeliveryBoy.countDocuments(filter),
    ]);

    const statsMap = new Map((await statsFor(deliveryBoys.map((b) => b._id))).map((s) => [String(s._id), s]));

    // Platform riders only for admin Cash Collection global totals (seller riders' COD is managed by their seller).
    const platformRiderIds = await DeliveryBoy.distinct('_id', { $or: [{ vendorId: null }, { vendorId: { $exists: false } }] });
    const platformSet = new Set(platformRiderIds.map(String));
    const [pendingOrders, globalCollected, legacyCollected] = await Promise.all([
        platformRiderIds.length
            ? Order.find(ridersCodCandidateFilter(platformRiderIds)).select(COD_METRICS_SELECT).lean()
            : Promise.resolve([]),
        CashSettlement.aggregate([{ $match: { deliveryBoyId: { $in: platformRiderIds } } }, { $group: { _id: null, total: { $sum: '$receivedAmount' } } }]),
        DeliveryBoy.aggregate([
            { $match: { _id: { $in: platformRiderIds } } },
            { $group: { _id: null, total: { $sum: '$cashCollected' } } },
        ]),
    ]);
    let globalPendingTotal = 0;
    for (const order of pendingOrders) {
        const rids = new Set([
            ...(order.deliveryBoyId ? [String(order.deliveryBoyId)] : []),
            ...(order.vendorItems || []).map((g) => g?.deliveryBoyId).filter(Boolean).map(String),
        ]);
        for (const rid of rids) {
            if (platformSet.has(rid)) {
                globalPendingTotal = r2(globalPendingTotal + getRiderCodSummaryForOrder(order, rid).unsettledAmount);
            }
        }
    }

    res.status(200).json(
        new ApiResponse(200, {
            deliveryBoys: deliveryBoys.map((boy) => toAdminRider(req, boy, statsMap.get(String(boy._id)))),
            pagination: {
                total,
                page: numericPage,
                limit: numericLimit,
                pages: Math.ceil(total / numericLimit),
                globalCashInHand: r2(globalPendingTotal),
                globalCashCollected: r2(Math.max(globalCollected?.[0]?.total || 0, legacyCollected?.[0]?.total || 0)),
            },
        }, 'Delivery boys fetched successfully')
    );
});

/**
 * @desc    Rider detail with recent orders
 * @route   GET /api/admin/delivery-boys/:id
 */
export const getDeliveryBoyById = asyncHandler(async (req, res) => {
    const boy = await DeliveryBoy.findById(req.params.id).populate('vendorId', 'storeName name').lean();
    if (!boy) throw new ApiError(404, 'Delivery boy not found');

    const [orders, stats] = await Promise.all([
        Order.find({
            isDeleted: { $ne: true },
            $or: [{ deliveryBoyId: boy._id }, { 'vendorItems.deliveryBoyId': boy._id }],
        }).sort({ createdAt: -1 }).limit(50),
        statsFor([boy._id]),
    ]);

    res.status(200).json(
        new ApiResponse(200, { ...toAdminRider(req, boy, stats[0]), recentOrders: orders }, 'Delivery boy details fetched successfully')
    );
});

/**
 * @desc    Add a rider (approved straight away) and email them how to log in
 * @route   POST /api/admin/delivery-boys
 */
export const createDeliveryBoy = asyncHandler(async (req, res) => {
    const { name, email, password, phone, address, vehicleType, vehicleNumber, isActive } = req.body;

    const existedUser = await DeliveryBoy.findOne({ $or: [{ email }, { phone }] });
    if (existedUser) throw new ApiError(409, 'A rider with this email or phone already exists');

    const boy = await DeliveryBoy.create({
        name,
        email,
        password,
        phone,
        address,
        vehicleType,
        vehicleNumber,
        isActive: typeof isActive === 'boolean' ? isActive : true,
        applicationStatus: 'approved',
    });

    // Welcome email. The temporary password is not emailed: the rider sets
    // their own with "Forgot password", or the admin tells them in person.
    sendEmail({
        to: boy.email,
        subject: 'Your delivery partner account is ready',
        text: `Hi ${boy.name}, your delivery partner account has been created. Log in to the delivery app with ${boy.email}. To set your own password, tap "Forgot password" on the login screen.`,
        html: `<p>Hi ${boy.name},</p><p>Your delivery partner account has been created.</p><p>Log in to the delivery app with <strong>${boy.email}</strong>.</p><p>To set your own password, tap <strong>Forgot password</strong> on the login screen.</p>`,
    }).catch((err) => console.warn(`[Rider welcome email] Failed for ${boy.email}: ${err.message}`));

    const createdBoy = await DeliveryBoy.findById(boy._id).lean();
    res.status(201).json(new ApiResponse(201, toAdminRider(req, createdBoy), 'Delivery boy created successfully'));
});

// Take a rider off their open orders so another rider can be assigned.
const releaseActiveOrders = async (boy, { actorId, reason }) => {
    const orders = await Order.find({
        isDeleted: { $ne: true },
        $or: [
            { deliveryBoyId: boy._id, status: { $in: ACTIVE_STATUSES } },
            { vendorItems: { $elemMatch: { deliveryBoyId: boy._id, status: { $in: ACTIVE_STATUSES } } } },
        ],
    });
    for (const order of orders) {
        if (String(order.deliveryBoyId || '') === String(boy._id) && ACTIVE_STATUSES.includes(order.status)) {
            order.deliveryBoyId = undefined;
        }
        if (Array.isArray(order.vendorItems)) {
            for (const vi of order.vendorItems) {
                if (String(vi?.deliveryBoyId || '') !== String(boy._id) || !ACTIVE_STATUSES.includes(vi.status)) {
                    continue;
                }
                vi.deliveryBoyId = undefined;
                if (['pending', 'processing'].includes(vi.status)) {
                    vi.riderAcceptance = undefined;
                    vi.sellerPickupOtpHash = undefined;
                    vi.sellerPickupOtpExpiry = undefined;
                    vi.sellerPickupOtpSentAt = undefined;
                    vi.sellerPickupCode = undefined;
                    vi.sellerPickupOtpAttempts = 0;
                    vi.sellerPickupVerifiedAt = undefined;
                }
            }
        }
        recordHistory(order, { scope: 'delivery', to: 'rider_unassigned', role: 'admin', actorId, note: `${boy.name}: ${reason}` });
        await order.save();
        emitOrderRealtime(order, { event: 'rider_unassigned', extraRiderIds: [String(boy._id)] });
    }
    return orders.map((o) => o.orderId);
};

/**
 * @desc    Activate / deactivate a rider. Deactivating frees their open orders.
 * @route   PATCH /api/admin/delivery-boys/:id/status
 */
export const updateDeliveryBoyStatus = asyncHandler(async (req, res) => {
    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') throw new ApiError(400, 'isActive status must be a boolean');

    const boy = await DeliveryBoy.findById(req.params.id);
    if (!boy) throw new ApiError(404, 'Delivery boy not found');
    if (isActive && boy.applicationStatus !== 'approved') throw new ApiError(400, 'Approve the application before activating this rider.');

    boy.isActive = isActive;
    if (!isActive) {
        boy.isAvailable = false;
        boy.status = 'offline';
    }
    await boy.save();
    invalidateAccountStatusCache('delivery', boy._id);

    const released = isActive ? [] : await releaseActiveOrders(boy, { actorId: req.user?.id, reason: 'rider deactivated' });
    const fresh = await DeliveryBoy.findById(boy._id).lean();
    res.status(200).json(new ApiResponse(
        200,
        { ...toAdminRider(req, fresh), releasedOrders: released },
        isActive
            ? 'Rider activated'
            : `Rider deactivated${released.length ? `. ${released.length} open order${released.length === 1 ? ' needs' : 's need'} a new rider.` : ''}`,
    ));
});

/**
 * @desc    Approve or reject a rider's application. Rejecting frees their open orders.
 * @route   PATCH /api/admin/delivery-boys/:id/application-status
 */
export const updateDeliveryBoyApplicationStatus = asyncHandler(async (req, res) => {
    const { applicationStatus } = req.body;
    const reason = String(req.body.reason || '').trim();

    if (!['approved', 'rejected'].includes(applicationStatus)) {
        throw new ApiError(400, 'applicationStatus must be approved or rejected');
    }
    if (applicationStatus === 'rejected' && !reason) throw new ApiError(400, 'Give a reason for rejecting the application.');

    const boy = await DeliveryBoy.findById(req.params.id);
    if (!boy) throw new ApiError(404, 'Delivery boy not found');

    boy.applicationStatus = applicationStatus;
    boy.rejectionReason = applicationStatus === 'rejected' ? reason : '';
    boy.isActive = applicationStatus === 'approved';
    if (applicationStatus === 'rejected') {
        boy.isAvailable = false;
        boy.status = 'offline';
    }
    await boy.save();
    invalidateAccountStatusCache('delivery', boy._id);

    const released = applicationStatus === 'rejected'
        ? await releaseActiveOrders(boy, { actorId: req.user?.id, reason: 'application rejected' })
        : [];

    try {
        if (applicationStatus === 'approved') {
            await sendEmail({
                to: boy.email,
                subject: 'Delivery account approved',
                text: 'Your delivery account has been approved. You can now log in.',
                html: '<p>Your delivery account has been <strong>approved</strong>. You can now log in.</p>',
            });
        } else {
            await sendEmail({
                to: boy.email,
                subject: 'Delivery account rejected',
                text: `Your delivery account was rejected. Reason: ${boy.rejectionReason}`,
                html: `<p>Your delivery account was <strong>rejected</strong>. Reason: ${boy.rejectionReason}</p>`,
            });
        }
    } catch (err) {
        console.warn(`[Delivery Approval Email] Failed for ${boy.email}: ${err.message}`);
    }

    await createNotification({
        recipientId: boy._id,
        recipientType: 'delivery',
        title: `Application ${applicationStatus}`,
        message: applicationStatus === 'approved'
            ? 'Your delivery account has been approved by admin.'
            : `Your delivery account was rejected: ${boy.rejectionReason}`,
        type: 'system',
        data: { applicationStatus, reason: boy.rejectionReason || '' },
    });

    const refreshed = await DeliveryBoy.findById(boy._id).lean();
    res.status(200).json(new ApiResponse(
        200,
        { ...toAdminRider(req, refreshed), releasedOrders: released },
        `Application ${applicationStatus}${released.length ? `. ${released.length} open order${released.length === 1 ? ' needs' : 's need'} a new rider.` : ''}`,
    ));
});

/**
 * @desc    Edit a rider's details
 * @route   PUT /api/admin/delivery-boys/:id
 */
export const updateDeliveryBoy = asyncHandler(async (req, res) => {
    const { name, email, phone, address, vehicleType, vehicleNumber } = req.body;

    // Only check the fields actually being changed (an absent field must not match everyone).
    const clash = [email ? { email } : null, phone ? { phone } : null].filter(Boolean);
    if (clash.length && await DeliveryBoy.exists({ _id: { $ne: req.params.id }, $or: clash })) {
        throw new ApiError(409, 'Another rider already uses this email or phone');
    }

    const payload = Object.fromEntries(
        Object.entries({ name, email, phone, address, vehicleType, vehicleNumber }).filter(([, v]) => v !== undefined),
    );
    const boy = await DeliveryBoy.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true }).lean();
    if (!boy) throw new ApiError(404, 'Delivery boy not found');

    res.status(200).json(new ApiResponse(200, toAdminRider(req, boy), 'Delivery boy updated successfully'));
});

/**
 * @desc    Delete a rider: only with no open orders and no cash still to hand over
 * @route   DELETE /api/admin/delivery-boys/:id
 */
export const deleteDeliveryBoy = asyncHandler(async (req, res) => {
    const boy = await DeliveryBoy.findById(req.params.id);
    if (!boy) throw new ApiError(404, 'Delivery boy not found');

    const [activeAssignments, codCandidates] = await Promise.all([
        Order.countDocuments({
            isDeleted: { $ne: true },
            $or: [
                { deliveryBoyId: boy._id, status: { $in: ACTIVE_STATUSES } },
                { vendorItems: { $elemMatch: { deliveryBoyId: boy._id, status: { $in: ACTIVE_STATUSES } } } },
            ],
        }),
        Order.find(riderCodCandidateFilter(boy._id)).select(COD_METRICS_SELECT).lean(),
    ]);

    let unsettledOrders = 0;
    let unsettledTotal = 0;
    for (const o of codCandidates) {
        const cod = getRiderCodSummaryForOrder(o, boy._id);
        if (cod.unsettledAmount > 0) {
            unsettledOrders += 1;
            unsettledTotal = r2(unsettledTotal + cod.unsettledAmount);
        }
    }

    if (unsettledOrders > 0) {
        throw new ApiError(409, `${boy.name} still holds ${money(unsettledTotal)} cash from ${unsettledOrders} order${unsettledOrders === 1 ? '' : 's'}. Settle it on Cash Collection first.`);
    }
    if (activeAssignments > 0) {
        throw new ApiError(409, `${boy.name} has ${activeAssignments} open order${activeAssignments === 1 ? '' : 's'}. Deactivate the rider first; that frees the orders for someone else.`);
    }

    await DeliveryBoy.findByIdAndDelete(req.params.id);
    invalidateAccountStatusCache('delivery', boy._id);
    res.status(200).json(new ApiResponse(200, null, 'Delivery boy deleted successfully'));
});

/**
 * @desc    Cash a rider owes, and their settlement history
 * @route   GET /api/admin/delivery-boys/:id/cash
 */
export const getRiderCash = asyncHandler(async (req, res) => {
    const boy = await DeliveryBoy.findById(req.params.id).select('name phone').lean();
    if (!boy) throw new ApiError(404, 'Delivery boy not found');

    const [candidateOrders, history] = await Promise.all([
        Order.find(riderCodCandidateFilter(boy._id)).select(COD_METRICS_SELECT).sort({ updatedAt: 1 }).lean(),
        CashSettlement.find({ deliveryBoyId: boy._id }).sort({ createdAt: -1 }).limit(20).populate('settledBy', 'name email').lean(),
    ]);

    const orders = [];
    for (const o of candidateOrders) {
        const cod = getRiderCodSummaryForOrder(o, boy._id);
        if (cod.unsettledAmount <= 0) continue;
        orders.push({
            id: o._id,
            orderId: o.orderId,
            total: r2(cod.unsettledAmount),
            deliveredAt: o.deliveredAt || o.updatedAt,
            customer: o.shippingAddress?.name || '',
            unsettledVendorIds: cod.unsettledVendorIds,
        });
    }

    res.status(200).json(new ApiResponse(200, {
        rider: { id: boy._id, name: boy.name, phone: boy.phone },
        expectedAmount: r2(orders.reduce((s, o) => s + (Number(o.total) || 0), 0)),
        orders,
        history: history.map((h) => ({
            id: h._id,
            date: h.createdAt,
            orderCount: h.orderCount,
            expectedAmount: h.expectedAmount,
            receivedAmount: h.receivedAmount,
            shortfall: h.shortfall,
            reference: h.reference,
            notes: h.notes,
            settledBy: h.settledBy?.name || h.settledBy?.email || '',
        })),
    }, 'Rider cash fetched'));
});

/**
 * @desc    Record cash handed over by a rider.
 *          { amountReceived, reference?, notes?, acceptShortfall? }
 *          Settles every unsettled order at once, inside a transaction, so a
 *          double click can't count the same cash twice.
 * @route   POST /api/admin/delivery-boys/:id/settle-cash
 */
export const settleCash = asyncHandler(async (req, res) => {
    const boy = await DeliveryBoy.findById(req.params.id).select('name').lean();
    if (!boy) throw new ApiError(404, 'Delivery boy not found');

    const received = r2(req.body.amountReceived);
    const reference = String(req.body.reference || '').trim().slice(0, 100);
    const notes = String(req.body.notes || '').trim().slice(0, 500);
    const acceptShortfall = req.body.acceptShortfall === true;

    const candidateOrders = await Order.find(riderCodCandidateFilter(boy._id)).select(COD_METRICS_SELECT).lean();
    const entries = candidateOrders
        .map((order) => ({ order, cod: getRiderCodSummaryForOrder(order, boy._id) }))
        .filter((e) => e.cod.unsettledAmount > 0);
    if (!entries.length) throw new ApiError(400, `${boy.name} has no cash waiting to be handed over.`);
    const expected = r2(entries.reduce((s, e) => s + e.cod.unsettledAmount, 0));

    if (!(received >= 0)) throw new ApiError(400, 'Enter the amount you received.');
    if (received > expected + 0.009) throw new ApiError(400, `That's more than ${boy.name} owes (${money(expected)}).`);
    const shortfall = r2(Math.max(0, expected - received));
    if (shortfall > 0 && !acceptShortfall) {
        throw new ApiError(400, `${boy.name} owes ${money(expected)}. You entered ${money(received)}, ${money(shortfall)} short. Confirm the shortfall to record it.`);
    }
    if (shortfall > 0 && !notes) throw new ApiError(400, 'Add a note explaining the shortfall.');

    const ids = entries.map((e) => e.order._id);
    const session = await mongoose.startSession();
    let settlement;
    try {
        await session.withTransaction(async () => {
            [settlement] = await CashSettlement.create([{
                deliveryBoyId: boy._id,
                riderName: boy.name,
                orderIds: ids,
                orderCount: ids.length,
                expectedAmount: expected,
                receivedAmount: received,
                shortfall,
                reference,
                notes,
                settledBy: req.user?.id,
            }], { session });

            const settledAt = new Date();
            const docs = await Order.find({ _id: { $in: ids } }).session(session);
            const docById = new Map(docs.map((d) => [String(d._id), d]));

            for (const { order: cand, cod } of entries) {
                const doc = docById.get(String(cand._id));
                const liveCod = doc ? getRiderCodSummaryForOrder(doc, boy._id) : null;
                if (!doc || !liveCod || Math.abs(liveCod.unsettledAmount - cod.unsettledAmount) > 0.01 || liveCod.unsettledAmount <= 0) {
                    throw new ApiError(409, 'This cash was just settled by someone else. Refresh and check.');
                }

                const groups = Array.isArray(doc.vendorItems) ? doc.vendorItems : [];
                if (!groups.length) {
                    doc.isCashSettled = true;
                    doc.settledAt = settledAt;
                    doc.cashSettlementId = settlement._id;
                } else {
                    const settleVendorSet = new Set(liveCod.unsettledVendorIds);
                    for (const g of doc.vendorItems) {
                        if (settleVendorSet.has(String(g.vendorId))) {
                            g.isCashSettled = true;
                            g.settledAt = settledAt;
                            g.cashSettlementId = settlement._id;
                        }
                    }
                    const activeGroups = doc.vendorItems.filter((g) => g.status !== 'cancelled');
                    if (!activeGroups.length || activeGroups.every((g) => g.status === 'delivered' && isGroupCashSettled(doc, g))) {
                        doc.isCashSettled = true;
                        doc.settledAt = settledAt;
                        doc.cashSettlementId = settlement._id;
                    }
                }
                await doc.save({ session });
            }
            await DeliveryBoy.updateOne({ _id: boy._id }, { $inc: { cashCollected: received } }, { session });
        });
    } finally {
        await session.endSession();
    }

    createNotification({
        recipientId: boy._id,
        recipientType: 'delivery',
        title: 'Cash handed over',
        message: `${money(received)} for ${ids.length} order${ids.length === 1 ? '' : 's'} was recorded${shortfall ? ` (${money(shortfall)} short)` : ''}.`,
        type: 'system',
        data: { settlementId: String(settlement._id) },
    }).catch(() => {});

    const settledVendorIds = [
        ...new Set(
            entries.flatMap((e) => (e.order.vendorItems || []).map((g) => String(g.vendorId || '')).filter(Boolean)),
        ),
    ];
    emitCashSettledRealtime({ riderId: boy._id, vendorIds: settledVendorIds });

    res.status(200).json(new ApiResponse(
        200,
        { settlementId: settlement._id, modifiedCount: ids.length, expectedAmount: expected, settledAmount: received, shortfall },
        `Recorded ${money(received)} from ${boy.name} for ${ids.length} order${ids.length === 1 ? '' : 's'}${shortfall ? `, ${money(shortfall)} short` : ''}.`,
    ));
});
