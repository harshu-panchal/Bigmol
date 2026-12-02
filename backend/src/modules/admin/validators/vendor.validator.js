import Joi from 'joi';

const objectId = Joi.string().trim().hex().length(24);

export const vendorListQuerySchema = Joi.object({
    status: Joi.string().valid('all', 'pending', 'approved', 'suspended', 'rejected').optional(),
    search: Joi.string().trim().allow('').optional(),
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(500).optional(),
});

export const vendorIdParamSchema = Joi.object({
    id: objectId.required(),
});

export const vendorStatusUpdateSchema = Joi.object({
    status: Joi.string().valid('approved', 'suspended', 'rejected').required(),
    reason: Joi.string().trim().allow('').max(500).optional(),
    documentsChecked: Joi.boolean().optional(),
    cancelOpenOrders: Joi.boolean().optional(),
});

export const vendorDocumentsVerifySchema = Joi.object({
    verified: Joi.boolean().required(),
});

// commissionPercent (12 = 12%) is preferred; commissionRate is the older fraction (0.12).
export const vendorCommissionUpdateSchema = Joi.object({
    commissionPercent: Joi.number().min(0).max(100).optional(),
    commissionRate: Joi.number().min(0).max(1).optional(),
}).or('commissionPercent', 'commissionRate');

export const vendorCommissionsQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).max(200).optional(),
    status: Joi.string().valid('all', 'pending', 'paid', 'cancelled').optional(),
});

