import api from '../../../shared/utils/api';

// ─── AUTH ──────────────────────────────────────────────────────────────────────

/**
 * Register a new vendor (pending approval + OTP email sent)
 * @param {{ name, email, password, phone, storeName, storeDescription }} data
 */
export const registerVendor = (data) => api.post('/vendor/auth/register', data);

/**
 * Verify email OTP after registration
 * @param {string} email
 * @param {string} otp
 */
export const verifyVendorOTP = (email, otp) =>
    api.post('/vendor/auth/verify-otp', { email, otp });

/**
 * Resend OTP to vendor email (vendor must still be unverified)
 * @param {string} email
 */
export const resendVendorOTP = (email) =>
    api.post('/vendor/auth/resend-otp', { email });

/**
 * Request reset OTP for vendor forgot password flow
 * @param {string} email
 */
export const forgotVendorPassword = (email) =>
    api.post('/vendor/auth/forgot-password', { email });

/**
 * Verify reset OTP
 * @param {string} email
 * @param {string} otp
 */
export const verifyVendorResetOTP = (email, otp) =>
    api.post('/vendor/auth/verify-reset-otp', { email, otp });

/**
 * Reset vendor password after reset OTP verification
 * @param {string} email
 * @param {string} password
 * @param {string} confirmPassword
 */
export const resetVendorPassword = (email, password, confirmPassword) =>
    api.post('/vendor/auth/reset-password', { email, password, confirmPassword });

/**
 * Login vendor — returns { accessToken, refreshToken, vendor }
 * @param {string} email
 * @param {string} password
 */
export const loginVendor = (email, password) =>
    api.post('/vendor/auth/login', { email, password });

/**
 * Get current vendor profile
 */
export const getVendorProfile = () => api.get('/vendor/auth/profile');

/**
 * Update vendor profile (name, phone, storeName, storeDescription, address)
 * @param {{ name?, phone?, storeName?, storeDescription?, address? }} data
 */
export const updateVendorProfile = (data) => api.put('/vendor/auth/profile', data);

/** Returns { accessToken, refreshToken, passwordChangedAt }: other devices are signed out. */
export const changeVendorPassword = (currentPassword, newPassword) =>
    api.post('/vendor/auth/change-password', { currentPassword, newPassword });

/** Sends a 6-digit code to the new address. */
export const requestVendorEmailChange = (newEmail, currentPassword) =>
    api.post('/vendor/auth/change-email/request', { newEmail, currentPassword });

/** Returns { email, accessToken, refreshToken }: other devices are signed out. */
export const confirmVendorEmailChange = (otp) =>
    api.post('/vendor/auth/change-email/confirm', { otp });


// ─── PRODUCTS ──────────────────────────────────────────────────────────────────

/**
 * Get paginated products for the authenticated vendor
 * @param {{ page?, limit?, search?, stock? }} params
 */
export const getVendorProducts = (params = {}) =>
    api.get('/vendor/products', { params });

/**
 * Get single product details for the authenticated vendor
 * @param {string} id - MongoDB _id
 */
export const getVendorProductById = (id) =>
    api.get(`/vendor/products/${id}`);

/**
 * Create a new product
 * @param {object} data
 */
export const createVendorProduct = (data) => api.post('/vendor/products', data);

/**
 * Update an existing product
 * @param {string} id  — MongoDB _id
 * @param {object} data
 */
export const updateVendorProduct = (id, data) =>
    api.put(`/vendor/products/${id}`, data);

/**
 * Delete a product
 * @param {string} id  — MongoDB _id
 */
export const deleteVendorProduct = (id) =>
    api.delete(`/vendor/products/${id}`);

/**
 * Update stock quantity for a product (auto-updates stock status)
 * @param {string} id  — MongoDB _id
 * @param {number|object} data — number or { stockQuantity, stock, lowStockThreshold, variants }
 */
