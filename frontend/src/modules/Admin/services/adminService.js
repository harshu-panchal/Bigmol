/**
 * Admin API Service
 * All admin API calls go through this file.
 * Uses the single central axios instance from api.js which automatically:
 *  - Attaches Authorization: Bearer <adminToken> for /admin/* routes
 *  - Shows error toasts on failure
 *  - Redirects to /admin/login on 401
 */
import api from '../../../shared/utils/api';

// ─── Auth ─────────────────────────────────────────────────────────────────────
export const adminLogin = (email, password) =>
    api.post('/admin/auth/login', { email, password });

export const getAdminProfile = () =>
    api.get('/admin/auth/profile');

// ─── Analytics / Dashboard ────────────────────────────────────────────────────
export const getDashboardStats = (period = 'month') =>
    api.get('/admin/analytics/dashboard', { params: { period } });

export const getRevenueData = (period = 'monthly', params = {}) =>
    api.get('/admin/analytics/revenue', { params: { period, ...params } });

export const getOrderStatusBreakdown = () =>
    api.get('/admin/analytics/order-status');

export const getTopProducts = () =>
    api.get('/admin/analytics/top-products');

export const getCustomerGrowth = (period = 'monthly') =>
    api.get('/admin/analytics/customer-growth', { params: { period } });

export const getRecentOrders = () =>
    api.get('/admin/analytics/recent-orders');

export const getFinancialSummary = (period = 'monthly', params = {}) =>
    api.get('/admin/analytics/finance-summary', { params: { period, ...params } });

export const getProfitLoss = (period = 'monthly', params = {}) =>
    api.get('/admin/analytics/profit-loss', { params: { period, ...params } });

export const getOrderTrends = (period = 'daily', params = {}) =>
    api.get('/admin/analytics/order-trends', { params: { period, ...params } });

export const getPaymentBreakdown = () =>
    api.get('/admin/analytics/payment-breakdown');

// ─── Orders ───────────────────────────────────────────────────────────────────
export const getAllOrders = (params = {}, config = {}) =>
    api.get('/admin/orders', { params, ...config });

/** Page through /admin/orders (server clamps limit to 100) so overviews never truncate silently. */
export const fetchAllAdminOrdersPaged = async (params = {}, config = {}) => {
    const pageSize = Math.min(Math.max(Number.parseInt(params.limit, 10) || 100, 1), 100);
    let page = 1;
    let pages = 1;
    const allOrders = [];
    do {
        if (config?.signal?.aborted) break;
        const res = await getAllOrders({ ...params, page, limit: pageSize }, config);
        const payload = res?.data ?? res;
        const rows = Array.isArray(payload?.orders) ? payload.orders : [];
        allOrders.push(...rows);
        pages = Math.max(Number(payload?.pages || 1), 1);
        page += 1;
    } while (page <= pages && !config?.signal?.aborted);
    return allOrders;
};

export const getOrderById = (id) =>
    api.get(`/admin/orders/${id}`);

// Cancel / delivered / returned need a reason (saved in the order history).
export const updateOrderStatus = (id, status, reason) =>
    api.patch(`/admin/orders/${id}/status`, { status, ...(reason ? { reason } : {}) });

export const refreshOrderTracking = (id) => api.post(`/admin/orders/${id}/tracking/refresh`);

export const bulkUpdateOrderStatus = (orderIds, status, reason) =>
    api.patch('/admin/orders/bulk-status', { orderIds, status, ...(reason ? { reason } : {}) });

export const getOrdersNeedingAttention = () =>
    api.get('/admin/orders/attention');

/** action: 'retry' (send to Razorpay again) | 'mark_processed' (settled by hand) */
export const actOnOrderRefund = (orderId, refundId, action, note) =>
    api.post(`/admin/orders/${orderId}/refunds/${refundId}`, { action, ...(note ? { note } : {}) });

export const settleOrderEmi = (orderId, note) =>
    api.post(`/admin/orders/${orderId}/settle-emi`, { ...(note ? { note } : {}) });

export const assignDeliveryBoy = (id, deliveryBoyId) =>
    api.patch(`/admin/orders/${id}/assign-delivery`, { deliveryBoyId });

export const deleteOrder = (id) =>
    api.delete(`/admin/orders/${id}`);

export const bulkDeleteOrders = (orderIds) =>
    api.delete('/admin/orders/bulk-delete', { data: { orderIds } });

// ─── Products ─────────────────────────────────────────────────────────────────
export const getAllProducts = (params = {}) =>
    api.get('/admin/products', { params });

export const getProductById = (id) =>
    api.get(`/admin/products/${id}`);

export const createProduct = (data) =>
    api.post('/admin/products', data);

export const updateProduct = (id, data) =>
    api.put(`/admin/products/${id}`, data);

export const deleteProduct = (id) =>
    api.delete(`/admin/products/${id}`);

/** GST rates in use per category, plus the store default and the GST slabs. */
export const getTaxSummary = () =>
    api.get('/admin/products/tax-summary');

/** Sets the GST rate on every product in a category (and its sub-categories). */
export const setCategoryTaxRate = (categoryId, taxRate, includeSubcategories = true) =>
    api.put('/admin/products/tax-rate', { categoryId, taxRate, includeSubcategories });

