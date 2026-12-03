import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import User from '../../../models/User.model.js';
import Order from '../../../models/Order.model.js';
import Address from '../../../models/Address.model.js';
import { invalidateAccountStatusCache } from '../../../middlewares/authorize.js';

const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// What a customer has really spent: orders that weren't cancelled or returned,
// and were either paid online or delivered as cash on delivery.
const SPENT_CONDITION = {
    $and: [
        { $not: [{ $in: ['$status', ['cancelled', 'returned']] }] },
        {
            $or: [
                { $in: ['$paymentStatus', ['paid', 'partially_refunded']] },
                { $and: [{ $in: ['$paymentMethod', ['cod', 'cash']] }, { $eq: ['$status', 'delivered'] }] },
            ],
        },
    ],
};

// Per-customer order stats. Orders = everything not cancelled; cancelled are counted apart.
const customerStats = (userIds) => Order.aggregate([
    { $match: { userId: { $in: userIds }, isDeleted: { $ne: true } } },
    {
        $group: {
            _id: '$userId',
            orders: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, 1] } },
            cancelledOrders: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
            totalSpent: { $sum: { $cond: [SPENT_CONDITION, '$total', 0] } },
            lastOrderDate: { $max: '$createdAt' },
        },
    },
]);

// Never send device push tokens to the admin pages.
const publicCustomer = (doc) => {
    const { fcmTokens, password, ...rest } = doc;
    return rest;
};

/**
 * @desc    Get all customers with pagination and filters
 * @route   GET /api/admin/customers
 * @access  Private (Admin)
 */
export const getAllCustomers = asyncHandler(async (req, res) => {
    const { status, search, page = 1, limit = 10, sort = 'newest' } = req.query;
    const numericPage = Number(page) || 1;
    const numericLimit = Number(limit) || 10;

    const filter = { role: 'customer' };
    if (status) filter.isActive = status === 'active';

    const term = String(search || '').trim();
    if (term) {
        const rx = new RegExp(escapeRegex(term), 'i');
        filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
    }

    const skip = (numericPage - 1) * numericLimit;
    const total = await User.countDocuments(filter);

    let customers;
    if (['spent', 'orders', 'lastOrder'].includes(sort)) {
        // Sorting by order stats needs the stats for every matching customer.
        const ids = (await User.find(filter).select('_id').lean()).map((u) => u._id);
        const stats = new Map((await customerStats(ids)).map((st) => [String(st._id), st]));
        const key = sort === 'spent' ? 'totalSpent' : sort === 'orders' ? 'orders' : 'lastOrderDate';
        const value = (id) => {
            const v = stats.get(String(id))?.[key];
            return key === 'lastOrderDate' ? (v ? new Date(v).getTime() : 0) : Number(v) || 0;
        };
        const pageIds = ids.sort((a, b) => value(b) - value(a)).slice(skip, skip + numericLimit);
        const docs = await User.find({ _id: { $in: pageIds } }).select('-password -otp -otpExpiry -resetOtp -resetOtpExpiry -refreshTokenHash -refreshTokenExpiresAt').lean();
        const byId = new Map(docs.map((d) => [String(d._id), d]));
        customers = pageIds.map((id) => byId.get(String(id))).filter(Boolean);
    } else {
        customers = await User.find(filter).select('-password -otp -otpExpiry -resetOtp -resetOtpExpiry -refreshTokenHash -refreshTokenExpiresAt').sort({ createdAt: sort === 'oldest' ? 1 : -1 }).skip(skip).limit(numericLimit).lean();
    }

    const customerIds = customers.map((customer) => customer._id);
    const [statsByUser, addressesByUser] = await Promise.all([
        customerStats(customerIds),
        Address.find({ userId: { $in: customerIds } }).sort({ isDefault: -1, createdAt: -1 }).lean(),
    ]);

    const statsMap = new Map(statsByUser.map((st) => [String(st._id), st]));
    const addressesMap = new Map();
    for (const address of addressesByUser) {
        const userId = String(address.userId);
        addressesMap.set(userId, [...(addressesMap.get(userId) || []), address]);
    }

    const customersWithStats = customers.map((customer) => {
        const st = statsMap.get(String(customer._id)) || {};
        return {
            ...publicCustomer(customer),
            orders: st.orders || 0,
            cancelledOrders: st.cancelledOrders || 0,
            totalSpent: r2(st.totalSpent),
            lastOrderDate: st.lastOrderDate || null,
            addresses: addressesMap.get(String(customer._id)) || [],
        };
    });

    res.status(200).json(
        new ApiResponse(200, {
            customers: customersWithStats,
            pagination: { total, page: numericPage, limit: numericLimit, pages: Math.ceil(total / numericLimit) },
        }, 'Customers fetched successfully')
    );
});

/**
 * @desc    Get customer details with order summary
 * @route   GET /api/admin/customers/:id
 * @access  Private (Admin)
 */