export const updateVendorProductStock = (id, data) =>
    api.patch(`/vendor/products/${id}/stock`, typeof data === 'number' ? { stockQuantity: data } : data);


// ─── ORDERS ────────────────────────────────────────────────────────────────────

/**
 * Get paginated orders containing this vendor's items
 * @param {{ page?, limit?, status? }} params
 */
export const getVendorOrders = (params = {}) =>
    api.get('/vendor/orders', { params });

/**
 * Get all vendor orders by paging through the vendor orders endpoint.
 * Keeps UI accurate for large datasets.
 * @param {{ limit?: number, status?: string }} params
 */
export const getAllVendorOrders = async (params = {}) => {
    const pageSize = Math.max(Number.parseInt(params.limit, 10) || 100, 1);
    let page = 1;
    let pages = 1;
    let total = 0;
    const allOrders = [];

    do {
        const res = await getVendorOrders({ ...params, page, limit: pageSize });
        const payload = res?.data ?? res;
        const orders = Array.isArray(payload?.orders) ? payload.orders : [];
        allOrders.push(...orders);
        total = Number(payload?.total || allOrders.length);
        pages = Math.max(Number(payload?.pages || 1), 1);
        page += 1;
    } while (page <= pages);

    return {
        orders: allOrders,
        total,
        page: 1,
        pages,
    };
};

/**
 * Get a single order (by orderId or _id) for the authenticated vendor
 * @param {string} id
 */
export const getVendorOrderById = (id) =>
    api.get(`/vendor/orders/${id}`);

/**
 * Update the status of this vendor's items in an order
 * @param {string} orderId  — the order's _id or orderId
 * @param {'processing'|'shipped'|'cancelled'} status  accept, hand to rider, or cancel (reason required)
 * @param {string} [reason]
 */
export const updateVendorOrderStatus = (orderId, status, reason) =>
    api.patch(`/vendor/orders/${orderId}/status`, { status, ...(reason ? { reason } : {}) });

// Pickup addresses (where the courier collects parcels)
export const getPickupLocations = () => api.get('/vendor/pickup-locations');
export const createPickupLocation = (data) => api.post('/vendor/pickup-locations', data);
export const updatePickupLocation = (id, data) => api.put(`/vendor/pickup-locations/${id}`, data);
export const deletePickupLocation = (id) => api.delete(`/vendor/pickup-locations/${id}`);
export const setDefaultPickupLocation = (id) => api.patch(`/vendor/pickup-locations/${id}/default`);

/** Packed: book the courier (Shiprocket). pkg = { weight (kg), length, breadth, height (cm) } */
export const shipVendorOrder = (orderId, pkg) => api.post(`/vendor/orders/${orderId}/ship`, pkg);

export const refreshVendorOrderTracking = (orderId) => api.post(`/vendor/orders/${orderId}/tracking/refresh`);

/** Manual delivery: assign (or create + assign) a seller delivery boy and optionally dispatch immediately */
export const sendVendorManualDelivery = (orderId, data) =>
    api.post(`/vendor/orders/${orderId}/manual-delivery`, data);

export const completeVendorManualDelivery = (orderId, otp, note) =>
    api.post(`/vendor/orders/${orderId}/manual-delivery/complete`, { otp, ...(note ? { note } : {}) });

export const resendVendorManualDeliveryOtp = (orderId) =>
    api.post(`/vendor/orders/${orderId}/manual-delivery/resend-otp`);

export const resendVendorSellerPickupOtp = (orderId) =>
    api.post(`/vendor/orders/${orderId}/manual-delivery/resend-pickup-otp`);

// ─── SELLER DELIVERY BOYS ─────────────────────────────────────────────────────
export const getVendorDeliveryBoys = (params = {}) =>
    api.get('/vendor/delivery-boys', { params });

export const getVendorDeliveryBoyById = (id) =>
    api.get(`/vendor/delivery-boys/${id}`);

export const createVendorDeliveryBoy = (data) =>
    api.post('/vendor/delivery-boys', data);