// ─── Categories ───────────────────────────────────────────────────────────────
export const getAllCategories = () =>
    api.get('/admin/categories');

export const getPublicCategories = () =>
    api.get('/categories/all');

export const createCategory = (data) =>
    api.post('/admin/categories', data);

export const updateCategory = (id, data) =>
    api.put(`/admin/categories/${id}`, data);

export const deleteCategory = (id) =>
    api.delete(`/admin/categories/${id}`);

export const reorderCategories = (categoryIds) =>
    api.patch('/admin/categories/reorder', { categoryIds });

// ─── Brands ───────────────────────────────────────────────────────────────────
export const getAllBrands = () =>
    api.get('/admin/brands');

export const getPublicBrands = () =>
    api.get('/brands/all');

export const createBrand = (data) =>
    api.post('/admin/brands', data);

export const updateBrand = (id, data) =>
    api.put(`/admin/brands/${id}`, data);

export const deleteBrand = (id) =>
    api.delete(`/admin/brands/${id}`);

// ─── Vendors ──────────────────────────────────────────────────────────────────
export const getAllVendors = (params = {}) =>
    api.get('/admin/vendors', { params });

export const getVendorById = (id) =>
    api.get(`/admin/vendors/${id}`);

/** options: { documentsChecked, cancelOpenOrders } */
export const updateVendorStatus = (id, status, reason = '', options = {}) =>
    api.patch(`/admin/vendors/${id}/status`, { status, reason, ...options });

/** Mark a seller's PAN / GSTIN as checked (true) or not (false). */
export const verifyVendorDocuments = (id, verified) =>
    api.patch(`/admin/vendors/${id}/documents`, { verified });

/** percent: 12 means 12%. Applies to new orders only. */
export const updateCommissionRate = (id, percent) =>
    api.patch(`/admin/vendors/${id}/commission`, { commissionPercent: Number(percent) });

export const getVendorCommissions = (id, params = {}) =>
    api.get(`/admin/vendors/${id}/commissions`, { params });

// ─── Customers ────────────────────────────────────────────────────────────────
export const getAllCustomers = (params = {}) =>
    api.get('/admin/customers', { params });

export const getCustomerById = (id) =>
    api.get(`/admin/customers/${id}`);

export const updateCustomer = (id, data) =>
    api.put(`/admin/customers/${id}`, data);

export const updateCustomerStatus = (id, isActive, reason = '') =>
    api.patch(`/admin/customers/${id}/status`, { isActive, reason });

export const deleteCustomerAddress = (customerId, addressId) =>
    api.delete(`/admin/customers/${customerId}/addresses/${addressId}`);

export const getCustomerOrders = (id, params = {}) =>
    api.get(`/admin/customers/${id}/orders`, { params });

export const getCustomerTransactions = (params = {}) =>
    api.get('/admin/customers/transactions', { params });

export const getCustomerAddresses = (params = {}) =>
    api.get('/admin/customers/addresses', { params });

// ─── Delivery Boys ────────────────────────────────────────────────────────────
export const getAllDeliveryBoys = (params = {}) =>
    api.get('/admin/delivery-boys', { params });

export const createDeliveryBoy = (data) =>
    api.post('/admin/delivery-boys', data);

export const getDeliveryBoyById = (id) =>
    api.get(`/admin/delivery-boys/${id}`);

export const updateDeliveryBoyStatus = (id, isActive) =>
    api.patch(`/admin/delivery-boys/${id}/status`, { isActive });

export const updateDeliveryBoyApplicationStatus = (id, applicationStatus, reason = '') =>
    api.patch(`/admin/delivery-boys/${id}/application-status`, { applicationStatus, reason });

/** body: { amountReceived, reference?, notes?, acceptShortfall? } */
export const settleCash = (id, body) =>
    api.post(`/admin/delivery-boys/${id}/settle-cash`, body);

/** Cash a rider owes (orders) and their settlement history. */
export const getRiderCash = (id) =>
    api.get(`/admin/delivery-boys/${id}/cash`);

export const updateDeliveryBoy = (id, data) =>
    api.put(`/admin/delivery-boys/${id}`, data);

export const deleteDeliveryBoy = (id) =>
    api.delete(`/admin/delivery-boys/${id}`);

// ─── Return Requests ──────────────────────────────────────────────────────────
export const getAllReturnRequests = (params = {}, config = {}) =>
    api.get('/admin/return-requests', { params, ...config });

export const getReturnRequestById = (id) =>
    api.get(`/admin/return-requests/${id}`);

export const updateReturnRequestStatus = (id, statusOrPayload, adminNote = '') => {
    const payload =
        typeof statusOrPayload === 'object' && statusOrPayload !== null
            ? statusOrPayload
            : { status: statusOrPayload, adminNote };
    return api.patch(`/admin/return-requests/${id}/status`, payload);
};

export const assignDeliveryBoyForReturn = (id, deliveryBoyId) =>
    api.patch(`/admin/return-requests/${id}/assign-delivery`, { deliveryBoyId });

