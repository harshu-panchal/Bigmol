import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import WalletTransaction from '../../../models/WalletTransaction.model.js';
import Order from '../../../models/Order.model.js';
import { getWalletBalance } from '../../../services/wallet.service.js';

// GET /api/user/wallet?page=1&limit=20
export const getWallet = asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const userId = req.user.id;

    const [balance, transactions, total, awaiting] = await Promise.all([
        getWalletBalance(userId),
        WalletTransaction.find({ userId }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        WalletTransaction.countDocuments({ userId }),
        // COD refunds the marketplace has not approved yet, so the customer knows money is coming.
        Order.aggregate([
            { $match: { userId: new mongoose.Types.ObjectId(String(userId)), isDeleted: { $ne: true } } },
            { $unwind: '$refunds' },
            { $match: { 'refunds.method': 'wallet', 'refunds.needsApproval': true, 'refunds.status': { $ne: 'processed' } } },
            { $group: { _id: null, amount: { $sum: '$refunds.amount' } } },
        ]),
    ]);

    res.status(200).json(new ApiResponse(200, {
        balance,
        pendingCredit: Math.round(Number(awaiting[0]?.amount || 0) * 100) / 100,
        transactions: transactions.map((t) => ({
            id: t._id,
            type: t.type,
            amount: t.amount,
            balanceAfter: t.balanceAfter,
            reason: t.reason,
            orderId: t.orderNumber || null,
            date: t.createdAt,
        })),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }, 'Wallet fetched'));
});
