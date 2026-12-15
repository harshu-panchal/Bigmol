import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import * as addressController from '../controllers/address.controller.js';
import * as wishlistController from '../controllers/wishlist.controller.js';
import * as reviewController from '../controllers/review.controller.js';
import * as orderController from '../controllers/order.controller.js';
import * as notificationController from '../controllers/notification.controller.js';
import * as paymentController from '../controllers/payment.controller.js';
import * as chatController from '../controllers/chat.controller.js';
import * as supportController from '../controllers/support.controller.js';
import * as walletController from '../controllers/wallet.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize, enforceAccountStatus } from '../../../middlewares/authorize.js';
import { authLimiter, orderLimiter, otpLimiter, paymentLimiter } from '../../../middlewares/rateLimiter.js';

import { validate } from '../../../middlewares/validate.js';
import { uploadSingle, uploadMultiple } from '../../../middlewares/upload.js';
import {
    sendPhoneCodeSchema,
    verifyPhoneCodeSchema,
    loginSchema,
    otpSchema,
    resendOtpSchema,
    refreshTokenSchema,
    logoutSchema,
    forgotPasswordSchema,
    verifyResetOtpSchema,
    resetPasswordSchema,
    updateProfileSchema,
    changePasswordSchema,
} from '../validators/auth.validator.js';
import {
    createAddressSchema,
    updateAddressSchema,
} from '../validators/address.validator.js';
import { placeOrderSchema, createReturnRequestSchema, verifyPaymentSchema, cancelOrderSchema, rateDeliverySchema } from '../validators/order.validator.js';

const router = Router();
const customerAuth = [authenticate, authorize('customer'), enforceAccountStatus];

// Auth routes
router.post('/auth/phone/send-otp', otpLimiter, validate(sendPhoneCodeSchema), authController.sendPhoneCode);
router.post('/auth/phone/verify-otp', authLimiter, validate(verifyPhoneCodeSchema), authController.verifyPhoneCode);
router.post('/auth/verify-otp', authLimiter, validate(otpSchema), authController.verifyOTP);
router.post('/auth/resend-otp', otpLimiter, validate(resendOtpSchema), authController.resendOTP);
router.post('/auth/forgot-password', authLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/auth/verify-reset-otp', authLimiter, validate(verifyResetOtpSchema), authController.verifyResetOTP);
router.post('/auth/reset-password', authLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);
router.post('/auth/refresh', validate(refreshTokenSchema), authController.refresh);
router.post('/auth/logout', validate(logoutSchema), authController.logout);
router.get('/auth/profile', ...customerAuth, authController.getProfile);
router.put('/auth/profile', ...customerAuth, validate(updateProfileSchema), authController.updateProfile);
router.post('/auth/profile/avatar', ...customerAuth, uploadSingle('avatar'), authController.uploadProfileAvatar);
router.post('/auth/change-password', ...customerAuth, validate(changePasswordSchema), authController.changePassword);

// Address routes (protected)
router.get('/addresses', ...customerAuth, addressController.getAddresses);
router.post('/addresses', ...customerAuth, validate(createAddressSchema), addressController.addAddress);
router.put('/addresses/:id', ...customerAuth, validate(updateAddressSchema), addressController.updateAddress);
router.delete('/addresses/:id', ...customerAuth, addressController.deleteAddress);
router.patch('/addresses/:id/default', ...customerAuth, addressController.setDefaultAddress);

// Wishlist routes (protected)
router.get('/wishlist', ...customerAuth, wishlistController.getWishlist);
router.post('/wishlist', ...customerAuth, wishlistController.addToWishlist);
router.delete('/wishlist/:productId', ...customerAuth, wishlistController.removeFromWishlist);

// Review routes
router.get('/reviews/product/:productId', reviewController.getProductReviews);
router.post('/reviews', ...customerAuth, reviewController.addReview);
router.get('/reviews/eligibility/:productId', ...customerAuth, reviewController.getReviewEligibility);
router.post('/reviews/:id/helpful', ...customerAuth, reviewController.voteHelpful);

// Order routes
router.get('/wallet', ...customerAuth, walletController.getWallet);
router.post('/orders', ...customerAuth, orderLimiter, validate(placeOrderSchema), orderController.placeOrder);
router.get('/orders', ...customerAuth, orderController.getUserOrders);
router.get('/orders/:id', ...customerAuth, orderController.getOrderDetail);
router.patch('/orders/:id/cancel', ...customerAuth, validate(cancelOrderSchema), orderController.cancelOrder);
router.post('/orders/:id/returns', ...customerAuth, validate(createReturnRequestSchema), orderController.createReturnRequest);
router.post('/orders/:id/rate-delivery', ...customerAuth, validate(rateDeliverySchema), orderController.rateDeliveryBoy);
router.get('/orders/:id/chat', ...customerAuth, chatController.getOrderChat);
router.post('/orders/:id/chat', ...customerAuth, chatController.sendOrderChatMessage);

// Support tickets (customer -> admin)
router.get('/support/ticket-types', ...customerAuth, supportController.getTicketTypes);
router.get('/support/tickets', ...customerAuth, supportController.getMyTickets);
router.post('/support/tickets', ...customerAuth, supportController.createTicket);
router.get('/support/tickets/:id', ...customerAuth, supportController.getMyTicket);
router.post('/support/tickets/:id/messages', ...customerAuth, supportController.replyToTicket);
router.patch('/support/tickets/:id/resolve', ...customerAuth, supportController.resolveTicket);
router.post('/returns/images', ...customerAuth, uploadMultiple('images', 6), orderController.uploadReturnImages);
router.get('/returns', ...customerAuth, orderController.getUserReturnRequests);
router.get('/returns/:id', ...customerAuth, orderController.getUserReturnRequestById);
 
// Payment routes
router.post('/payments/verify', ...customerAuth, paymentLimiter, validate(verifyPaymentSchema), paymentController.verifyPayment);



// Notification routes (protected)
router.get('/notifications', ...customerAuth, notificationController.getUserNotifications);
router.put('/notifications/:id/read', ...customerAuth, notificationController.markUserNotificationAsRead);
router.put('/notifications/read-all', ...customerAuth, notificationController.markAllUserNotificationsAsRead);
router.delete('/notifications/:id', ...customerAuth, notificationController.deleteUserNotification);
router.post('/notifications/fcm-token', ...customerAuth, notificationController.registerUserFcmToken);
router.delete('/notifications/fcm-token', ...customerAuth, notificationController.removeUserFcmToken);

export default router;
