import Joi from 'joi';

const objectId = Joi.string().trim().hex().length(24);

export const vendorDeliveryListQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(200).optional(),
    search: Joi.string().trim().allow('').optional(),
    status: Joi.string().valid('active', 'inactive', 'all').optional(),
});

export const vendorDeliveryBoyIdParamSchema = Joi.object({
    id: objectId.required(),
});

export const createVendorDeliveryBoySchema = Joi.object({
    name: Joi.string().trim().min(2).max(100).required(),
    email: Joi.string().trim().email().lowercase().required(),
    password: Joi.string().min(6).max(100).required(),
    phone: Joi.string().trim().min(6).max(30).required(),
    address: Joi.string().trim().max(300).allow('').optional(),
    vehicleType: Joi.string().trim().max(50).allow('').optional(),
    vehicleNumber: Joi.string().trim().max(50).allow('').optional(),
    isActive: Joi.boolean().optional(),
});

export const updateVendorDeliveryBoySchema = Joi.object({
    name: Joi.string().trim().min(2).max(100).optional(),
    email: Joi.string().trim().email().lowercase().optional(),
    password: Joi.string().min(6).max(100).allow('').optional(),
    phone: Joi.string().trim().min(6).max(30).optional(),
    address: Joi.string().trim().max(300).allow('').optional(),
    vehicleType: Joi.string().trim().max(50).allow('').optional(),
    vehicleNumber: Joi.string().trim().max(50).allow('').optional(),
    isActive: Joi.boolean().optional(),
}).min(1);

export const updateVendorDeliveryStatusSchema = Joi.object({
    isActive: Joi.boolean().required(),
});

export const manualDeliverySchema = Joi.object({
    deliveryBoyId: objectId.optional(),
    createNew: Joi.boolean().optional(),
    newDeliveryBoy: Joi.object({
        name: Joi.string().trim().min(2).max(100).required(),
        email: Joi.string().trim().email().lowercase().required(),
        password: Joi.string().min(6).max(100).required(),
        phone: Joi.string().trim().min(6).max(30).required(),
        address: Joi.string().trim().max(300).allow('').optional(),
        vehicleType: Joi.string().trim().max(50).allow('').optional(),
        vehicleNumber: Joi.string().trim().max(50).allow('').optional(),
    }).optional(),
    dispatchNow: Joi.boolean().optional(),
    note: Joi.string().trim().max(300).allow('').optional(),
}).custom((val, helpers) => {
    if (val.createNew) {
        if (!val.newDeliveryBoy) {
            return helpers.message('Delivery boy details are required when creating a new rider.');
        }
    } else if (!val.deliveryBoyId) {
        return helpers.message('Select a delivery boy or create a new one.');
    }
    return val;
});

export const completeManualDeliverySchema = Joi.object({
    otp: Joi.string().trim().pattern(/^\d{6}$/).required().messages({
        'string.pattern.base': 'Delivery code must be 6 digits.',
        'any.required': 'Customer delivery code is required.',
    }),
    note: Joi.string().trim().max(300).allow('').optional(),
});
