import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import Order from '../../../models/Order.model.js';
import Product from '../../../models/Product.model.js';
import Vendor from '../../../models/Vendor.model.js';
import { loadSellerLines, summariseLines, payoutPreview, r2 } from '../../../services/sellerEarnings.service.js';
import { PAYMENT_CLEARED_FILTER } from '../../../services/orderLifecycle.service.js';
import { BANK_SELECT, bankSummary } from '../../../utils/fieldCrypto.js';

const PRODUCT_CARD = 'name image images price stock stockQuantity lowStockThreshold';

// GET /api/vendor/dashboard — everything the seller dashboard shows, counted on the server
// (so nothing is limited to the first page of products or orders).
export const getDashboard = asyncHandler(async (req, res) => {
    const vendorId = new mongoose.Types.ObjectId(req.user.id);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const since30 = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
    const mine = { $elemMatch: { vendorId } };

    const [
        vendor,
        orderCounts,
        monthStats,
        recentOrders,
        productCounts,
        restock,
        bestSellerRows,
        lines,
    ] = await Promise.all([
        Vendor.findById(vendorId).select(`storeName name status ${BANK_SELECT}`).lean(),
        // Orders that need the seller: accept (pending) or pack and ship (processing).
        Order.aggregate([
            { $match: { 'vendorItems.vendorId': vendorId, isDeleted: { $ne: true }, ...PAYMENT_CLEARED_FILTER } },
            { $unwind: '$vendorItems' },
            { $match: { 'vendorItems.vendorId': vendorId, 'vendorItems.status': { $in: ['pending', 'processing'] } } },
            { $group: { _id: '$vendorItems.status', n: { $sum: 1 } } },
        ]),
        // This month, cancelled orders left out.
        Order.aggregate([
            { $match: { 'vendorItems.vendorId': vendorId, isDeleted: { $ne: true }, ...PAYMENT_CLEARED_FILTER, createdAt: { $gte: monthStart } } },
            { $unwind: '$vendorItems' },
            { $match: { 'vendorItems.vendorId': vendorId, 'vendorItems.status': { $ne: 'cancelled' } } },
            { $group: { _id: null, orders: { $sum: 1 }, sales: { $sum: '$vendorItems.subtotal' } } },
        ]),
        Order.find({ vendorItems: mine, isDeleted: { $ne: true }, ...PAYMENT_CLEARED_FILTER }).sort({ createdAt: -1 }).limit(5)
            .select('orderId createdAt vendorItems.vendorId vendorItems.status vendorItems.subtotal vendorItems.items.quantity').lean(),
        Product.aggregate([
            { $match: { vendorId, isDeleted: { $ne: true } } },
            { $group: { _id: '$stock', n: { $sum: 1 } } },
        ]),
        Product.find({ vendorId, isDeleted: { $ne: true }, stock: { $in: ['low_stock', 'out_of_stock'] } })
            .sort({ stockQuantity: 1 }).limit(5).select(PRODUCT_CARD).lean(),
        // Best sellers: units sold in the last 30 days, cancelled orders left out.
        Order.aggregate([
            { $match: { 'vendorItems.vendorId': vendorId, isDeleted: { $ne: true }, ...PAYMENT_CLEARED_FILTER, createdAt: { $gte: since30 } } },
            { $unwind: '$vendorItems' },
            { $match: { 'vendorItems.vendorId': vendorId, 'vendorItems.status': { $ne: 'cancelled' } } },
            { $unwind: '$vendorItems.items' },
            { $group: { _id: '$vendorItems.items.productId', units: { $sum: '$vendorItems.items.quantity' } } },
            { $sort: { units: -1 } },
            { $limit: 5 },
        ]),
        loadSellerLines(vendorId),
    ]);

    const byStatus = Object.fromEntries(orderCounts.map((r) => [r._id, r.n]));
    const stockBy = Object.fromEntries(productCounts.map((r) => [r._id, r.n]));
    const totalProducts = productCounts.reduce((s, r) => s + r.n, 0);

    const bestProducts = await Product.find({ _id: { $in: bestSellerRows.map((r) => r._id) } }).select(PRODUCT_CARD).lean();
    const productById = new Map(bestProducts.map((p) => [String(p._id), p]));
    const bestSellers = bestSellerRows
        .map((r) => productById.get(String(r._id)) && { ...productById.get(String(r._id)), unitsSold: r.units })
        .filter(Boolean);

    const summary = summariseLines(lines);
    const next = await payoutPreview(lines.filter((l) => l.stage === 'ready'));

    res.status(200).json(new ApiResponse(200, {
        store: { name: vendor?.storeName || vendor?.name || '', status: vendor?.status },
        orders: {
            toAccept: byStatus.pending || 0,
            toShip: byStatus.processing || 0,
            thisMonth: monthStats[0]?.orders || 0,
            salesThisMonth: r2(monthStats[0]?.sales || 0),
        },
        recentOrders: recentOrders.map((o) => {
            const group = (o.vendorItems || []).find((v) => String(v.vendorId) === String(vendorId)) || {};
            return {
                id: String(o._id),
                orderId: o.orderId,
                createdAt: o.createdAt,
                status: group.status || 'pending',
                amount: r2(group.subtotal || 0),
                units: (group.items || []).reduce((s, i) => s + (Number(i.quantity) || 0), 0),
            };
        }),
        products: {
            total: totalProducts,
            lowStock: stockBy.low_stock || 0,
            outOfStock: stockBy.out_of_stock || 0,
            restock,
            bestSellers,
        },
        earnings: {
            lifetime: r2(summary.lifetimeEarnings),
            ready: r2(summary.ready),
            payable: r2(next.amount),
            minimumPayout: next.minimumPayout,
            onHold: r2(summary.onHold),
            nextReleaseAt: summary.nextReleaseAt,
            paid: r2(summary.paid),
        },
        bank: bankSummary(vendor),
    }, 'Dashboard fetched.'));
});
