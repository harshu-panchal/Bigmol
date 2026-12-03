import mongoose from 'mongoose';

const supportTicketSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
        ticketTypeId: { type: mongoose.Schema.Types.ObjectId, ref: 'TicketType' },
        subject: { type: String, required: true },
        status: {
            type: String,
            enum: ['open', 'in_progress', 'resolved', 'closed'],
            default: 'open',
            index: true,
        },
        priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
        orderId: { type: String, trim: true }, // related order number (e.g. ORD-…), checked against the owner's orders
        messages: [
            {
                senderId: { type: mongoose.Schema.Types.ObjectId },
                senderType: { type: String, enum: ['user', 'vendor', 'admin'] },
                message: String,
                attachments: [String],
                createdAt: { type: Date, default: Date.now },
            },
        ],
    },
    { timestamps: true }
);

supportTicketSchema.index({ userId: 1, createdAt: -1 }, { sparse: true });
supportTicketSchema.index({ vendorId: 1, createdAt: -1 }, { sparse: true });
supportTicketSchema.index({ status: 1, createdAt: -1 });

const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);
export { SupportTicket };
export default SupportTicket;
