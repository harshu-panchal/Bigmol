import mongoose from 'mongoose';

const pickupLocationSchema = new mongoose.Schema(
    {
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        name: { type: String, required: true },
        address: String,
        city: String,
        state: String,
        zipCode: String,
        country: String,
        phone: String,
        email: String,
        isActive: { type: Boolean, default: true },
        isDefault: { type: Boolean, default: false },
        // Nickname this address is registered under in Shiprocket (set on first shipment).
        shiprocketName: String,
    },
    { timestamps: true }
);

pickupLocationSchema.index({ vendorId: 1, isActive: 1, isDefault: -1, createdAt: 1 });

const PickupLocation = mongoose.model('PickupLocation', pickupLocationSchema);
export default PickupLocation;
