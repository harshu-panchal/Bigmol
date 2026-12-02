import mongoose from 'mongoose';

const vendorShippingRateSchema = new mongoose.Schema(
    {
        vendorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Vendor',
            required: true,
            index: true,
        },
        zoneId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorShippingZone',
            required: true,
            index: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        method: {
            type: String,
            enum: ['standard', 'express', 'same_day'],
            default: 'standard',
        },
        // Price for the first `baseWeightGrams`; every further `stepGrams` adds `extraPerStep`.
        rate: {
            type: Number,
            required: true,
            min: 0,
        },
        baseWeightGrams: { type: Number, default: 500, min: 1 },
        extraPerStep: { type: Number, default: 0, min: 0 },
        stepGrams: { type: Number, default: 500, min: 1 },
        transitDaysMin: { type: Number, min: 0 },
        transitDaysMax: { type: Number, min: 0 },
        // Charge the cheapest live Shiprocket price (+ markup) instead of the fixed rate.
        useLiveRate: { type: Boolean, default: false },
        liveRateMarkup: { type: Number, default: 0, min: 0 },
        freeShippingThreshold: {
            type: Number,
            default: 0,
            min: 0,
        },
    },
    { timestamps: true }
);

vendorShippingRateSchema.index({ vendorId: 1, zoneId: 1, name: 1 });

const VendorShippingRate = mongoose.model('VendorShippingRate', vendorShippingRateSchema);
export { VendorShippingRate };
export default VendorShippingRate;