export const getCustomerById = asyncHandler(async (req, res) => {
    const customer = await User.findOne({ _id: req.params.id, role: 'customer' }).select('-password -otp -otpExpiry -resetOtp -resetOtpExpiry -refreshTokenHash -refreshTokenExpiresAt').lean();

    if (!customer) {
        throw new ApiError(404, 'Customer not found');
    }

    const [orderStats, addresses] = await Promise.all([
        customerStats([customer._id]).then((rows) => rows.map((st) => ({ ...st, totalOrders: st.orders }))),
        Address.find({ userId: customer._id })
            .sort({ isDefault: -1, createdAt: -1 })
            .lean(),
    ]);

    const stats = orderStats.length > 0 ? orderStats[0] : {
        totalOrders: 0,
        cancelledOrders: 0,
        totalSpent: 0,
        lastOrderDate: null
    };

    res.status(200).json(
        new ApiResponse(200, {
            ...publicCustomer(customer),
            orders: stats.totalOrders,
            cancelledOrders: stats.cancelledOrders || 0,
            totalSpent: r2(stats.totalSpent),
            lastOrderDate: stats.lastOrderDate,
            addresses
        }, 'Customer details fetched successfully')
    );
});

/**
 * @desc    Toggle customer active status
 * @route   PATCH /api/admin/customers/:id/status
 * @access  Private (Admin)
 */
export const updateCustomerStatus = asyncHandler(async (req, res) => {
    const { isActive } = req.body;
    const reason = String(req.body.reason || '').trim().slice(0, 300);

    if (typeof isActive !== 'boolean') {
        throw new ApiError(400, 'isActive status must be a boolean');
    }

    const update = isActive
        ? { $set: { isActive: true }, $unset: { blockReason: '', blockedAt: '' } }
        // Blocking also ends their saved login, so they're signed out straight away.
        : { $set: { isActive: false, blockReason: reason, blockedAt: new Date() }, $unset: { refreshTokenHash: '', refreshTokenExpiresAt: '' } };
    const customer = await User.findOneAndUpdate({ _id: req.params.id, role: 'customer' }, update, { new: true }).lean();

    if (!customer) {
        throw new ApiError(404, 'Customer not found');
    }

    invalidateAccountStatusCache('customer', customer._id);

    res.status(200).json(
        new ApiResponse(200, publicCustomer(customer), isActive ? 'Customer unblocked' : 'Customer blocked and signed out')
    );
});

/**
 * @desc    Update customer details
 * @route   PUT /api/admin/customers/:id
 * @access  Private (Admin)
 */
export const updateCustomerDetail = asyncHandler(async (req, res) => {
    const update = {};
    if (req.body.name !== undefined) update.name = String(req.body.name).trim().replace(/\s+/g, ' ');
    if (req.body.phone !== undefined) update.phone = String(req.body.phone || '').replace(/\D/g, '').slice(-10);

    const customer = await User.findOneAndUpdate(
        { _id: req.params.id, role: 'customer' },
        update,
        { new: true, runValidators: true }
    ).lean();

    if (!customer) {
        throw new ApiError(404, 'Customer not found');
    }

    invalidateAccountStatusCache('customer', customer._id);

    res.status(200).json(
        new ApiResponse(200, publicCustomer(customer), 'Customer updated successfully')
    );
});

/**
 * @desc    Delete a customer address
 * @route   DELETE /api/admin/customers/:customerId/addresses/:addressId
 * @access  Private (Admin)
 */
export const deleteCustomerAddress = asyncHandler(async (req, res) => {
    const { customerId, addressId } = req.params;

    const customer = await User.findOne({ _id: customerId, role: 'customer' }).select('_id');
    if (!customer) {
        throw new ApiError(404, 'Customer not found');
    }

    const address = await Address.findOneAndDelete({ _id: addressId, userId: customerId });
    if (!address) {
        throw new ApiError(404, 'Address not found');
    }

    res.status(200).json(
        new ApiResponse(200, null, 'Address deleted successfully')
    );
});

/**
 * @desc    Get customer orders (paginated)
 * @route   GET /api/admin/customers/:id/orders
 * @access  Private (Admin)
 */
export const getCustomerOrders = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, status } = req.query;
    const numericPage = Number(page) || 1;
    const numericLimit = Number(limit) || 20;
    const skip = (numericPage - 1) * numericLimit;

    const customer = await User.findOne({ _id: req.params.id, role: 'customer' }).select('_id');
    if (!customer) {
        throw new ApiError(404, 'Customer not found');
    }

    const filter = {
        userId: customer._id,
        isDeleted: { $ne: true },
    };

    if (status) {
        filter.status = status;
    }

    const [orders, total] = await Promise.all([
        Order.find(filter)
            .populate('userId', 'name email phone')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Order.countDocuments(filter),
    ]);

    res.status(200).json(
        new ApiResponse(200, {
            orders,
            pagination: {
                total,
                page: numericPage,
                limit: numericLimit,
                pages: Math.ceil(total / numericLimit),
            },
        }, 'Customer orders fetched successfully')
    );
});

