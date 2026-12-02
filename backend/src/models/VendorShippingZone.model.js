import mongoose from 'mongoose';

const vendorShippingZoneSchema = new mongoose.Schema(
    {
        vendorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Vendor',
            required: true,
            index: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        // How the zone matches a delivery address. Most specific wins:
        // pincodes > local > same_state > states > metro > special > rest_of_india.
        // 'countries' is the old country-list zone, kept for existing data.
        type: {
            type: String,
            enum: ['local', 'same_state', 'metro', 'states', 'pincodes', 'special', 'rest_of_india', 'countries'],
            default: 'rest_of_india',
        },
        states: [{ type: String, trim: true }],
        pincodes: [{ type: String, trim: true }], // full PINs or prefixes ("110" = all 110xxx)
        countries: [{ type: String, trim: true }],
    },
    { timestamps: true }
);

vendorShippingZoneSchema.index({ vendorId: 1, name: 1 });

const VendorShippingZone = mongoose.model('VendorShippingZone', vendorShippingZoneSchema);
export { VendorShippingZone };
export default VendorShippingZone;
