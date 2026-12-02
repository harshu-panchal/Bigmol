import Joi from 'joi';

export const respondOrderSchema = Joi.object({
    action: Joi.string().valid('accept', 'reject').required(),
    reason: Joi.string().trim().max(300).allow('').optional(),
});

export const updateStatusSchema = Joi.object({
    status: Joi.string().valid('shipped', 'delivered').required(),
    otp: Joi.string().trim().pattern(/^\d{6}$/).required().messages({
        'string.pattern.base': 'OTP must be exactly 6 digits.',
        'any.required': '6-digit OTP is required.',
    }),
});

export const locationUpdateSchema = Joi.object({
    lat: Joi.number().min(-90).max(90).required(),
    lng: Joi.number().min(-180).max(180).required()
});

export const completeReturnPickupSchema = Joi.object({
    otp: Joi.string().trim().pattern(/^\d{6}$/).required().messages({
        'string.pattern.base': 'OTP must be exactly 6 digits.',
        'any.required': '6-digit OTP is required.',
    }),
});
