import mongoose from 'mongoose';

const commissionSchema = new mongoose.Schema(
    {
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        vendorName: String,
        subtotal: { type: Number, required: true },
        commissionRate: { type: Number, required: true },
        commission: { type: Number, required: true },
        vendorEarnings: { type: Number, required: true },
        status: {
            type: String,
            enum: ['pending', 'paid', 'cancelled'],
            default: 'pending',
            index: true,
        },
        // 'sale' = earnings from an order; 'adjustment' = correction after payout (e.g. a return), usually negative.
        type: { type: String, enum: ['sale', 'adjustment'], default: 'sale' },
        note: String,
        returnedValue: { type: Number, default: 0 }, // item value taken off this commission by returns
        paidAt: Date,
        settlementId: { type: mongoose.Schema.Types.ObjectId, ref: 'Settlement' },
    },
    { timestamps: true }
);

commissionSchema.index({ vendorId: 1, createdAt: -1 });
commissionSchema.index({ orderId: 1, vendorId: 1, status: 1 });
commissionSchema.index({ vendorId: 1, status: 1 });

const Commission = mongoose.model('Commission', commissionSchema);
export default Commission;