export const updateVendorDeliveryBoy = (id, data) =>
    api.put(`/vendor/delivery-boys/${id}`, data);

export const updateVendorDeliveryBoyStatus = (id, isActive) =>
    api.patch(`/vendor/delivery-boys/${id}/status`, { isActive });

export const deleteVendorDeliveryBoy = (id) =>
    api.delete(`/vendor/delivery-boys/${id}`);

/**
 * Get customers for the authenticated vendor
 * @param {{ search?: string }} params
 */
export const getVendorCustomers = (params = {}) =>
    api.get('/vendor/customers', { params });

/**
 * Get one customer detail for the authenticated vendor
 * @param {string} id
 * @param {{ page?: number, limit?: number }} params
 */
export const getVendorCustomerById = (id, params = {}) =>
    api.get(`/vendor/customers/${id}`, { params });

/**
 * Get vendor chat threads
 */
export const getVendorChatThreads = () =>
    api.get('/vendor/chat/threads');

/**
 * Get vendor chat messages by thread id
 * @param {string} id
 */
export const getVendorChatMessages = (id) =>
    api.get(`/vendor/chat/threads/${id}/messages`);

/**
 * Send vendor chat message
 * @param {string} id
 * @param {string} message
 */
export const sendVendorChatMessage = (id, message) =>
    api.post(`/vendor/chat/threads/${id}/messages`, { message });

/**
 * Mark vendor chat as read
 * @param {string} id
 */
export const markVendorChatRead = (id) =>
    api.patch(`/vendor/chat/threads/${id}/read`);

/**
 * Update vendor chat status
 * @param {string} id
 * @param {'active'|'resolved'} status
 */
export const updateVendorChatStatus = (id, status) =>
    api.patch(`/vendor/chat/threads/${id}/status`, { status });

/**
 * Get vendor notifications
 * @param {{ page?: number, limit?: number, type?: string, isRead?: string }} params
 */
export const getVendorNotifications = (params = {}, config = {}) =>
    api.get('/vendor/notifications', { params, ...config });

/**
 * Mark a vendor notification as read
 * @param {string} id
 */
export const markVendorNotificationAsRead = (id) =>
    api.put(`/vendor/notifications/${id}/read`);

/**
 * Mark all vendor notifications as read
 */
export const markAllVendorNotificationsAsRead = () =>
    api.put('/vendor/notifications/read-all');

/**
 * Delete vendor notification
 * @param {string} id
 */
export const deleteVendorNotification = (id) =>
    api.delete(`/vendor/notifications/${id}`);

/**
 * Get inventory report for the authenticated vendor
 * @param {{ lowStockOnly?: boolean }} params
 */
export const getVendorInventoryReport = (params = {}) =>
    api.get('/vendor/inventory/reports', { params });

/**
 * Get performance metrics for the authenticated vendor
 */
export const getVendorPerformanceMetrics = (params = {}) =>
    api.get('/vendor/performance/metrics', { params });


/**
 * Get paginated return requests for the authenticated vendor
 * @param {{ page?, limit?, search?, status? }} params
 */
export const getVendorReturnRequests = (params = {}) =>
    api.get('/vendor/return-requests', { params });

/**
 * Get all vendor return requests by paging through the vendor return endpoint.
 * @param {{ limit?: number, search?: string, status?: string }} params
 */
export const getAllVendorReturnRequests = async (params = {}) => {
    const pageSize = Math.max(Number.parseInt(params.limit, 10) || 100, 1);
    let page = 1;
    let pages = 1;
    let total = 0;
    const allRequests = [];

    do {
        const res = await getVendorReturnRequests({ ...params, page, limit: pageSize });
        const payload = res?.data ?? res;
        const pageRequests = Array.isArray(payload?.returnRequests) ? payload.returnRequests : [];
        allRequests.push(...pageRequests);

        const pagination = payload?.pagination || {};
        total = Number(pagination?.total || allRequests.length);
        pages = Math.max(Number(pagination?.pages || 1), 1);
        page += 1;
    } while (page <= pages);

    return {
        returnRequests: allRequests,
        pagination: {
            total,
            page: 1,
            limit: pageSize,
            pages,
        },
    };
};

