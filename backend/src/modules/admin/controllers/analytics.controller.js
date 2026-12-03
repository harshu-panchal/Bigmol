import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import Order from '../../../models/Order.model.js';
import User from '../../../models/User.model.js';
import Vendor from '../../../models/Vendor.model.js';
import Product from '../../../models/Product.model.js';
import { PAYMENT_CLEARED_FILTER } from '../../../services/orderLifecycle.service.js';

const REVENUE_MATCH_BASE = {
    isDeleted: { $ne: true },
    status: { $nin: ['cancelled', 'returned'] },
    ...PAYMENT_CLEARED_FILTER,
};

const parseCreatedAtRange = (startDate, endDate) => {
    if (!startDate && !endDate) return null;
    const range = {};
    if (startDate) {
        const sd = new Date(startDate);
        if (!Number.isNaN(sd.getTime())) range.$gte = sd;
    }
    if (endDate) {
        const ed = new Date(endDate);
        if (!Number.isNaN(ed.getTime())) range.$lte = new Date(ed.setHours(23, 59, 59, 999));
    }
    return Object.keys(range).length > 0 ? range : null;
};

// Bounded memory cache + in-flight deduplication for analytics
const analyticsCache = new Map();
const analyticsInFlight = new Map();
const ANALYTICS_MAX_ENTRIES = 100;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const withCache = async (key, fetcher) => {
    const now = Date.now();
    const cached = analyticsCache.get(key);
    if (cached && now - cached.timestamp < CACHE_TTL) {
        analyticsCache.delete(key);
        analyticsCache.set(key, cached);
        return cached.data;
    }
    if (cached) analyticsCache.delete(key);
    if (analyticsInFlight.has(key)) return analyticsInFlight.get(key);

    const promise = Promise.resolve(fetcher())
        .then((data) => {
            if (analyticsCache.size >= ANALYTICS_MAX_ENTRIES) {
                const oldestKey = analyticsCache.keys().next().value;
                if (oldestKey !== undefined) analyticsCache.delete(oldestKey);
            }
            analyticsCache.set(key, { timestamp: Date.now(), data });
            return data;
        })
        .finally(() => {
            analyticsInFlight.delete(key);
        });

    analyticsInFlight.set(key, promise);
    return promise;
};

