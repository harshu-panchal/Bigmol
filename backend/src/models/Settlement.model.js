import mongoose from 'mongoose';

// One payout to a seller: which commissions it covers and how the amount was worked out.
const settlementSchema = new mongoose.Schema(
    {
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        commissionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Commission' }],
        orderCount: { type: Number, default: 0 },
        grossSales: { type: Number, default: 0 }, // seller's item value in these orders
        commission: { type: Number, default: 0 }, // marketplace commission
        earnings: { type: Number, default: 0 }, // grossSales − commission (incl. adjustments)
        gstOnCommission: { type: Number, default: 0 },
        tcs: { type: Number, default: 0 },
        tds: { type: Number, default: 0 },
        amount: { type: Number, required: true }, // paid to the seller = earnings − GST − TCS − TDS
        rates: { gstOnCommissionRate: Number, tcsRate: Number, tdsRate: Number },
        paymentMethod: { type: String, enum: ['bank_transfer', 'upi', 'cheque', 'wallet', 'other'], default: 'bank_transfer' },
        transactionId: String, // bank / UPI reference
        notes: String,
        bankSnapshot: { accountName: String, bankName: String, ifscCode: String, accountLast4: String },
        paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
        status: { type: String, enum: ['completed', 'failed'], default: 'completed' },
    },
    { timestamps: true }
);

settlementSchema.index({ vendorId: 1, createdAt: -1 });
settlementSchema.index(
    { vendorId: 1, transactionId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            transactionId: { $type: 'string', $gt: '' },
        },
    }
);

const Settlement = mongoose.model('Settlement', settlementSchema);
export default Settlement;
