import mongoose from 'mongoose';
import { shipmentSchema } from './Order.model.js';

const returnRequestSchema = new mongoose.Schema(
    {
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
        items: [
            {
                productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
                name: String,
                quantity: Number,
                reason: String,
                variant: { type: mongoose.Schema.Types.Mixed },
                variantKey: String,
            },
        ],
        reason: { type: String, required: true },
        status: {
            type: String,
            enum: ['pending', 'approved', 'pickup_assigned', 'picked_up', 'processing', 'rejected', 'completed'],
            default: 'pending',
            index: true,
        },
        refundAmount: Number,
        refundStatus: { type: String, enum: ['pending', 'processed', 'failed'] },
        adminNote: String,
        rejectionReason: String,
        images: [String],
        pickupMethod: { type: String, enum: ['shiprocket', 'manual'] },
        shipment: { type: shipmentSchema, default: undefined },
        deliveryBoyId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryBoy', index: true },
        pickupOtpHash: { type: String, select: false },
        pickupOtpExpiry: { type: Date, select: false },
        pickupOtpSentAt: { type: Date, select: false },
        pickupOtpDebug: { type: String, select: false },
        pickupCode: { type: String, select: false },
        pickupOtpVerifiedAt: Date,
        pickupOtpAttempts: { type: Number, default: 0, select: false },
    },
    { timestamps: true }
);

returnRequestSchema.index({ 'shipment.awb': 1 }, { sparse: true });
returnRequestSchema.index({ 'shipment.status': 1 }, { sparse: true });
returnRequestSchema.index({ vendorId: 1, status: 1, createdAt: -1 });
returnRequestSchema.index({ userId: 1, createdAt: -1 });
returnRequestSchema.index({ deliveryBoyId: 1, createdAt: -1 });
returnRequestSchema.index({ vendorId: 1, orderId: 1, status: 1 });
returnRequestSchema.index({ status: 1, 'shipment.status': 1 });
returnRequestSchema.index(
    { orderId: 1, vendorId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            vendorId: { $exists: true },
            status: { $in: ['pending', 'approved', 'pickup_assigned', 'picked_up', 'processing'] },
        },
    }
);

let returnIndexesEnsured = null;

/**
 * Drop legacy unique index if it still included `completed`, so a customer can
 * open another return for remaining items after an earlier partial return completed.
 * Runs at most once per process.
 */
export const ensureReturnIndexes = async () => {
    if (returnIndexesEnsured) return returnIndexesEnsured;
    returnIndexesEnsured = (async () => {
        try {
            const indexes = await ReturnRequest.collection.indexes();
            const legacy = indexes.find(
                (idx) => idx.name === 'orderId_1_vendorId_1'
                    && Array.isArray(idx.partialFilterExpression?.status?.$in)
                    && idx.partialFilterExpression.status.$in.includes('completed')
            );
            if (legacy) {
                await ReturnRequest.collection.dropIndex('orderId_1_vendorId_1');
                await ReturnRequest.syncIndexes();
            }
        } catch (err) {
            returnIndexesEnsured = null;
            if (err?.codeName !== 'NamespaceNotFound') {
                console.warn('[return-index-sync]', err.message);
            }
        }
    })();
    return returnIndexesEnsured;
};

const ReturnRequest = mongoose.model('ReturnRequest', returnRequestSchema);
export { ReturnRequest };
export default ReturnRequest;
