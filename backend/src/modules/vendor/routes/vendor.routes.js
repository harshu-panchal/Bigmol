import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import * as productController from '../controllers/product.controller.js';
import * as orderController from '../controllers/order.controller.js';
import * as pickupController from '../controllers/pickupLocation.controller.js';
import * as customerController from '../controllers/customer.controller.js';
import * as inventoryController from '../controllers/inventory.controller.js';
import * as performanceController from '../controllers/performance.controller.js';
import * as dashboardController from '../controllers/dashboard.controller.js';
import * as chatController from '../controllers/chat.controller.js';
import * as notificationController from '../controllers/notification.controller.js';
import * as returnController from '../controllers/return.controller.js';
import * as reviewController from '../controllers/review.controller.js';
import * as shippingController from '../controllers/shipping.controller.js';
import * as deliveryController from '../controllers/delivery.controller.js';
import * as uploadController from '../controllers/upload.controller.js';
import * as supportController from '../controllers/support.controller.js';
import * as campaignController from '../controllers/campaign.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize, enforceAccountStatus } from '../../../middlewares/authorize.js';
import { authLimiter, otpLimiter } from '../../../middlewares/rateLimiter.js';
import { validate } from '../../../middlewares/validate.js';
import {
    registerSchema,
    loginSchema,
    verifyOtpSchema,
    resendOtpSchema,
    refreshTokenSchema,
    logoutSchema,
    forgotPasswordSchema,
    verifyResetOtpSchema,
    resetPasswordSchema
} from '../validators/auth.validator.js';
import {
    createProductSchema,
    updateProductSchema,
    productIdParamSchema,
} from '../validators/product.validator.js';
import {
    vendorDeliveryListQuerySchema,
    vendorDeliveryBoyIdParamSchema,
    createVendorDeliveryBoySchema,
    updateVendorDeliveryBoySchema,
    updateVendorDeliveryStatusSchema,
    manualDeliverySchema,
    completeManualDeliverySchema,
} from '../validators/delivery.validator.js';
import { uploadSingle, uploadMultiple, uploadDeliveryDocuments } from '../../../middlewares/upload.js';

const router = Router();
const vendorAuth = [authenticate, authorize('vendor'), enforceAccountStatus];