/**
 * @desc    Get customer transactions (paginated)
 * @route   GET /api/admin/customers/transactions
 * @access  Private (Admin)
 */
export const getCustomerTransactions = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search, status = 'all', paymentMethod, startDate, endDate } = req.query;
    const numericPage = Number(page) || 1;
    const numericLimit = Number(limit) || 20;
    const skip = (numericPage - 1) * numericLimit;

    const filter = {
        userId: { $ne: null },
        isDeleted: { $ne: true },
    };

    if (paymentMethod && paymentMethod !== 'all') {
        filter.paymentMethod = paymentMethod;
    }

    if (startDate || endDate) {
        filter.createdAt = {};
        if (startDate) filter.createdAt.$gte = new Date(startDate);
        if (endDate) filter.createdAt.$lte = new Date(new Date(endDate).setHours(23, 59, 59, 999));
    }

    if (status === 'completed') {
        filter.$or = [{ paymentStatus: 'paid' }, { paymentStatus: 'refunded' }];
    } else if (status === 'pending') {
        filter.paymentStatus = 'pending';
        filter.status = { $ne: 'cancelled' };
    } else if (status === 'failed') {
        filter.$or = [{ paymentStatus: 'failed' }, { status: 'cancelled' }];
    }

    if (search) {
        const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
        const matchedUsers = await User.find({
            role: 'customer',
            $or: [{ name: regex }, { email: regex }, { phone: regex }],
        }).select('_id').limit(300).lean();
        const matchedUserIds = matchedUsers.map((u) => u._id);

        const searchOr = [
            { orderId: regex },
            { 'shippingAddress.name': regex },
            { 'shippingAddress.email': regex },
        ];

        if (matchedUserIds.length > 0) {
            searchOr.push({ userId: { $in: matchedUserIds } });
        }

        if (filter.$or) {
            filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
            delete filter.$or;
        } else {
            filter.$or = searchOr;
        }
    }

    const [orders, total] = await Promise.all([
        Order.find(filter)
            .populate('userId', 'name email')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Order.countDocuments(filter),
    ]);

    res.status(200).json(
        new ApiResponse(200, {
            orders,
            pagination: {
                total,
                page: numericPage,
                limit: numericLimit,
                pages: Math.ceil(total / numericLimit),
            },
        }, 'Customer transactions fetched successfully')
    );
});

/**
 * @desc    Get customer addresses (paginated)
 * @route   GET /api/admin/customers/addresses
 * @access  Private (Admin)
 */
export const getCustomerAddresses = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search } = req.query;
    const numericPage = Number(page) || 1;
    const numericLimit = Number(limit) || 20;
    const skip = (numericPage - 1) * numericLimit;

    const matchSearch = search
        ? {
            $or: [
                { 'customer.name': { $regex: escapeRegex(search), $options: 'i' } },
                { 'customer.email': { $regex: escapeRegex(search), $options: 'i' } },
                { address: { $regex: escapeRegex(search), $options: 'i' } },
                { city: { $regex: escapeRegex(search), $options: 'i' } },
            ],
        }
        : null;

    const basePipeline = [
        {
            $lookup: {
                from: 'users',
                localField: 'userId',
                foreignField: '_id',
                as: 'customer',
            },
        },
        { $unwind: '$customer' },
        { $match: { 'customer.role': 'customer' } },
    ];

    if (matchSearch) {
        basePipeline.push({ $match: matchSearch });
    }

    const dataPipeline = [
        ...basePipeline,
        { $sort: { isDefault: -1, createdAt: -1 } },
        { $skip: skip },
        { $limit: numericLimit },
        {
            $project: {
                _id: 1,
                userId: 1,
                name: 1,
                fullName: 1,
                phone: 1,
                address: 1,
                city: 1,
                state: 1,
                zipCode: 1,
                country: 1,
                isDefault: 1,
                createdAt: 1,
                updatedAt: 1,
                customerId: '$customer._id',
                customerName: '$customer.name',
                customerEmail: '$customer.email',
            },
        },
    ];

    const countPipeline = [
        ...basePipeline,
        { $count: 'total' },
    ];

    const [addresses, countRows] = await Promise.all([
        Address.aggregate(dataPipeline),
        Address.aggregate(countPipeline),
    ]);

    const total = countRows?.[0]?.total || 0;

    res.status(200).json(
        new ApiResponse(200, {
            addresses,
            pagination: {
                total,
                page: numericPage,
                limit: numericLimit,
                pages: Math.ceil(total / numericLimit),
            },
        }, 'Customer addresses fetched successfully')
    );
});
