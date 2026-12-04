import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import Commission from '../../../models/Commission.model.js';
import Settlement from '../../../models/Settlement.model.js';
import { createNotification } from '../../../services/notification.service.js';
import {
    loadSellerLines,
    loadAllSellerLines,
    classifyCommissions,
    summariseLines,
    payoutPreview,
    computePayoutPreview,
    r2,
} from '../../../services/sellerEarnings.service.js';
import { getSettings } from '../../../services/settings.service.js';
import { BANK_SELECT as BANK_FIELDS, readBankDetails, payoutsHeldUntil } from '../../../utils/fieldCrypto.js';
const METHODS = ['bank_transfer', 'upi', 'cheque', 'other'];

// GET /api/admin/payouts — every seller with money: ready / on hold / paid.
export const listPayouts = asyncHandler(async (req, res) => {
    const vendorIds = await Commission.distinct('vendorId', { status: { $ne: 'cancelled' } });
    if (!vendorIds.length) {
        return res.status(200).json(new ApiResponse(200, { sellers: [], totals: { payable: 0, onHold: 0, paid: 0 } }, 'Payouts fetched.'));
    }

    const [vendors, lastPayouts, linesByVendor, settings] = await Promise.all([
        Vendor.find({ _id: { $in: vendorIds } }).select(`storeName name email status ${BANK_FIELDS}`).lean(),
        Settlement.aggregate([
            { $match: { vendorId: { $in: vendorIds }, status: 'completed' } },
            { $sort: { createdAt: -1 } },
            { $group: { _id: '$vendorId', at: { $first: '$createdAt' }, amount: { $first: '$amount' } } },
        ]),
        loadAllSellerLines(vendorIds),
        getSettings(),
    ]);

    const payoutSettings = settings.payouts || {};
    const lastBy = new Map(lastPayouts.map((p) => [String(p._id), p]));

    const rows = vendors.map((v) => {
        const lines = linesByVendor.get(String(v._id)) || [];
        const summary = summariseLines(lines);
        const preview = computePayoutPreview(lines.filter((l) => l.stage === 'ready'), payoutSettings);
        const bank = readBankDetails(v);
        return {
            vendorId: String(v._id),
            storeName: v.storeName || v.name,
            email: v.email,
            status: v.status,
            ready: summary.ready,
            payable: preview.amount,
            onHold: summary.onHold,
            nextReleaseAt: summary.nextReleaseAt,
            paid: summary.paid,
            bankReady: Boolean(bank.accountNumber && bank.ifscCode && bank.accountName),
            upiReady: Boolean(bank.upiId),
            bankChangedAt: v.bankDetailsUpdatedAt || null,
            payoutsHeldUntil: payoutsHeldUntil(v),
            lastPayout: lastBy.get(String(v._id)) || null,
            belowMinimum: preview.amount > 0 && preview.amount < preview.minimumPayout,
        };
    });
    rows.sort((a, b) => b.payable - a.payable);
    const totals = rows.reduce((t, r) => ({
        payable: r2(t.payable + Math.max(0, r.payable)),
        onHold: r2(t.onHold + r.onHold),
        paid: r2(t.paid + r.paid),
    }), { payable: 0, onHold: 0, paid: 0 });
    res.status(200).json(new ApiResponse(200, { sellers: rows, totals }, 'Payouts fetched.'));
});

// GET /api/admin/payouts/:vendorId — ready lines, deductions and bank details for paying.
export const getVendorPayout = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.vendorId)) throw new ApiError(404, 'Seller not found.');
    const vendor = await Vendor.findById(req.params.vendorId).select(`storeName name email phone ${BANK_FIELDS}`).lean();
    if (!vendor) throw new ApiError(404, 'Seller not found.');
    const lines = await loadSellerLines(vendor._id);
    const ready = lines.filter((l) => l.stage === 'ready');
    const history = await Settlement.find({ vendorId: vendor._id }).sort({ createdAt: -1 }).limit(50).lean();
    res.status(200).json(new ApiResponse(200, {
        vendor: { id: String(vendor._id), storeName: vendor.storeName || vendor.name, email: vendor.email, phone: vendor.phone },
        // Admin needs the full account / UPI ID to make the transfer.
        bank: readBankDetails(vendor),
        bankChangedAt: vendor.bankDetailsUpdatedAt || null,
        payoutsHeldUntil: payoutsHeldUntil(vendor),
        summary: summariseLines(lines),
        ready,
        onHold: lines.filter((l) => l.stage === 'on_hold'),
        preview: await payoutPreview(ready),
        history,
    }, 'Seller payout fetched.'));
});

