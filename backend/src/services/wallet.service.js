import mongoose from 'mongoose';
import User from '../models/User.model.js';
import WalletTransaction from '../models/WalletTransaction.model.js';
import ApiError from '../utils/ApiError.js';

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * Add money to a customer's wallet. Each `ref` is credited once: calling again with the
 * same ref returns the first transaction, so retries never pay twice.
 */
export const creditWallet = async ({ userId, amount, reason, orderId, orderNumber, ref }) => {
    const value = round2(amount);
    if (!userId || value <= 0) throw new Error('Wallet credit needs a customer and an amount.');

    const existing = await WalletTransaction.findOne({ ref }).lean();
    if (existing) return existing;

    const session = await mongoose.startSession();
    try {
        let tx;
        await session.withTransaction(async () => {
            const user = await User.findByIdAndUpdate(userId, { $inc: { walletBalance: value } }, { new: true, session })
                .select('walletBalance');
            if (!user) throw new Error('Customer account not found.');
            [tx] = await WalletTransaction.create([{
                userId, type: 'credit', amount: value, balanceAfter: round2(user.walletBalance), reason, orderId, orderNumber, ref,
            }], { session });
        });
        return tx;
    } catch (err) {
        if (err?.code === 11000) return WalletTransaction.findOne({ ref }).lean(); // a parallel call won
        throw err;
    } finally {
        await session.endSession();
    }
};

/** Take money from a customer's wallet inside the caller's transaction. Fails if the balance is short. */
export const debitWallet = async ({ userId, amount, reason, orderId, orderNumber, ref, session }) => {
    const value = round2(amount);
    if (value <= 0) return null;
    const user = await User.findOneAndUpdate(
        { _id: userId, walletBalance: { $gte: value } },
        { $inc: { walletBalance: -value } },
        { new: true, session },
    ).select('walletBalance');
    if (!user) throw new ApiError(409, 'Your wallet balance changed. Please review your order and try again.');
    const [tx] = await WalletTransaction.create([{
        userId, type: 'debit', amount: value, balanceAfter: round2(user.walletBalance), reason, orderId, orderNumber, ref,
    }], { session });
    return tx;
};

export const getWalletBalance = async (userId) => {
    const user = await User.findById(userId).select('walletBalance').lean();
    return round2(user?.walletBalance || 0);
};
