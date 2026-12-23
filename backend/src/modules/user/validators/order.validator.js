import Joi from 'joi';

export const placeOrderSchema = Joi.object({
    items: Joi.array().items(
        Joi.object({
            productId: Joi.string().required(),
            quantity: Joi.number().integer().min(1).required(),
            price: Joi.number().optional(),
            variant: Joi.object().pattern(Joi.string(), Joi.alternatives().try(Joi.string(), Joi.number(), Joi.boolean())).optional(),
        })
    ).min(1).required(),
    shippingAddress: Joi.object({
        name: Joi.string().required(),
        email: Joi.string().email().allow('').optional(),
        phone: Joi.string().required(),
        address: Joi.string().required(),
        city: Joi.string().required(),
        state: Joi.string().required(),
        zipCode: Joi.string().trim().pattern(/^[1-9]\d{5}$/).required().messages({ 'string.pattern.base': 'Enter a valid 6-digit PIN code.' }),
        country: Joi.string().required(),
    }).required(),
    paymentMethod: Joi.string().valid('cod', 'cash', 'COD', 'emi', 'online').required(),
    provider: Joi.string().valid('bajaj', 'tvs').optional(),
    totalAmount: Joi.number().optional().default(0),
    useWallet: Joi.boolean().optional().default(false),
    couponCode: Joi.string().optional().allow(''),
    shippingOption: Joi.string().valid('standard', 'express', 'same_day').default('standard'),
    emiDetails: Joi.object({
        provider: Joi.string().valid('bajaj', 'tvs').required(),
        tenure: Joi.number().integer().min(1).max(60).required(),
        installment: Joi.number().positive().required(),
    }).optional(),
    downPaymentAmount: Joi.number().optional().default(0),
});

export const verifyPaymentSchema = Joi.object({
    razorpay_order_id: Joi.string().trim().min(1).max(120).required(),
    razorpay_payment_id: Joi.string().trim().min(1).max(120).required(),
    razorpay_signature: Joi.string().trim().min(16).max(256).required(),
});

export const cancelOrderSchema = Joi.object({
    reason: Joi.string().trim().max(500).allow('').optional(),
});

export const rateDeliverySchema = Joi.object({
    rating: Joi.number().min(1).max(5).required(),
    comment: Joi.string().trim().max(500).allow('').optional(),
});

export const createReturnRequestSchema = Joi.object({
    reason: Joi.string().trim().min(5).max(500).required(),
    vendorId: Joi.string().optional(),
    items: Joi.array()
        .items(
            Joi.object({
                productId: Joi.string().required(),
                quantity: Joi.number().integer().min(1).required(),
                reason: Joi.string().trim().max(300).allow('').optional(),
                variantKey: Joi.string().trim().max(120).allow('', null).optional(),
                variant: Joi.object().optional(),
            })
        )
        .min(1)
        .optional(),
    // Photos must come from POST /api/user/returns/images, so the seller sees what the customer received.
    images: Joi.array()
        .items(Joi.string().pattern(/^\/api\/media\/[a-f0-9]{24}$/).messages({ 'string.pattern.base': 'Upload return photos through the app.' }))
        .min(1)
        .max(6)
        .required()
        .messages({ 'any.required': 'Add at least one photo of the item.', 'array.min': 'Add at least one photo of the item.' }),
});