// POST /api/admin/payouts/:vendorId { paymentMethod, transactionId, notes }
// Records a payout made outside the app (bank / UPI) for everything currently ready.
export const payVendor = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.vendorId)) throw new ApiError(404, 'Seller not found.');
    const paymentMethod = METHODS.includes(req.body?.paymentMethod) ? req.body.paymentMethod : 'bank_transfer';
    const transactionId = String(req.body?.transactionId || '').trim().slice(0, 100);
    const notes = String(req.body?.notes || '').trim().slice(0, 500);
    if (!transactionId) throw new ApiError(400, 'Enter the bank / UPI reference of the transfer.');

    const vendor = await Vendor.findById(req.params.vendorId).select(`storeName name ${BANK_FIELDS}`).lean();
    if (!vendor) throw new ApiError(404, 'Seller not found.');
    const bank = readBankDetails(vendor);
    if (paymentMethod === 'bank_transfer' && !(bank.accountNumber && bank.ifscCode && bank.accountName)) {
        throw new ApiError(400, 'This seller has not added bank details yet.');
    }
    if (paymentMethod === 'upi' && !bank.upiId) {
        throw new ApiError(400, 'This seller has not added a UPI ID yet.');
    }
    const heldUntil = payoutsHeldUntil(vendor);
    if (heldUntil) {
        throw new ApiError(400, `This seller changed their payout details recently. Payouts are paused until ${heldUntil.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`);
    }
    if (await Settlement.exists({ vendorId: vendor._id, transactionId })) {
        throw new ApiError(409, 'A payout with this reference is already recorded.');
    }

    const session = await mongoose.startSession();
    let settlement;
    let finalPreview = null;
    try {
        await session.withTransaction(async () => {
            const txCommDocs = await Commission.find({ vendorId: vendor._id, status: 'pending' })
                .populate('orderId', 'orderId status paymentMethod paymentStatus deliveredAt statusHistory vendorItems.vendorId vendorItems.status vendorItems.deliveredAt')
                .sort({ createdAt: -1 })
                .session(session)
                .lean();
            const classified = await classifyCommissions(vendor._id, txCommDocs);
            const ready = classified.filter((l) => l.stage === 'ready');
            const preview = await payoutPreview(ready);
            if (!ready.length || preview.amount <= 0) throw new ApiError(400, 'Nothing is ready to pay for this seller.');
            if (preview.amount < preview.minimumPayout) throw new ApiError(400, `Payable amount ₹${preview.amount} is below the minimum payout of ₹${preview.minimumPayout}.`);

            const ids = ready.map((l) => new mongoose.Types.ObjectId(l.id));
            finalPreview = preview;

            [settlement] = await Settlement.create([{
                vendorId: vendor._id,
                commissionIds: ids,
                orderCount: preview.orderCount,
                grossSales: preview.grossSales,
                commission: preview.commission,
                earnings: preview.earnings,
                gstOnCommission: preview.gstOnCommission,
                tcs: preview.tcs,
                tds: preview.tds,
                amount: preview.amount,
                rates: preview.rates,
                paymentMethod,
                transactionId,
                notes,
                bankSnapshot: {
                    accountName: bank.accountName,
                    bankName: bank.bankName,
                    ifscCode: bank.ifscCode,
                    accountLast4: String(bank.accountNumber || '').slice(-4),
                },
                paidBy: req.user?.id,
            }], { session });
            // Only still-pending lines: if anything changed meanwhile, stop instead of double paying.
            const upd = await Commission.updateMany(
                { _id: { $in: ids }, vendorId: vendor._id, status: 'pending' },
                { $set: { status: 'paid', paidAt: new Date(), settlementId: settlement._id } },
                { session },
            );
            if (upd.modifiedCount !== ids.length) throw new ApiError(409, 'Some earnings changed while paying. Refresh and try again.');
        });
    } catch (txErr) {
        if (txErr?.code === 11000) {
            throw new ApiError(409, 'A payout with this reference is already recorded.');
        }
        throw txErr;
    } finally {
        await session.endSession();
    }

    createNotification({
        recipientId: vendor._id,
        recipientType: 'vendor',
        title: 'Payout sent',
        message: `₹${finalPreview.amount.toLocaleString('en-IN')} for ${finalPreview.orderCount} order${finalPreview.orderCount === 1 ? '' : 's'} was paid (ref ${transactionId}).`,
        type: 'system',
        data: { settlementId: String(settlement._id), kind: 'payout' },
    }).catch(() => {});

    res.status(201).json(new ApiResponse(201, settlement, 'Payout recorded.'));
});

// GET /api/admin/payouts-history?vendorId=
export const listSettlements = asyncHandler(async (req, res) => {
    const filter = mongoose.isValidObjectId(req.query.vendorId) ? { vendorId: req.query.vendorId } : {};
    const settlements = await Settlement.find(filter).populate('vendorId', 'storeName name').sort({ createdAt: -1 }).limit(500).lean();
    res.status(200).json(new ApiResponse(200, settlements.map((s) => ({
        ...s,
        storeName: s.vendorId?.storeName || s.vendorId?.name || 'Seller',
        vendorId: s.vendorId?._id || s.vendorId,
    })), 'Payout history fetched.'));
});
