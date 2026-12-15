import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import * as orderController from '../controllers/order.controller.js';
import * as notificationController from '../controllers/notification.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize, enforceAccountStatus } from '../../../middlewares/authorize.js';
import { authLimiter, otpLimiter } from '../../../middlewares/rateLimiter.js';
import { validate } from '../../../middlewares/validate.js';
import { uploadDeliveryDocuments, uploadDeliveryAvatar } from '../../../middlewares/upload.js';
import {
    loginSchema,
    registerSchema,
    forgotPasswordSchema,
    verifyResetOtpSchema,
    resetPasswordSchema,
    refreshTokenSchema,
    logoutSchema,
    updateProfileSchema,
} from '../validators/auth.validator.js';
import { respondOrderSchema, updateStatusSchema, locationUpdateSchema, completeReturnPickupSchema } from '../validators/order.validator.js';

const router = Router();
const deliveryAuth = [authenticate, authorize('delivery'), enforceAccountStatus];
const IS_PRODUCTION = String(process.env.NODE_ENV || '').toLowerCase() === 'production';

// Auth
router.post(
    '/auth/register',
    authLimiter,
    uploadDeliveryDocuments([
        { name: 'drivingLicense', maxCount: 1 },
        { name: 'aadharCard', maxCount: 1 },
    ]),
    validate(registerSchema),
    authController.register
);
router.post('/auth/forgot-password', authLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/auth/verify-reset-otp', authLimiter, validate(verifyResetOtpSchema), authController.verifyResetOTP);
router.post('/auth/reset-password', authLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);
router.post('/auth/refresh', validate(refreshTokenSchema), authController.refresh);
router.post('/auth/logout', validate(logoutSchema), authController.logout);
router.get('/auth/profile', ...deliveryAuth, authController.getProfile);
router.put('/auth/profile', ...deliveryAuth, validate(updateProfileSchema), authController.updateProfile);
router.patch('/auth/location', ...deliveryAuth, validate(locationUpdateSchema), authController.updateLocation);
router.post('/auth/avatar', ...deliveryAuth, uploadDeliveryAvatar, authController.updateAvatar);

// Orders
router.get('/orders/earnings', ...deliveryAuth, orderController.getEarnings);
router.get('/orders', ...deliveryAuth, orderController.getAssignedOrders);
router.get('/orders/dashboard-summary', ...deliveryAuth, orderController.getDashboardSummary);
router.get('/orders/profile-summary', ...deliveryAuth, orderController.getProfileSummary);
router.get('/orders/:id', ...deliveryAuth, orderController.getOrderDetail);
if (!IS_PRODUCTION) {
    router.get('/orders/:id/debug-otp', ...deliveryAuth, orderController.getDeliveryOtpForDebug);
}
router.patch('/orders/:id/respond', ...deliveryAuth, validate(respondOrderSchema), orderController.respondOrder);
router.patch('/orders/:id/status', ...deliveryAuth, validate(updateStatusSchema), orderController.updateDeliveryStatus);
router.post('/orders/:id/resend-seller-pickup-otp', ...deliveryAuth, orderController.resendSellerPickupOtp);
router.post('/orders/:id/resend-delivery-otp', ...deliveryAuth, orderController.resendDeliveryOtp);

// Returns
router.get('/returns', ...deliveryAuth, orderController.getAssignedPickups);
router.post('/returns/:id/send-otp', ...deliveryAuth, otpLimiter, orderController.sendPickupOtp);
router.patch('/returns/:id/pickup', ...deliveryAuth, validate(completeReturnPickupSchema), orderController.completePickup);

// Notifications
router.get('/notifications', ...deliveryAuth, notificationController.getDeliveryNotifications);
router.put('/notifications/:id/read', ...deliveryAuth, notificationController.markDeliveryNotificationAsRead);
router.put('/notifications/read-all', ...deliveryAuth, notificationController.markAllDeliveryNotificationsAsRead);
router.delete('/notifications/:id', ...deliveryAuth, notificationController.deleteDeliveryNotification);
router.post('/notifications/fcm-token', ...deliveryAuth, notificationController.registerDeliveryFcmToken);
router.delete('/notifications/fcm-token', ...deliveryAuth, notificationController.removeDeliveryFcmToken);

export default router;
