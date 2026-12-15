import Joi from 'joi';

const whenRegistering = (schema) =>
    Joi.when('mode', { is: 'register', then: schema.required(), otherwise: Joi.any().strip() });

export const sendPhoneCodeSchema = Joi.object({
    mode: Joi.string().valid('login', 'register').required(),
    phone: Joi.string().pattern(/^[6-9]\d{9}$/).required().messages({ 'string.pattern.base': 'Enter a valid 10-digit mobile number.' }),
    name: whenRegistering(Joi.string().trim().min(2).max(50)),
    email: whenRegistering(Joi.string().trim().email().lowercase()),
});

export const verifyPhoneCodeSchema = sendPhoneCodeSchema.keys({
    otp: Joi.string().pattern(/^\d{6}$/).required().messages({ 'string.pattern.base': 'Enter the 6-digit code.' }),
});

export const loginSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required(),
});

export const otpSchema = Joi.object({
    email: Joi.string().email().required(),
    otp: Joi.string().length(6).required(),
});

export const resendOtpSchema = Joi.object({
    email: Joi.string().email().required(),
});

export const refreshTokenSchema = Joi.object({
    refreshToken: Joi.string().required(),
});

export const logoutSchema = Joi.object({
    refreshToken: Joi.string().allow('').optional(),
});

export const forgotPasswordSchema = Joi.object({
    email: Joi.string().email().required(),
});

export const verifyResetOtpSchema = Joi.object({
    email: Joi.string().email().required(),
    otp: Joi.string().length(6).required(),
});

export const resetPasswordSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(6).required(),
    confirmPassword: Joi.string().valid(Joi.ref('password')).required().messages({
        'any.only': 'Confirm password must match password.',
    }),
});

export const updateProfileSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).required(),
    phone: Joi.string().pattern(/^[0-9]{10}$/).allow('').optional(),
});

export const changePasswordSchema = Joi.object({
    currentPassword: Joi.string().required(),
    newPassword: Joi.string().min(6).required(),
});
