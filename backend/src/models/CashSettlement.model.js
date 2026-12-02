import mongoose from 'mongoose';

/**
 * One hand-over of cash-on-delivery money from a rider to the business.
 * Records what was owed, what was actually received, and who took it.
 */
const cashSettlementSchema = new mongoose.Schema(
    {
        deliveryBoyId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryBoy', required: true, index: true },
        // Kept so the record still reads correctly if the rider is renamed or removed.
        riderName: { type: String, default: '' },
        orderIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order' }],
        orderCount: { type: Number, default: 0 },
        expectedAmount: { type: Number, required: true, min: 0 },
        receivedAmount: { type: Number, required: true, min: 0 },
        shortfall: { type: Number, default: 0, min: 0 },
        reference: { type: String, trim: true, maxlength: 100, default: '' },
        notes: { type: String, trim: true, maxlength: 500, default: '' },
        settledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    },
    { timestamps: true }
);

cashSettlementSchema.index({ deliveryBoyId: 1, createdAt: -1 });

const CashSettlement = mongoose.model('CashSettlement', cashSettlementSchema);
export default CashSettlement;