/**
 * Get a single return request for the authenticated vendor
 * @param {string} id
 */
export const getVendorReturnRequestById = (id) =>
    api.get(`/vendor/return-requests/${id}`);

/**
 * Update return request status for the authenticated vendor
 * @param {string} id
 * @param {{ status?: 'pending'|'approved'|'processing'|'rejected'|'completed', refundStatus?: 'pending'|'processed'|'failed', rejectionReason?: string }} payload
 */
export const updateVendorReturnRequestStatus = (id, payload) =>
    api.patch(`/vendor/return-requests/${id}/status`, payload);

export const assignVendorReturnDelivery = (id, deliveryBoyId) =>
    api.patch(`/vendor/return-requests/${id}/assign-delivery`, { deliveryBoyId });

export const shipVendorReturnRequest = (id, payload) =>
    api.post(`/vendor/return-requests/${id}/ship`, payload);

export const refreshVendorReturnTracking = (id) =>
    api.post(`/vendor/return-requests/${id}/tracking/refresh`);

/**
 * Get paginated product reviews for the authenticated vendor
 * @param {{ page?, limit?, rating?, productId? }} params
 */
export const getVendorReviews = (params = {}) =>
    api.get('/vendor/reviews', { params });

/**
 * Get all vendor reviews by paging through the vendor reviews endpoint.
 * @param {{ limit?: number, rating?: number|string, productId?: string }} params
 */
export const getAllVendorReviews = async (params = {}) => {
    const pageSize = Math.max(Number.parseInt(params.limit, 10) || 100, 1);
    let page = 1;
    let pages = 1;
    let total = 0;
    const allReviews = [];

    do {
        const res = await getVendorReviews({ ...params, page, limit: pageSize });
        const payload = res?.data ?? res;
        const pageReviews = Array.isArray(payload?.reviews) ? payload.reviews : [];
        allReviews.push(...pageReviews);

        const pagination = payload?.pagination || {};
        total = Number(pagination?.total || allReviews.length);
        pages = Math.max(Number(pagination?.pages || 1), 1);
        page += 1;
    } while (page <= pages);

    return {
        reviews: allReviews,
        pagination: {
            total,
            page: 1,
            limit: pageSize,
            pages,
        },
    };
};


/**
 * Add vendor response to a review
 * @param {string} id
 * @param {string} response
 */
export const addVendorReviewResponse = (id, response) =>
    api.patch(`/vendor/reviews/${id}/response`, { response });


/**
 * Get all shipping zones for authenticated vendor
 */
export const getVendorShippingZones = () =>
    api.get('/vendor/shipping/zones');

/**
 * Create shipping zone
 * @param {{ name: string, countries: string[] }} payload
 */
export const createVendorShippingZone = (payload) =>
    api.post('/vendor/shipping/zones', payload);

/**
 * Update shipping zone
 * @param {string} id
 * @param {{ name?: string, countries?: string[] }} payload
 */
export const updateVendorShippingZone = (id, payload) =>
    api.put(`/vendor/shipping/zones/${id}`, payload);

/**
 * Delete shipping zone
 * @param {string} id
 */
export const deleteVendorShippingZone = (id) =>
    api.delete(`/vendor/shipping/zones/${id}`);

/**
 * Get all shipping rates for authenticated vendor
 */
export const getVendorShippingRates = () =>
    api.get('/vendor/shipping/rates');

/**
 * Create shipping rate
 * @param {{ zoneId: string, name: string, rate: number, freeShippingThreshold?: number }} payload
 */
export const createVendorShippingRate = (payload) =>
    api.post('/vendor/shipping/rates', payload);

