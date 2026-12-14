import mongoose from 'mongoose';

// One line per wallet movement. The customer's balance lives on User.walletBalance;
// this is the statement behind it.
const walletTransactionSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        type: { type: String, enum: ['credit', 'debit'], required: true },
        amount: { type: Number, required: true, min: 0.01 },
        balanceAfter: { type: Number, required: true },
        reason: { type: String, trim: true, maxlength: 300 },
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
        orderNumber: String,
        // Makes each movement happen once: `refund:<refund entry id>` or `order:<order id>`.
        ref: { type: String, required: true, unique: true },
    },
    { timestamps: true }
);

walletTransactionSchema.index({ userId: 1, createdAt: -1 });

const WalletTransaction = mongoose.model('WalletTransaction', walletTransactionSchema);
export { WalletTransaction };
export default WalletTransaction;
