import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema({
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', index: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
    name: String,
    image: String,
    price: Number,
    quantity: Number,
    variant: { type: mongoose.Schema.Types.Mixed, default: {} },
    variantKey: String,
    taxRate: Number, // GST % charged on this line, kept for invoices
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign' }, // offer that set this price
    listPrice: Number, // price before the offer
});

// One courier checkpoint (Shiprocket scan).
const trackingEventSchema = new mongoose.Schema({
    status: String,      // courier's wording, e.g. "In Transit"
    activity: String,    // detail line, e.g. "Shipment arrived at hub"
    location: String,
    at: Date,
}, { _id: false });

// A seller's parcel booked with a courier aggregator.
const shipmentSchema = new mongoose.Schema({
    provider: { type: String, enum: ['shiprocket', 'mock'] },
    providerOrderId: String,
    shipmentId: String,
    awb: String,
    courierName: String,
    labelUrl: String,
    trackingUrl: String,
    // booked → in_transit → out_for_delivery → delivered (or rto / cancelled / failed)
    status: {
        type: String,
        enum: ['booked', 'in_transit', 'out_for_delivery', 'delivered', 'rto', 'cancelled', 'failed'],
        default: 'booked',
    },
    currentStatus: String, // courier's latest wording
    currentLocation: String,
    estimatedDelivery: Date,
    pickupScheduledAt: Date,
    package: { weight: Number, length: Number, breadth: Number, height: Number },
    courierCharge: Number, // what the courier billed the seller (for the shipping report)
    events: { type: [trackingEventSchema], default: [] },
    lastSyncedAt: Date,
    error: String,
}, { _id: false, timestamps: true });

const vendorItemGroupSchema = new mongoose.Schema({
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
    vendorName: String,
    items: [orderItemSchema],
    subtotal: Number,
    shipping: Number,
    shippingMethod: { type: String, enum: ['standard', 'express', 'same_day'] },
    shippingZone: String,
    codCharge: { type: Number, default: 0 },
    estimatedDeliveryFrom: Date,
    estimatedDeliveryTo: Date,
    tax: Number,
    discount: Number,
    status: {
        type: String,
        enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
        default: 'pending',
    },
    cancelReason: String,
    acceptedAt: Date,
    shippedAt: Date,
    deliveredAt: Date,
    deliveryMethod: { type: String, enum: ['shiprocket', 'manual'] },
    deliveryBoyId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryBoy' },
    riderAcceptance: {
        status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
        respondedAt: Date,
        rejectionReason: String,
    },
    sellerPickupOtpHash: { type: String, select: false },
    sellerPickupOtpExpiry: { type: Date, select: false },
    sellerPickupOtpSentAt: { type: Date, select: false },
    sellerPickupCode: { type: String, select: false },
    sellerPickupOtpAttempts: { type: Number, default: 0, select: false },
    sellerPickupVerifiedAt: Date,
    deliveryOtpHash: { type: String, select: false },
    deliveryOtpExpiry: { type: Date, select: false },
    deliveryOtpSentAt: { type: Date, select: false },
    deliveryOtpDebug: { type: String, select: false },
    deliveryCode: { type: String, select: false },
    deliveryOtpVerifiedAt: Date,
    deliveryOtpAttempts: { type: Number, default: 0, select: false },
    isCashSettled: { type: Boolean, default: false },
    settledAt: Date,
    cashSettlementId: { type: mongoose.Schema.Types.ObjectId, ref: 'CashSettlement' },
    manualDelivery: {
        deliveryBoyName: String,
        deliveryBoyPhone: String,
        vehicleType: String,
        vehicleNumber: String,
        note: String,
        assignedAt: Date,
        dispatchedAt: Date,
        deliveredAt: Date,
    },
    shipment: { type: shipmentSchema, default: undefined },
});

// Append-only audit trail: every status / payment change, who made it and why.
const statusHistorySchema = new mongoose.Schema({
    scope: { type: String, enum: ['order', 'vendor', 'payment', 'delivery', 'shipment'], default: 'order' },
    from: String,
    to: String,
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
    actorRole: { type: String, enum: ['user', 'guest', 'vendor', 'admin', 'delivery', 'system'] },
    actorId: { type: mongoose.Schema.Types.ObjectId },
    note: String,
    at: { type: Date, default: Date.now },
}, { _id: false });

const refundSchema = new mongoose.Schema({
    amount: { type: Number, required: true },
    reason: String,
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
    // gateway: back through Razorpay · wallet: credited to the customer's wallet · manual: admin pays by bank/UPI.
    // Entries saved before wallets existed have no method and are treated as gateway.
    method: { type: String, enum: ['gateway', 'wallet', 'manual'] },
    // Wallet credit for COD cash: waits for an admin to approve it (or pay by hand instead).
    needsApproval: { type: Boolean, default: undefined },
    // Set when the refund comes from a return, so the return's refund status can follow it.
    returnRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnRequest' },
    // pending: needs manual action · processing: gateway request in flight · processed: refund created · failed: retryable
    status: { type: String, enum: ['pending', 'processing', 'processed', 'failed'], default: 'pending' },
    processingStartedAt: Date,
    razorpayRefundId: String,
    error: String,
    initiatedBy: { type: String, enum: ['user', 'guest', 'vendor', 'admin', 'delivery', 'system'] },
    processedAt: Date,
}, { timestamps: true });