/**
 * Update shipping rate
 * @param {string} id
 * @param {{ zoneId?: string, name?: string, rate?: number, freeShippingThreshold?: number }} payload
 */
export const updateVendorShippingRate = (id, payload) =>
    api.put(`/vendor/shipping/rates/${id}`, payload);

/**
 * Delete shipping rate
 * @param {string} id
 */
export const deleteVendorShippingRate = (id) =>
    api.delete(`/vendor/shipping/rates/${id}`);


// ─── EARNINGS ──────────────────────────────────────────────────────────────────

/**
 * Get earnings summary + commission history
 * Returns { summary: { totalEarnings, pendingEarnings, paidEarnings, totalCommission, totalOrders }, commissions: [...] }
 */
export const getVendorEarnings = (params = {}) => api.get('/vendor/earnings', { params });

/** Everything the dashboard shows, counted on the server. */
export const getVendorDashboard = () => api.get('/vendor/dashboard');


// ─── BANK DETAILS ───────────────────────────────────────────────────────────────

/**
 * Update vendor bank/payment details (stored server-side, select:false)
 * @param {{ accountName?, accountNumber?, bankName?, ifscCode? }} data
 */
/** { pan (masked), hasPan, gstin, status: missing|unverified|verified } */
export const getVendorTaxDetails = () =>
    api.get('/vendor/auth/tax-details');

/** data: { pan?, gstin, currentPassword }. A blank PAN keeps the one on file. */
export const updateVendorTaxDetails = (data) =>
    api.put('/vendor/auth/tax-details', data);

export const getVendorBankDetails = () =>
    api.get('/vendor/auth/bank-details');

/** data: { currentPassword, bank?: {...}, upiId? } */
export const updateVendorBankDetails = (data) =>
    api.put('/vendor/auth/bank-details', data);

/**
 * Upload a single vendor image using multer + Cloudinary pipeline
 * @param {File} file
 * @param {string} folder
 * @param {string} [publicId]
 */
export const uploadVendorImage = (file, folder = 'vendors/products', publicId) => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('folder', folder);
    if (publicId) {
        formData.append('publicId', publicId);
    }
    return api.post('/vendor/uploads/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

/**
 * Upload multiple vendor images using multer + Cloudinary pipeline
 * @param {File[]} files
 * @param {string} folder
 */
export const uploadVendorImages = (files, folder = 'vendors/products') => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    formData.append('folder', folder);
    return api.post('/vendor/uploads/images', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

// ─── Support tickets (seller → admin) ───
export const getVendorTicketTypes = () => api.get('/vendor/support/ticket-types');
export const getVendorTickets = () => api.get('/vendor/support/tickets');
export const createVendorTicket = (data) => api.post('/vendor/support/tickets', data);
export const getVendorTicket = (id) => api.get(`/vendor/support/tickets/${id}`);
export const replyVendorTicket = (id, message, attachments = []) => api.post(`/vendor/support/tickets/${id}/messages`, { message, attachments });
export const resolveVendorTicket = (id) => api.patch(`/vendor/support/tickets/${id}/resolve`);

/** Delivery settings: shipping on/off, defaults, packing days, holidays, blocked PINs, COD rules */
export const getVendorDeliverySettings = () =>
    api.get('/vendor/shipping/settings');

export const updateVendorDeliverySettings = (payload) =>
    api.put('/vendor/shipping/settings', payload);

/** What a customer at this PIN would pay: { pincode, subtotal, weightGrams } */
export const previewVendorShipping = (params) =>
    api.get('/vendor/shipping/preview', { params });


// Campaigns & Promotions (Seller Opt-in & Product Selection)
export const getVendorCampaigns = () => api.get('/vendor/campaigns');
export const joinVendorCampaign = (id, data) => api.post(`/vendor/campaigns/${id}/join`, data);
export const leaveVendorCampaign = (id) => api.post(`/vendor/campaigns/${id}/leave`);
