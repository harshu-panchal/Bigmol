import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import Order from '../../../models/Order.model.js';
import Product from '../../../models/Product.model.js';

const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/admin/reports/sales
export const getSalesReport = asyncHandler(async (req, res) => {
    const {
        page = 1,
        limit = 20,
        status = 'delivered',
        startDate,
        endDate,
        search
    } = req.query;

    const numericPage = Math.max(1, Number.parseInt(page, 10) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
    const skip = (numericPage - 1) * numericLimit;

    const filter = { isDeleted: { $ne: true } };
    if (status && status !== 'all') filter.status = status;
    if (startDate || endDate) {
        const createdAt = {};
        if (startDate) {
            const sd = new Date(startDate);
            if (!Number.isNaN(sd.getTime())) createdAt.$gte = sd;
        }
        if (endDate) {
            const ed = new Date(endDate);
            if (!Number.isNaN(ed.getTime())) createdAt.$lte = new Date(ed.setHours(23, 59, 59, 999));
        }
        if (Object.keys(createdAt).length > 0) filter.createdAt = createdAt;
    }
    if (search) {
        const regex = new RegExp(escapeRegex(search), 'i');
        filter.$or = [
            { orderId: regex },
            { 'shippingAddress.name': regex },
            { 'shippingAddress.email': regex },
        ];
    }

    const [orders, total, totalsAgg] = await Promise.all([
        Order.find(filter)
            .populate('userId', 'name email phone')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Order.countDocuments(filter),
        Order.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: null,
                    totalSales: { $sum: { $ifNull: ['$total', 0] } },
                    totalOrders: { $sum: 1 },
                },
            },
        ]),
    ]);

    const totals = totalsAgg?.[0] || { totalSales: 0, totalOrders: 0 };
    const summary = {
        totalSales: Number(totals.totalSales) || 0,
        totalOrders: Number(totals.totalOrders) || 0,
        averageOrderValue:
            (Number(totals.totalOrders) || 0) > 0
                ? (Number(totals.totalSales) || 0) / Number(totals.totalOrders)
                : 0,
    };

    res.status(200).json(
        new ApiResponse(
            200,
            {
                orders,
                total,
                page: numericPage,
                pages: Math.ceil(total / numericLimit),
                summary,
            },
            'Sales report fetched.'
        )
    );
});

// GET /api/admin/reports/inventory
export const getInventoryReport = asyncHandler(async (req, res) => {
    const { page = 1, limit = 50, search, status } = req.query;
    const numericPage = Number.parseInt(page, 10) || 1;
    const numericLimit = Number.parseInt(limit, 10) || 50;
    const skip = (numericPage - 1) * numericLimit;

    const filter = {};
    if (search) filter.$text = { $search: search };
    if (status && status !== 'all') filter.stock = status;

    const [products, total, summaryAgg] = await Promise.all([
        Product.find(filter)
            .populate('categoryId', 'name')
            .populate('brandId', 'name')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Product.countDocuments(filter),
        Product.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: null,
                    totalProducts: { $sum: 1 },
                    activeProducts: {
                        $sum: {
                            $cond: [{ $ne: ['$isActive', false] }, 1, 0]
                        }
                    },
                    lowStock: {
                        $sum: {
                            $cond: [{ $eq: ['$stock', 'low_stock'] }, 1, 0]
                        }
                    },
                    outOfStock: {
                        $sum: {
                            $cond: [{ $eq: ['$stock', 'out_of_stock'] }, 1, 0]
                        }
                    },
                    totalValue: {
                        $sum: {
                            $multiply: [
                                { $ifNull: ['$price', 0] },
                                { $ifNull: ['$stockQuantity', 0] },
                            ]
                        }
                    },
                }
            }
        ]),
    ]);

    const aggregated = summaryAgg?.[0] || {};
    const summary = {
        totalProducts: Number(aggregated.totalProducts) || 0,
        activeProducts: Number(aggregated.activeProducts) || 0,
        lowStock: Number(aggregated.lowStock) || 0,
        outOfStock: Number(aggregated.outOfStock) || 0,
        totalValue: Number(aggregated.totalValue) || 0,
    };

    res.status(200).json(
        new ApiResponse(
            200,
            {
                products,
                total,
                page: numericPage,
                pages: Math.ceil(total / numericLimit),
                summary,
            },
            'Inventory report fetched.'
        )
    );
});

// GET /api/admin/reports/shipping?startDate=&endDate=
// Per seller: delivery charged to customers vs. what the courier billed, for orders that went out.
export const getShippingReport = asyncHandler(async (req, res) => {
    const match = { status: { $ne: 'cancelled' } };
    const { startDate, endDate } = req.query;
    if (startDate || endDate) {
        match.createdAt = {};
        if (startDate && !Number.isNaN(new Date(startDate).getTime())) match.createdAt.$gte = new Date(startDate);
        if (endDate && !Number.isNaN(new Date(endDate).getTime())) match.createdAt.$lte = new Date(`${String(endDate).slice(0, 10)}T23:59:59.999Z`);
    }

    const rows = await Order.aggregate([
        { $match: match },
        { $unwind: '$vendorItems' },
        { $match: { 'vendorItems.status': { $ne: 'cancelled' } } },
        {
            $group: {
                _id: '$vendorItems.vendorId',
                vendorName: { $first: '$vendorItems.vendorName' },
                orders: { $sum: 1 },
                charged: { $sum: { $ifNull: ['$vendorItems.shipping', 0] } },
                codFees: { $sum: { $ifNull: ['$vendorItems.codCharge', 0] } },
                freeOrders: { $sum: { $cond: [{ $lte: [{ $ifNull: ['$vendorItems.shipping', 0] }, 0] }, 1, 0] } },
                booked: { $sum: { $cond: [{ $ifNull: ['$vendorItems.shipment.awb', false] }, 1, 0] } },
                courierCost: { $sum: { $ifNull: ['$vendorItems.shipment.courierCharge', 0] } },
                withCourierCost: { $sum: { $cond: [{ $gt: [{ $ifNull: ['$vendorItems.shipment.courierCharge', 0] }, 0] }, 1, 0] } },
                chargedOnCosted: {
                    $sum: { $cond: [{ $gt: [{ $ifNull: ['$vendorItems.shipment.courierCharge', 0] }, 0] }, { $ifNull: ['$vendorItems.shipping', 0] }, 0] },
                },
            },
        },
        { $sort: { orders: -1 } },
    ]);

    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const sellers = rows.map((r) => ({
        vendorId: r._id,
        vendorName: r.vendorName || 'Seller',
        orders: r.orders,
        freeOrders: r.freeOrders,
        charged: r2(r.charged),
        codFees: r2(r.codFees),
        booked: r.booked,
        courierCost: r2(r.courierCost),
        // Only parcels whose courier bill is known are compared, so missing bills don't look like profit.
        comparedParcels: r.withCourierCost,
        difference: r2(r.chargedOnCosted - r.courierCost),
    }));
    const totals = sellers.reduce((t, s) => ({
        orders: t.orders + s.orders,
        charged: r2(t.charged + s.charged),
        codFees: r2(t.codFees + s.codFees),
        courierCost: r2(t.courierCost + s.courierCost),
        difference: r2(t.difference + s.difference),
    }), { orders: 0, charged: 0, codFees: 0, courierCost: 0, difference: 0 });

    res.status(200).json(new ApiResponse(200, { sellers, totals }, 'Shipping report fetched.'));
});