// Auth
router.post('/auth/register', authLimiter, validate(registerSchema), authController.register);
router.post('/auth/verify-otp', authLimiter, validate(verifyOtpSchema), authController.verifyOTP);
router.post('/auth/resend-otp', otpLimiter, validate(resendOtpSchema), authController.resendOTP);
router.post('/auth/forgot-password', authLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/auth/verify-reset-otp', authLimiter, validate(verifyResetOtpSchema), authController.verifyResetOTP);
router.post('/auth/reset-password', authLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);
router.post('/auth/refresh', validate(refreshTokenSchema), authController.refresh);
router.post('/auth/logout', validate(logoutSchema), authController.logout);
router.get('/auth/profile', ...vendorAuth, authController.getProfile);
router.put('/auth/profile', ...vendorAuth, authController.updateProfile);
router.post('/auth/change-password', ...vendorAuth, authLimiter, authController.changePassword);
router.post('/auth/change-email/request', ...vendorAuth, authLimiter, authController.requestEmailChange);
router.post('/auth/change-email/confirm', ...vendorAuth, authLimiter, authController.confirmEmailChange);
router.get('/auth/bank-details', ...vendorAuth, authController.getBankDetails);
router.put('/auth/bank-details', ...vendorAuth, authLimiter, authController.updateBankDetails);
router.get('/auth/tax-details', ...vendorAuth, authController.getTaxDetails);
router.put('/auth/tax-details', ...vendorAuth, authLimiter, authController.updateTaxDetails);

// Products
router.get('/products', ...vendorAuth, productController.getVendorProducts);
router.get('/products/:id', ...vendorAuth, validate(productIdParamSchema, 'params'), productController.getVendorProductById);
router.post('/products', ...vendorAuth, validate(createProductSchema), productController.createProduct);
router.put('/products/:id', ...vendorAuth, validate(productIdParamSchema, 'params'), validate(updateProductSchema), productController.updateProduct);
router.patch('/products/:id/stock', ...vendorAuth, validate(productIdParamSchema, 'params'), productController.updateProductStock);
router.delete('/products/:id', ...vendorAuth, validate(productIdParamSchema, 'params'), productController.deleteProduct);

// Orders
router.get('/orders', ...vendorAuth, orderController.getVendorOrders);
router.get('/orders/:id', ...vendorAuth, orderController.getVendorOrderById);
router.patch('/orders/:id/status', ...vendorAuth, orderController.updateOrderStatus);
router.post('/orders/:id/ship', ...vendorAuth, orderController.shipOrder);
router.post('/orders/:id/manual-delivery', ...vendorAuth, validate(manualDeliverySchema), orderController.sendManualDelivery);
router.post('/orders/:id/manual-delivery/complete', ...vendorAuth, validate(completeManualDeliverySchema), orderController.completeManualDelivery);
router.post('/orders/:id/manual-delivery/resend-otp', ...vendorAuth, orderController.resendManualDeliveryOtp);
router.post('/orders/:id/manual-delivery/resend-pickup-otp', ...vendorAuth, orderController.resendSellerPickupOtpForVendor);

// Seller Delivery Boys (for Manual Delivery)
router.get('/delivery-boys', ...vendorAuth, validate(vendorDeliveryListQuerySchema, 'query'), deliveryController.getVendorDeliveryBoys);
const riderDocs = uploadDeliveryDocuments([{ name: 'drivingLicense', maxCount: 1 }, { name: 'aadharCard', maxCount: 1 }]);
router.post('/delivery-boys', ...vendorAuth, ...riderDocs, validate(createVendorDeliveryBoySchema), deliveryController.createVendorDeliveryBoy);
router.get('/delivery-boys/:id', ...vendorAuth, validate(vendorDeliveryBoyIdParamSchema, 'params'), deliveryController.getVendorDeliveryBoyById);
router.put('/delivery-boys/:id', ...vendorAuth, ...riderDocs, validate(vendorDeliveryBoyIdParamSchema, 'params'), validate(updateVendorDeliveryBoySchema), deliveryController.updateVendorDeliveryBoy);
router.patch('/delivery-boys/:id/status', ...vendorAuth, validate(vendorDeliveryBoyIdParamSchema, 'params'), validate(updateVendorDeliveryStatusSchema), deliveryController.updateVendorDeliveryBoyStatus);
router.delete('/delivery-boys/:id', ...vendorAuth, validate(vendorDeliveryBoyIdParamSchema, 'params'), deliveryController.deleteVendorDeliveryBoy);

// Pickup addresses (where the courier collects parcels)
router.get('/pickup-locations', ...vendorAuth, pickupController.listPickupLocations);
router.post('/pickup-locations', ...vendorAuth, pickupController.createPickupLocation);
router.put('/pickup-locations/:id', ...vendorAuth, pickupController.updatePickupLocation);
router.patch('/pickup-locations/:id/default', ...vendorAuth, pickupController.setDefaultPickupLocation);
router.delete('/pickup-locations/:id', ...vendorAuth, pickupController.deletePickupLocation);
router.post('/orders/:id/tracking/refresh', ...vendorAuth, orderController.refreshTracking);

// Customers
router.get('/customers', ...vendorAuth, customerController.getVendorCustomers);
router.get('/customers/:id', ...vendorAuth, customerController.getVendorCustomerById);

// Chat
router.get('/chat/threads', ...vendorAuth, chatController.getVendorChatThreads);
router.get('/chat/threads/:id/messages', ...vendorAuth, chatController.getVendorChatMessages);
router.post('/chat/threads/:id/messages', ...vendorAuth, chatController.sendVendorChatMessage);
router.patch('/chat/threads/:id/read', ...vendorAuth, chatController.markVendorChatRead);
router.patch('/chat/threads/:id/status', ...vendorAuth, chatController.updateVendorChatStatus);


// Notifications
router.get('/notifications', ...vendorAuth, notificationController.getVendorNotifications);
router.put('/notifications/:id/read', ...vendorAuth, notificationController.markVendorNotificationAsRead);
router.put('/notifications/read-all', ...vendorAuth, notificationController.markAllVendorNotificationsAsRead);
router.delete('/notifications/:id', ...vendorAuth, notificationController.deleteVendorNotification);
router.post('/notifications/fcm-token', ...vendorAuth, notificationController.registerVendorFcmToken);
router.delete('/notifications/fcm-token', ...vendorAuth, notificationController.removeVendorFcmToken);

// Inventory reports
router.get('/inventory/reports', ...vendorAuth, inventoryController.getInventoryReport);

// Performance metrics
router.get('/performance/metrics', ...vendorAuth, performanceController.getPerformanceMetrics);


// Earnings
router.get('/earnings', ...vendorAuth, orderController.getEarnings);
router.get('/dashboard', ...vendorAuth, dashboardController.getDashboard);

// Return requests
router.get('/return-requests', ...vendorAuth, returnController.getVendorReturnRequests);
router.get('/return-requests/:id', ...vendorAuth, returnController.getVendorReturnRequestById);
router.patch('/return-requests/:id/status', ...vendorAuth, returnController.updateVendorReturnRequestStatus);
router.patch('/return-requests/:id/assign-delivery', ...vendorAuth, returnController.assignVendorDeliveryBoyForPickup);
router.post('/return-requests/:id/ship', ...vendorAuth, returnController.shipVendorReturnRequest);
router.post('/return-requests/:id/tracking/refresh', ...vendorAuth, returnController.refreshVendorReturnTracking);

// Product reviews
router.get('/reviews', ...vendorAuth, reviewController.getVendorReviews);
router.patch('/reviews/:id/response', ...vendorAuth, reviewController.addVendorReviewResponse);



// Support tickets (seller -> admin)
router.get('/support/ticket-types', ...vendorAuth, supportController.getTicketTypes);
router.get('/support/tickets', ...vendorAuth, supportController.getMyTickets);
router.post('/support/tickets', ...vendorAuth, supportController.createTicket);
router.get('/support/tickets/:id', ...vendorAuth, supportController.getMyTicket);
router.post('/support/tickets/:id/messages', ...vendorAuth, supportController.replyToTicket);
router.patch('/support/tickets/:id/resolve', ...vendorAuth, supportController.resolveTicket);

// Shipping management
router.get('/shipping/zones', ...vendorAuth, shippingController.getShippingZones);
router.post('/shipping/zones', ...vendorAuth, shippingController.createShippingZone);
router.put('/shipping/zones/:id', ...vendorAuth, shippingController.updateShippingZone);
router.delete('/shipping/zones/:id', ...vendorAuth, shippingController.deleteShippingZone);
router.get('/shipping/rates', ...vendorAuth, shippingController.getShippingRates);
router.post('/shipping/rates', ...vendorAuth, shippingController.createShippingRate);
router.put('/shipping/rates/:id', ...vendorAuth, shippingController.updateShippingRate);
router.delete('/shipping/rates/:id', ...vendorAuth, shippingController.deleteShippingRate);
router.get('/shipping/settings', ...vendorAuth, shippingController.getDeliverySettings);
router.put('/shipping/settings', ...vendorAuth, shippingController.updateDeliverySettings);
router.get('/shipping/preview', ...vendorAuth, shippingController.previewShipping);

// Uploads (Cloudinary via temp local multer upload)
router.post('/uploads/image', ...vendorAuth, uploadSingle('image'), uploadController.uploadImage);
router.post('/uploads/images', ...vendorAuth, uploadMultiple('images', 8), uploadController.uploadImages);

// Campaigns & Promotions
router.get('/campaigns', ...vendorAuth, campaignController.getVendorCampaigns);
router.post('/campaigns/:id/join', ...vendorAuth, campaignController.joinVendorCampaign);
router.post('/campaigns/:id/leave', ...vendorAuth, campaignController.leaveVendorCampaign);

export default router;
