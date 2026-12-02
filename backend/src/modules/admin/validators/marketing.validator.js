import Joi from 'joi';

const objectId = Joi.string().trim().hex().length(24);

export const marketingIdParamSchema = Joi.object({
    id: objectId.required(),
});

export const campaignListQuerySchema = Joi.object({
    status: Joi.string().trim().allow('').optional(),
    type: Joi.string().trim().allow('').optional(),
});

const campaignBaseFields = {
    name: Joi.string().trim().min(2).max(160),
    slug: Joi.string().trim().max(180).allow('', null).optional(),
    description: Joi.string().trim().max(2000).allow('', null).optional(),
    type: Joi.string().valid('flash_sale', 'daily_deal', 'special_offer', 'festival', 'email', 'push', 'sms'),
    status: Joi.string().valid('draft', 'active', 'completed').optional(),
    isActive: Joi.boolean().optional(),
    discountType: Joi.string().valid('percentage', 'fixed').optional(),
    discountValue: Joi.number().min(0).optional(),
    startDate: Joi.date().iso().allow(null, '').optional(),
    endDate: Joi.date().iso().allow(null, '').optional(),
    productIds: Joi.array().items(Joi.alternatives().try(objectId, Joi.string().trim())).optional(),
    autoCreateBanner: Joi.boolean().optional(),
    pageConfig: Joi.object().unknown(true).optional(),
    bannerConfig: Joi.object({
        title: Joi.string().max(160).allow('', null).optional(),
        subtitle: Joi.string().max(300).allow('', null).optional(),
        image: Joi.string().max(1000).allow('', null).optional(),
        customImage: Joi.boolean().optional(),
    }).optional(),
    targetAudience: Joi.string().valid('all', 'customers', 'vendors').optional(),
    content: Joi.string().max(10000).allow('', null).optional(),
    scheduledAt: Joi.date().iso().allow(null, '').optional(),
};

export const createCampaignSchema = Joi.object({
    ...campaignBaseFields,
    name: campaignBaseFields.name.required(),
    type: campaignBaseFields.type.required(),
});

export const updateCampaignSchema = Joi.object({
    ...campaignBaseFields,
    name: campaignBaseFields.name.optional(),
    type: campaignBaseFields.type.optional(),
});