export const refreshAdminReturnTracking = (id) =>
    api.post(`/admin/return-requests/${id}/tracking/refresh`);

// ——— Reviews —————————————————————————————————————————————————————————————————————
export const getAllReviews = (params = {}) =>
    api.get('/admin/reviews', { params });

export const updateReviewStatus = (id, status) =>
    api.patch(`/admin/reviews/${id}/status`, { status });

export const deleteReview = (id) =>
    api.delete(`/admin/reviews/${id}`);

// ——— Support Tickets —————————————————————————————————————————————————————————————
export const getAllTickets = (params = {}, config = {}) =>
    api.get('/admin/support/tickets', { params, ...config });

export const getTicketById = (id) =>
    api.get(`/admin/support/tickets/${id}`);

export const updateTicketStatus = (id, status) =>
    api.patch(`/admin/support/tickets/${id}/status`, { status });

export const addTicketMessage = (id, message) =>
    api.post(`/admin/support/tickets/${id}/messages`, { message });

export const getAllTicketTypes = (params = {}) =>
    api.get('/admin/support/ticket-types', { params });

export const createTicketType = (data) =>
    api.post('/admin/support/ticket-types', data);

export const updateTicketType = (id, data) =>
    api.put(`/admin/support/ticket-types/${id}`, data);

export const deleteTicketType = (id) =>
    api.delete(`/admin/support/ticket-types/${id}`);

export const getOrderChatThreads = (params = {}) =>
    api.get('/admin/support/order-chats', { params });

export const getOrderChatMessages = (threadId) =>
    api.get(`/admin/support/order-chats/${threadId}/messages`);

// ─── Reports ──────────────────────────────────────────────────────────────────
export const getSalesReport = (params = {}) =>
    api.get('/admin/reports/sales', { params });

export const getSellerPayouts = () => api.get('/admin/payouts');
export const getSellerPayout = (vendorId) => api.get(`/admin/payouts/${vendorId}`);
export const paySeller = (vendorId, data) => api.post(`/admin/payouts/${vendorId}`, data);
export const getPayoutHistory = (params = {}) => api.get('/admin/payouts-history', { params });

export const getShippingReport = (params = {}) =>
    api.get('/admin/reports/shipping', { params });

export const getInventoryReport = (params = {}) =>
    api.get('/admin/reports/inventory', { params });

// ─── Settings ─────────────────────────────────────────────────────────────────
export const getSettings = () =>
    api.get('/admin/settings');

export const updateSettings = (data) =>
    api.put('/admin/settings', data);

export const uploadHeroImage = (file) => {
    const formData = new FormData();
    formData.append('image', file);
    return api.post('/admin/settings/hero-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

export const deleteHeroImage = () =>
    api.delete('/admin/settings/hero-image');

// ─── Marketing & Promotions ──────────────────────────────────────────────────
// Coupons
export const getAllCoupons = (params) => api.get('/admin/marketing/coupons', { params });
export const createCoupon = (data) => api.post('/admin/marketing/coupons', data);
export const updateCoupon = (id, data) => api.put(`/admin/marketing/coupons/${id}`, data);
export const deleteCoupon = (id) => api.delete(`/admin/marketing/coupons/${id}`);

// Banners
export const getAllBanners = () => api.get('/admin/marketing/banners');
export const createBanner = (data) => api.post('/admin/marketing/banners', data);
export const reorderBanners = (items) => api.patch('/admin/marketing/banners/reorder', { items });
export const updateBanner = (id, data) => api.put(`/admin/marketing/banners/${id}`, data);
export const deleteBanner = (id) => api.delete(`/admin/marketing/banners/${id}`);

// Campaigns
export const getAllCampaigns = (params) => api.get('/admin/marketing/campaigns', { params });
export const createCampaign = (data) => api.post('/admin/marketing/campaigns', data);
export const updateCampaign = (id, data) => api.put(`/admin/marketing/campaigns/${id}`, data);
export const deleteCampaign = (id) => api.delete(`/admin/marketing/campaigns/${id}`);

// Image Uploads
export const uploadAdminImage = (file, folder = 'general', publicId) => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('folder', folder);
    if (publicId) {
        formData.append('publicId', publicId);
    }
    return api.post('/admin/uploads/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

// ─── Notifications ────────────────────────────────────────────────────────────
export const sendPushNotification = (data) =>
    api.post('/admin/notifications/push', data);

export const sendCustomMessage = (data) =>
    api.post('/admin/notifications/message', data);

// ─── Policies ─────────────────────────────────────────────────────────────────
export const getPolicy = (type) =>
    api.get(`/admin/policies/${type}`);

export const updatePolicy = (type, content) =>
    api.put(`/admin/policies/${type}`, { content });

// ─── Header Notifications ─────────────────────────────────────────────────────
export const getAdminNotifications = (params, config = {}) =>
    api.get('/admin/notifications', { params, ...config });
export const markNotificationAsRead = (id) => api.put(`/admin/notifications/${id}/read`);
export const markAllNotificationsAsRead = () => api.put('/admin/notifications/read-all');

export const sendTestEmail = (to) =>
    api.post('/admin/settings/test-email', { to });
