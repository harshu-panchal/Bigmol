import Joi from 'joi';

const objectId = Joi.string().trim().hex().length(24);

export const customerListQuerySchema = Joi.object({
    status: Joi.string().valid('active', 'blocked').optional(),
    search: Joi.string().trim().max(100).allow('').optional(),
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(200).optional(),
    sort: Joi.string().valid('newest', 'oldest', 'spent', 'orders', 'lastOrder').optional(),
});

export const customerIdParamSchema = Joi.object({
    id: objectId.required(),
});

export const customerUpdateSchema = Joi.object({
    name: Joi.string().trim().min(2).max(100).optional().messages({ 'string.min': 'Name must be at least 2 characters.' }),
    // Indian mobile: 10 digits starting 6-9, optionally with +91 / spaces / dashes; blank clears it.
    phone: Joi.string().trim().allow('', null).pattern(/^(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/).optional().messages({ 'string.pattern.base': 'Enter a valid 10-digit mobile number.' }),
}).min(1);

export const customerStatusUpdateSchema = Joi.object({
    isActive: Joi.boolean().required(),
    reason: Joi.string().trim().max(300).allow('').optional(),
});

export const customerAddressParamsSchema = Joi.object({
    customerId: objectId.required(),
    addressId: objectId.required(),
});

export const customerOrdersQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(200).optional(),
    status: Joi.string().valid('pending', 'processing', 'shipped', 'delivered', 'cancelled', 'returned').optional(),
});

export const customerTransactionsQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(200).optional(),
    search: Joi.string().trim().allow('').optional(),
    status: Joi.string().valid('all', 'completed', 'pending', 'failed').optional(),
    paymentMethod: Joi.string().trim().max(40).allow('').optional(),
    startDate: Joi.string().trim().max(40).allow('').optional(),
    endDate: Joi.string().trim().max(40).allow('').optional(),
});

export const customerAddressesQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(200).optional(),
    search: Joi.string().trim().allow('').optional(),
});