// GET /api/admin/analytics/dashboard
export const getDashboardStats = asyncHandler(async (req, res) => {
    const { period = 'month' } = req.query;
    const cacheKey = `dashboard_${period}`;

    const analyticsData = await withCache(cacheKey, async () => {
        const now = new Date();
        const startDate = new Date();
        const prevStartDate = new Date();

        if (period === 'week') {
            startDate.setDate(now.getDate() - 7);
            prevStartDate.setDate(now.getDate() - 14);
        } else if (period === 'today') {
            startDate.setHours(0, 0, 0, 0);
            prevStartDate.setDate(now.getDate() - 1);
            prevStartDate.setHours(0, 0, 0, 0);
        } else {
            startDate.setMonth(now.getMonth() - 1);
            prevStartDate.setMonth(now.getMonth() - 2);
        }

        const revenueFilter = {
            status: REVENUE_MATCH_BASE.status,
            ...PAYMENT_CLEARED_FILTER,
        };

        const [orderFacets, userFacets, productFacets, totalVendors] = await Promise.all([
            Order.aggregate([
                { $match: { isDeleted: { $ne: true } } },
                {
                    $facet: {
                        total: [{ $count: 'count' }],
                        pending: [{ $match: { status: 'pending' } }, { $count: 'count' }],
                        currentRev: [
                            { $match: { ...revenueFilter, createdAt: { $gte: startDate } } },
                            { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
                        ],
                        prevRev: [
                            { $match: { ...revenueFilter, createdAt: { $gte: prevStartDate, $lt: startDate } } },
                            { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
                        ],
                    },
                },
            ]),
            User.aggregate([
                { $match: { role: 'customer' } },
                {
                    $facet: {
                        total: [{ $count: 'count' }],
                        current: [{ $match: { createdAt: { $gte: startDate } } }, { $count: 'count' }],
                        prev: [{ $match: { createdAt: { $gte: prevStartDate, $lt: startDate } } }, { $count: 'count' }],
                    },
                },
            ]),
            Product.aggregate([
                { $match: { isActive: true } },
                {
                    $facet: {
                        total: [{ $count: 'count' }],
                        current: [{ $match: { createdAt: { $gte: startDate } } }, { $count: 'count' }],
                        prev: [{ $match: { createdAt: { $gte: prevStartDate, $lt: startDate } } }, { $count: 'count' }],
                    },
                },
            ]),
            Vendor.countDocuments({ status: 'approved' }),
        ]);

        const o = orderFacets[0] || {};
        const u = userFacets[0] || {};
        const p = productFacets[0] || {};

        const totalOrders = o.total?.[0]?.count || 0;
        const pendingOrders = o.pending?.[0]?.count || 0;
        const currentRevenue = o.currentRev?.[0]?.total || 0;
        const prevRevenue = o.prevRev?.[0]?.total || 0;
        const currentOrders = o.currentRev?.[0]?.count || 0;
        const prevOrders = o.prevRev?.[0]?.count || 0;

        const totalUsers = u.total?.[0]?.count || 0;
        const currentCustomersCount = u.current?.[0]?.count || 0;
        const prevUsersCount = u.prev?.[0]?.count || 0;

        const totalProducts = p.total?.[0]?.count || 0;
        const currentProductsCount = p.current?.[0]?.count || 0;
        const prevProductsCount = p.prev?.[0]?.count || 0;

        const calculateChange = (current, previous) => {
            if (previous === 0) return current > 0 ? 100 : 0;
            return Math.round(((current - previous) / previous) * 100);
        };

        return {
            totalOrders,
            totalUsers,
            totalVendors,
            totalProducts,
            totalRevenue: currentRevenue,
            pendingOrders,
            revenueChange: calculateChange(currentRevenue, prevRevenue),
            ordersChange: calculateChange(currentOrders, prevOrders),
            customersChange: calculateChange(currentCustomersCount, prevUsersCount),
            productsChange: calculateChange(currentProductsCount, prevProductsCount),
        };
    });

    res.status(200).json(new ApiResponse(200, analyticsData, 'Dashboard stats fetched.'));
});

// GET /api/admin/analytics/revenue
export const getRevenueData = asyncHandler(async (req, res) => {
    const { period = 'monthly', startDate, endDate } = req.query;
    const cacheKey = `revenue_${period}_${startDate}_${endDate}`;

    const revenue = await withCache(cacheKey, async () => {
        const groupFormat = period === 'daily' ? '%Y-%m-%d' : period === 'weekly' ? '%Y-%U' : '%Y-%m';
        const match = { ...REVENUE_MATCH_BASE };
        const createdAt = parseCreatedAtRange(startDate, endDate);
        if (createdAt) match.createdAt = createdAt;

        const pipeline = [
            { $match: match },
            { $group: { _id: { $dateToString: { format: groupFormat, date: '$createdAt' } }, revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
        ];
        if (!startDate && !endDate) {
            pipeline.push({ $sort: { _id: -1 } }, { $limit: 12 });
        }
        pipeline.push({ $sort: { _id: 1 } });

        return await Order.aggregate(pipeline);
    });

    res.status(200).json(new ApiResponse(200, revenue, 'Revenue data fetched.'));
});

// GET /api/admin/analytics/order-status
export const getOrderStatusBreakdown = asyncHandler(async (req, res) => {
    const cacheKey = 'order_status_breakdown';

    const result = await withCache(cacheKey, async () => {
        const breakdown = await Order.aggregate([
            { $match: { isDeleted: { $ne: true } } },
            { $group: { _id: '$status', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
        ]);

        return breakdown.map(item => ({ status: item._id, count: item.count }));
    });

    res.status(200).json(new ApiResponse(200, result, 'Order status breakdown fetched.'));
});

// GET /api/admin/analytics/top-products
export const getTopProducts = asyncHandler(async (req, res) => {
    const topProducts = await withCache('top_products', () =>
        Order.aggregate([
            { $match: { ...REVENUE_MATCH_BASE } },
            { $unwind: '$items' },
            { $group: { _id: '$items.productId', totalSold: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } },
            { $sort: { totalSold: -1 } },
            { $limit: 5 },
            { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
            { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
            {
                $project: {
                    name: { $ifNull: ['$product.name', 'Unknown Product'] },
                    image: {
                        $ifNull: [{ $arrayElemAt: ['$product.images', 0] }, '$product.image']
                    },
                    totalSold: 1,
                    revenue: 1
                }
            },
        ])
    );

    res.status(200).json(new ApiResponse(200, topProducts, 'Top products fetched.'));
});

// GET /api/admin/analytics/customer-growth
export const getCustomerGrowth = asyncHandler(async (req, res) => {
    const { period = 'monthly' } = req.query;
    const growth = await withCache(`customer_growth_${period}`, () => {
        const groupFormat = period === 'daily' ? '%Y-%m-%d' : period === 'weekly' ? '%Y-%U' : '%Y-%m';
        return User.aggregate([
            { $match: { role: 'customer' } },
            { $group: { _id: { $dateToString: { format: groupFormat, date: '$createdAt' } }, newUsers: { $sum: 1 } } },
            { $sort: { _id: -1 } },
            { $limit: 12 },
            { $sort: { _id: 1 } },
        ]);
    });

    res.status(200).json(new ApiResponse(200, growth, 'Customer growth fetched.'));
});

// GET /api/admin/analytics/recent-orders
export const getRecentOrders = asyncHandler(async (req, res) => {
    const orders = await withCache('recent_orders', () =>
        Order.find({ isDeleted: { $ne: true } })
            .select('orderId userId total status paymentStatus paymentMethod createdAt shippingAddress.name')
            .populate('userId', 'name email')
            .sort({ createdAt: -1 })
            .limit(5)
            .lean()
    );

    res.status(200).json(new ApiResponse(200, orders, 'Recent orders fetched.'));
});

// GET /api/admin/analytics/sales
export const getSalesData = asyncHandler(async (req, res) => {
    const { period = 'monthly', startDate, endDate } = req.query;
    const sales = await withCache(`sales_${period}_${startDate || ''}_${endDate || ''}`, () => {
        const groupFormat = period === 'daily' ? '%Y-%m-%d' : period === 'weekly' ? '%Y-%U' : '%Y-%m';
        const match = { ...REVENUE_MATCH_BASE };
        const createdAt = parseCreatedAtRange(startDate, endDate);
        if (createdAt) match.createdAt = createdAt;

        const pipeline = [
            { $match: match },
            { $group: { _id: { $dateToString: { format: groupFormat, date: '$createdAt' } }, sales: { $sum: '$total' }, orders: { $sum: 1 } } },
        ];
        if (!startDate && !endDate) {
            pipeline.push({ $sort: { _id: -1 } }, { $limit: 12 });
        }
        pipeline.push({ $sort: { _id: 1 } });

        return Order.aggregate(pipeline);
    });

    res.status(200).json(new ApiResponse(200, sales, 'Sales data fetched.'));
});

// GET /api/admin/analytics/payment-breakdown
export const getPaymentBreakdown = asyncHandler(async (req, res) => {
    const result = await withCache('payment_breakdown', async () => {
        const breakdown = await Order.aggregate([
            { $match: { ...REVENUE_MATCH_BASE } },
            {
                $group: {
                    _id: '$paymentMethod',
                    count: { $sum: 1 },
                    total: { $sum: '$total' }
                }
            },
            { $sort: { total: -1 } }
        ]);

        return breakdown.reduce((acc, item) => {
            const method = item._id || 'unknown';
            acc[method] = { count: item.count, total: item.total };
            return acc;
        }, {});
    });

    res.status(200).json(new ApiResponse(200, result, 'Payment breakdown fetched.'));
});

// GET /api/admin/analytics/finance-summary
export const getFinancialSummary = asyncHandler(async (req, res) => {
    const { period = 'monthly', startDate, endDate } = req.query;
    const summary = await withCache(`finance_${period}_${startDate || ''}_${endDate || ''}`, () => {
        const groupFormat = period === 'daily' ? '%Y-%m-%d' : period === 'weekly' ? '%Y-%U' : '%Y-%m';
        const match = { ...REVENUE_MATCH_BASE };
        const createdAt = parseCreatedAtRange(startDate, endDate);
        if (createdAt) match.createdAt = createdAt;

        const pipeline = [
            { $match: match },
            {
                $group: {
                    _id: { $dateToString: { format: groupFormat, date: '$createdAt' } },
                    revenue: { $sum: '$total' },
                    subtotal: { $sum: '$subtotal' },
                    tax: { $sum: '$tax' },
                    delivery: { $sum: '$shipping' },
                    discount: { $sum: '$discount' },
                    orders: { $sum: 1 }
                }
            },
        ];
        if (!startDate && !endDate) {
            pipeline.push({ $sort: { _id: -1 } }, { $limit: 12 });
        }
        pipeline.push({ $sort: { _id: 1 } });

        return Order.aggregate(pipeline);
    });

    res.status(200).json(new ApiResponse(200, summary, 'Financial summary fetched.'));
});

// GET /api/admin/analytics/inventory-stats
export const getInventoryStats = asyncHandler(async (req, res) => {
    const stats = await withCache('inventory_stats', async () => {
        const [facets] = await Product.aggregate([
            {
                $facet: {
                    total: [{ $count: 'count' }],
                    outOfStock: [{ $match: { stock: 'out_of_stock' } }, { $count: 'count' }],
                    lowStock: [{ $match: { stock: 'low_stock' } }, { $count: 'count' }],
                    activeProducts: [{ $match: { isActive: true } }, { $count: 'count' }],
                },
            },
        ]);
        return {
            totalProducts: facets?.total?.[0]?.count || 0,
            outOfStock: facets?.outOfStock?.[0]?.count || 0,
            lowStock: facets?.lowStock?.[0]?.count || 0,
            activeProducts: facets?.activeProducts?.[0]?.count || 0,
        };
    });

    res.status(200).json(new ApiResponse(200, stats, 'Inventory stats fetched.'));
});

/**
 * @desc    Get profit and loss data
 * @route   GET /api/admin/analytics/profit-loss
 * @access  Private (Admin)
 */
export const getProfitLoss = asyncHandler(async (req, res) => {
    const { period = 'monthly', startDate, endDate } = req.query;
    const report = await withCache(`profit_loss_${period}_${startDate || ''}_${endDate || ''}`, () => {
        const groupFormat = period === 'daily' ? '%Y-%m-%d' : period === 'weekly' ? '%Y-%U' : '%Y-%m';
        const match = { isDeleted: { $ne: true }, status: 'delivered', ...PAYMENT_CLEARED_FILTER };
        const createdAt = parseCreatedAtRange(startDate, endDate);
        if (createdAt) match.createdAt = createdAt;

        return Order.aggregate([
            { $match: match },
            {
                $group: {
                    _id: { $dateToString: { format: groupFormat, date: '$createdAt' } },
                    revenue: { $sum: '$total' },
                    tax: { $sum: '$tax' },
                    shipping: { $sum: '$shipping' },
                    discount: { $sum: '$discount' },
                    orders: { $sum: 1 }
                }
            },
            {
                $project: {
                    period: '$_id',
                    revenue: 1,
                    tax: 1,
                    shipping: 1,
                    discount: 1,
                    orders: 1,
                    // Simplified Profit calculation as per plan
                    grossProfit: { $subtract: ['$revenue', { $add: ['$tax', '$shipping'] }] }
                }
            },
            { $sort: { period: 1 } }
        ]);
    });

    res.status(200).json(new ApiResponse(200, report, 'Profit and loss data fetched.'));
});

/**
 * @desc    Get order trends (hourly/daily/monthly)
 * @route   GET /api/admin/analytics/order-trends
 * @access  Private (Admin)
 */
export const getOrderTrends = asyncHandler(async (req, res) => {
    const { period = 'daily' } = req.query;

    const trends = await withCache(`order_trends_${period}`, () => {
        let groupFormat = '%Y-%m-%d';
        if (period === 'hourly') groupFormat = '%Y-%m-%d %H:00';
        else if (period === 'monthly') groupFormat = '%Y-%m';

        return Order.aggregate([
            { $match: { isDeleted: { $ne: true } } },
            {
                $group: {
                    _id: {
                        status: '$status',
                        date: { $dateToString: { format: groupFormat, date: '$createdAt' } }
                    },
                    count: { $sum: 1 }
                }
            },
            {
                $group: {
                    _id: '$_id.date',
                    statuses: {
                        $push: {
                            status: '$_id.status',
                            count: '$count'
                        }
                    },
                    total: { $sum: '$count' }
                }
            },
            { $sort: { _id: 1 } }
        ]);
    });

    res.status(200).json(new ApiResponse(200, trends, 'Order trends fetched.'));
});