const orderSchema = new mongoose.Schema(
    {
        orderId: { type: String, required: true, unique: true, index: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true, default: null },
        guestInfo: { name: String, email: String, phone: String },
        items: [orderItemSchema],
        vendorItems: [vendorItemGroupSchema],
        shippingAddress: {
            name: String,
            email: String,
            phone: String,
            address: String,
            city: String,
            state: String,
            zipCode: String,
            country: String,
        },
        paymentMethod: { type: String, enum: ['card', 'cash', 'bank', 'wallet', 'upi', 'cod', 'emi', 'online'] },
        paymentStatus: {
            type: String,
            enum: ['pending', 'paid', 'failed', 'refunded', 'partially_paid', 'partially_refunded'],
            default: 'pending',
        },
        status: {
            type: String,
            enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'returned'],
            default: 'pending',
            index: true,
        },
        subtotal: { type: Number, default: 0 },
        shipping: { type: Number, default: 0 },
        tax: { type: Number, default: 0 },
        discount: { type: Number, default: 0 },
        total: { type: Number, default: 0 },
        // Part of `total` paid from the customer's wallet; the rest is charged online.
        walletUsed: { type: Number, default: 0 },

        // Razorpay & EMI Specific
        razorpayOrderId: { type: String, index: true },
        razorpayPaymentId: { type: String },
        razorpaySignature: { type: String },
        downPaymentAmount: { type: Number, default: 0 },
        emiDetails: {
            provider: String, // Bajaj, TVS, Snapmint etc
            tenure: Number,   // Months
            interestRate: { type: Number, default: 0 },
            installment: Number,
            emiStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' }
        },

        couponCode: { type: String },
        couponDiscount: { type: Number, default: 0 },
        couponRestored: { type: Boolean, default: false },
        shippingMethod: { type: String, enum: ['standard', 'express', 'same_day'], default: 'standard' },
        codCharge: { type: Number, default: 0 }, // cash-on-delivery fee, included in total
        estimatedDeliveryFrom: Date,
        idempotencyKey: { type: String, sparse: true },
        idempotencyScope: { type: String, sparse: true },
        trackingNumber: { type: String, unique: true, sparse: true },
        deliveryBoyId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryBoy', index: true },
        riderAcceptance: {
            status: { type: String, enum: ['pending', 'accepted', 'rejected'] },
            respondedAt: Date,
            rejectionReason: String,
        },
        deliveryOtpHash: { type: String, select: false },
        deliveryOtpExpiry: { type: Date, select: false },
        deliveryOtpSentAt: { type: Date, select: false },
        deliveryOtpDebug: { type: String, select: false },
        // Per-order handover code, shown only to the order's customer while it is shipped.
        deliveryCode: { type: String, select: false },
        deliveryOtpVerifiedAt: Date,
        deliveryOtpAttempts: { type: Number, default: 0, select: false },
        estimatedDelivery: Date,
        deliveredAt: Date,
        deliveryRating: {
            rating: { type: Number, min: 1, max: 5 },
            comment: { type: String, trim: true, maxlength: 500 },
            ratedAt: Date,
        },
        isCashSettled: { type: Boolean, default: false },
        settledAt: Date,
        cashSettlementId: { type: mongoose.Schema.Types.ObjectId, ref: 'CashSettlement' },
        cancelledAt: Date,
        cancellationReason: String,
        // Online orders not paid by this time are cancelled and their stock released.
        paymentExpiresAt: { type: Date, index: true },
        statusHistory: { type: [statusHistorySchema], default: [] },
        refunds: { type: [refundSchema], default: [] },
        isDeleted: { type: Boolean, default: false, index: true },
        deletedAt: Date,
        deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    },
    { timestamps: true }
);

// Prevent duplicate order creation for the same retry key per actor (user/guest).
orderSchema.index(
    { idempotencyScope: 1, idempotencyKey: 1 },
    {
        unique: true,
        sparse: true,
        partialFilterExpression: {
            idempotencyScope: { $exists: true, $type: 'string' },
            idempotencyKey: { $exists: true, $type: 'string' },
        },
    }
);

orderSchema.index({ isDeleted: 1, createdAt: -1 });
orderSchema.index({ isDeleted: 1, status: 1, createdAt: -1 });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ userId: 1, isDeleted: 1, createdAt: -1 });
orderSchema.index({ isDeleted: 1, status: 1, paymentMethod: 1, paymentStatus: 1, paymentExpiresAt: 1 });
orderSchema.index({ isDeleted: 1, 'refunds.status': 1 });
orderSchema.index({ 'vendorItems.vendorId': 1, createdAt: -1 });
orderSchema.index({ 'vendorItems.vendorId': 1, 'vendorItems.status': 1 });
orderSchema.index({ deliveryBoyId: 1, createdAt: -1 }, { sparse: true });
orderSchema.index({ deliveryBoyId: 1, status: 1, paymentMethod: 1, isCashSettled: 1 });
orderSchema.index({ 'vendorItems.deliveryBoyId': 1 }, { sparse: true });
orderSchema.index({ 'vendorItems.deliveryBoyId': 1, 'vendorItems.status': 1, paymentMethod: 1, 'vendorItems.isCashSettled': 1 }, { sparse: true });
orderSchema.index({ 'vendorItems.shipment.awb': 1 }, { sparse: true });
orderSchema.index({ 'vendorItems.shipment.status': 1 }, { sparse: true });
orderSchema.index({ 'vendorItems.shipment.status': 1, 'vendorItems.shipment.lastSyncedAt': 1 }, { sparse: true });
orderSchema.index({ razorpayPaymentId: 1 }, { sparse: true });
orderSchema.index({ 'refunds.razorpayRefundId': 1 }, { sparse: true });
orderSchema.index({ isDeleted: 1, 'vendorItems.vendorId': 1, createdAt: -1 });

const Order = mongoose.model('Order', orderSchema);
export { Order, shipmentSchema };
export default Order;
