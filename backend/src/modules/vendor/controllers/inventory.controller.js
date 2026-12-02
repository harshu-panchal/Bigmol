import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import Product from '../../../models/Product.model.js';
import Order from '../../../models/Order.model.js';
import { getSettings } from '../../../services/settings.service.js';

// How stock status works (same rule everywhere: product save, every order, cancellations, returns):
//   quantity <= 0           → out_of_stock
//   quantity <= threshold   → low_stock   (threshold = product's "Low stock alert at", else Admin → Settings → Products)
//   otherwise               → in_stock
// When an order moves a product into low / out of stock, the seller (and admin, if enabled) gets a notification.

const ONLINE_METHODS = ['card', 'emi', 'upi', 'wallet', 'bank', 'online'];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const entries = (m) => (m instanceof Map ? [...m.entries()] : Object.entries(m || {}));
const statusOf = (qty, threshold) => (qty <= 0 ? 'out_of_stock' : qty <= threshold ? 'low_stock' : 'in_stock');
// "123|rangeen" or "color=red|size=m" → "123 / rangeen" or "red / m"
const variantLabel = (key) => String(key).split('|').map((p) => p.split('=').pop()).filter(Boolean).join(' / ');

// GET /api/vendor/inventory/reports?status=all|low|out|attention
export const getInventoryReport = asyncHandler(async (req, res) => {
    const vendorId = new mongoose.Types.ObjectId(String(req.user.id));
    const defaultThreshold = Number((await getSettings()).products.lowStockThreshold ?? 10);
    const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [products, soldRows] = await Promise.all([
        Product.find({ vendorId })
            .select('name image price stockQuantity lowStockThreshold stock isActive isVisible variants.stockMap variants.prices')
            .lean(),
        Order.aggregate([
            {
                $match: {
                    'vendorItems.vendorId': vendorId,
                    status: { $nin: ['cancelled', 'returned'] },
                    isDeleted: { $ne: true },
                    // Unpaid online orders are not sales (stock comes back if they expire).
                    $nor: [{ paymentMethod: { $in: ONLINE_METHODS }, paymentStatus: { $in: ['pending', 'failed'] } }],
                },
            },
            { $unwind: '$vendorItems' },
            { $match: { 'vendorItems.vendorId': vendorId, 'vendorItems.status': { $ne: 'cancelled' } } },
            { $unwind: '$vendorItems.items' },
            {
                $group: {
                    _id: '$vendorItems.items.productId',
                    sold: { $sum: { $ifNull: ['$vendorItems.items.quantity', 1] } },
                    sold30: { $sum: { $cond: [{ $gte: ['$createdAt', since30] }, { $ifNull: ['$vendorItems.items.quantity', 1] }, 0] } },
                },
            },
        ]),
    ]);
    const soldBy = new Map(soldRows.map((r) => [String(r._id), r]));

    const all = products.map((p) => {
        const qty = Math.max(0, Number(p.stockQuantity || 0));
        const threshold = Number(p.lowStockThreshold ?? defaultThreshold);
        const price = Number(p.price || 0);
        const stockMap = entries(p.variants?.stockMap);
        const prices = new Map(entries(p.variants?.prices));

        // Value each option at its own price when it has one.
        const stockValue = stockMap.length
            ? stockMap.reduce((s, [k, n]) => s + Math.max(0, Number(n) || 0) * Number(prices.get(k) ?? price), 0)
            : qty * price;
        // Every option uses the same alert number as the product.
        const variantAlerts = stockMap
            .map(([k, n]) => ({ label: variantLabel(k), stock: Math.max(0, Number(n) || 0) }))
            .filter((v) => v.stock <= threshold)
            .sort((a, b) => a.stock - b.stock);

        const sold = soldBy.get(String(p._id)) || {};
        const perDay = Number(sold.sold30 || 0) / 30;
        return {
            id: String(p._id),
            name: p.name,
            image: p.image || '',
            live: p.isActive !== false && p.isVisible !== false,
            currentStock: qty,
            lowStockThreshold: threshold,
            usesDefaultThreshold: p.lowStockThreshold === undefined || p.lowStockThreshold === null,
            status: statusOf(qty, threshold),
            price,
            stockValue: r2(stockValue),
            sold: Number(sold.sold || 0),
            sold30: Number(sold.sold30 || 0),
            // At the last 30 days' pace; null when nothing sold recently.
            daysLeft: perDay > 0 ? Math.floor(qty / perDay) : null,
            variantAlerts,
        };
    });

    const summary = {
        totalProducts: all.length,
        totalUnits: all.reduce((s, r) => s + r.currentStock, 0),
        totalStockValue: r2(all.reduce((s, r) => s + r.stockValue, 0)),
        totalUnitsSold: all.reduce((s, r) => s + r.sold, 0),
        unitsSold30: all.reduce((s, r) => s + r.sold30, 0),
        lowStockItems: all.filter((r) => r.status === 'low_stock').length,
        outOfStockItems: all.filter((r) => r.status === 'out_of_stock').length,
        variantWarnings: all.filter((r) => r.status === 'in_stock' && r.variantAlerts.length).length,
        defaultThreshold,
    };

    const filter = String(req.query.status || (String(req.query.lowStockOnly) === 'true' ? 'attention' : 'all'));
    const rank = { out_of_stock: 0, low_stock: 1, in_stock: 2 };
    let rows = all;
    if (filter === 'low') rows = all.filter((r) => r.status === 'low_stock');
    else if (filter === 'out') rows = all.filter((r) => r.status === 'out_of_stock');
    else if (filter === 'attention') rows = all.filter((r) => r.status !== 'in_stock' || r.variantAlerts.length);
    // Most urgent first: sold out, then low, then by fewest days left.
    rows = [...rows].sort((a, b) =>
        rank[a.status] - rank[b.status] ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        a.name.localeCompare(b.name));

    res.status(200).json(new ApiResponse(200, { rows, summary }, 'Inventory report fetched.'));
});
