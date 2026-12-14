import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api from '../utils/api';

const isMongoId = (value) => /^[a-fA-F0-9]{24}$/.test(String(value || ''));

const normalizeOrderItem = (item) => ({
  ...item,
  id: item?.id || item?.productId || item?._id,
});

const normalizeVendorGroup = (group) => ({
  ...group,
  vendorId: String(group?.vendorId || ''),
  items: Array.isArray(group?.items) ? group.items.map(normalizeOrderItem) : [],
});

const normalizeOrder = (order) => {
  const id = order?.id || order?.orderId || order?._id;
  return {
    ...order,
    id,
    date: order?.date || order?.createdAt || new Date().toISOString(),
    userId: order?.userId || null,
    items: Array.isArray(order?.items) ? order.items.map(normalizeOrderItem) : [],
    vendorItems: Array.isArray(order?.vendorItems)
      ? order.vendorItems.map(normalizeVendorGroup)
      : [],
  };
};

const normalizePublicTrackingOrder = (order) =>
  normalizeOrder({
    ...order,
    id: order?.orderId || order?._id,
    date: order?.createdAt || order?.date,
    items: [],
    // Courier details only (vendor name, status, shipment), so tracking works signed out.
    vendorItems: Array.isArray(order?.vendorItems) ? order.vendorItems : [],
  });

let pendingIdempotency = null;

const buildIdempotencyKey = (payload, userId = null) => {
  const base = JSON.stringify({
    userId: userId || null,
    items: payload?.items || [],
    shippingAddress: payload?.shippingAddress || {},
    paymentMethod: payload?.paymentMethod || "",
    couponCode: payload?.couponCode || "",
    shippingOption: payload?.shippingOption || "standard",
    emiDetails: payload?.emiDetails || null,
    downPaymentAmount: payload?.downPaymentAmount ?? null,
    useWallet: Boolean(payload?.useWallet),
  });

  if (
    pendingIdempotency &&
    pendingIdempotency.base === base &&
    pendingIdempotency.expiresAt > Date.now()
  ) {
    return pendingIdempotency.key;
  }

  let hash = 0;
  for (let i = 0; i < base.length; i += 1) {
    hash = (hash << 5) - hash + base.charCodeAt(i);
    hash |= 0;
  }
  const attemptNonce =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const key = `ord-${Math.abs(hash)}-${payload?.items?.length || 0}-${attemptNonce}`;
  pendingIdempotency = { base, key, expiresAt: Date.now() + 5 * 60 * 1000 };
  return key;
};

export const useOrderStore = create(
  persist(
    (set, get) => ({
      orders: [],
      isLoading: false,
      hasFetched: false,
      lastError: null,
      orderPagination: { total: 0, page: 1, pages: 1, limit: 20 },

      // Create a new order
      createOrder: async (orderData) => {
        const items = Array.isArray(orderData?.items) ? orderData.items : [];
        
        // Defensive checks
        if (items.length === 0) {
          throw new Error('Your cart is empty. Please add items before checking out.');
        }

        if (!orderData.shippingAddress || !orderData.shippingAddress.address) {
          throw new Error('Shipping address is required.');
        }

        if (!orderData.paymentMethod) {
          throw new Error('Payment method is required.');
        }

        const hasInvalidProductIds = items.some((item) => !isMongoId(item?.productId || item?.id));
        if (hasInvalidProductIds) {
          throw new Error('Some cart items are outdated. Please refresh your cart and try again.');
        }

        set({ isLoading: true, lastError: null });
        try {
          const payload = {
            items: items.map((item) => ({
              productId: item.productId || item.id,
              quantity: Number(item.quantity || 1),
              price: Number(item.price || 0),
              variant: item.variant || undefined,
            })),
            shippingAddress: {
              name: String(orderData.shippingAddress.name || "").trim(),
              email: String(orderData.shippingAddress.email || "").trim(),
              phone: String(orderData.shippingAddress.phone || "").trim(),
              address: String(orderData.shippingAddress.address || "").trim(),
              city: String(orderData.shippingAddress.city || "").trim(),
              state: String(orderData.shippingAddress.state || "").trim(),
              zipCode: String(orderData.shippingAddress.zipCode || "").trim(),
              country: String(orderData.shippingAddress.country || "India").trim(),
            },
            paymentMethod: orderData.paymentMethod,
            totalAmount: Number(orderData.totalAmount || 0),
            couponCode: orderData.couponCode || undefined,
            shippingOption: orderData.shippingOption || 'standard',
            emiDetails: orderData.emiDetails ? {
              provider: String(orderData.emiDetails.provider || "").toLowerCase(),
              tenure: Number(orderData.emiDetails.tenure || 0),
              installment: Number(orderData.emiDetails.installment || 0),
            } : undefined,
            downPaymentAmount: Number(orderData.downPaymentAmount || 0),
            useWallet: Boolean(orderData.useWallet),
          };

          const idempotencyKey = buildIdempotencyKey(payload, orderData.userId);

          const response = await api.post('/user/orders', payload, {
            headers: {
              "x-idempotency-key": idempotencyKey,
            },
          });
          pendingIdempotency = null;
          
          const data = response?.data?.data ?? response?.data ?? response;
          const createdOrderId = data?.orderId;

          if (!createdOrderId) {
            console.error("ORDER_CREATION_MISSING_ID:", data);
            throw new Error('Invalid order creation response from server.');
          }

          const createdOrder = await get().fetchOrderById(createdOrderId);
          if (!createdOrder) {
            throw new Error('Order created but could not be fetched. Please check your orders.');
          }

          set({ isLoading: false, lastError: null });
          return createdOrder;
        } catch (error) {
          const status = error?.response?.status;
          if (status && status >= 400 && status < 500 && status !== 409) {
            pendingIdempotency = null;
          }
          const backendError = error?.response?.data?.message || error?.response?.data?.error || error?.message;
          console.error("ORDER_PLACEMENT_FAILED:", {
            status: error?.response?.status,
            data: error?.response?.data,
            message: backendError
          });
          
          set({ isLoading: false, lastError: backendError || 'Failed to place order.' });
          throw new Error(backendError || 'Failed to place order.');
        }
      },

      fetchUserOrders: async (page = 1, limit = 20) => {
        set({ isLoading: true, lastError: null });
        try {
          const response = await api.get('/user/orders', { params: { page, limit } });
          const payload = response?.data ?? response;
          const list = Array.isArray(payload?.orders)
            ? payload.orders.map(normalizeOrder)
            : [];
          const pagination = {
            total: Number(payload?.total || 0),
            page: Number(payload?.page || page),
            pages: Number(payload?.pages || 1),
            limit: Number(limit),
          };

          set((state) => ({
            orders: page === 1 ? list : [...state.orders, ...list],
            hasFetched: true,
            isLoading: false,
            lastError: null,
            orderPagination: pagination,
          }));

          return { orders: list, pagination };
        } catch (error) {
          set({ isLoading: false, lastError: error?.message || 'Failed to fetch orders.' });
          throw error;
        }
      },

      fetchOrderById: async (orderId, options = {}) => {
        // Always hit the server: the cached copy stays in state for instant render,
        // and pages poll this for live status/tracking.
        try {
          const response = await api.get(`/user/orders/${orderId}`, { silent: options?.silent !== false });
          const payload = response?.data ?? response;
          const normalized = normalizeOrder(payload);

          set((state) => ({
            orders: [normalized, ...state.orders.filter((o) => String(o.id) !== String(normalized.id))],
            lastError: null,
          }));

          return normalized;
        } catch (error) {
          set({ lastError: error?.message || 'Failed to fetch order.' });
          return null;
        }
      },

      fetchPublicTrackingOrder: async (orderId, options = {}) => {
        // Always hit the server: the cached copy stays in state for instant render,
        // and pages poll this for live status/tracking.
        try {
          const response = await api.get(`/orders/track/${orderId}`, { silent: Boolean(options?.silent) });
          const payload = response?.data ?? response;
          const normalized = normalizePublicTrackingOrder(payload);

          set((state) => ({
            orders: [normalized, ...state.orders.filter((o) => String(o.id) !== String(normalized.id))],
            lastError: null,
          }));

          return normalized;
        } catch (error) {
          set({ lastError: error?.message || 'Failed to track order.' });
          return null;
        }
      },

      ensureHydrated: () => {
        if (!localStorage.getItem('token')) return;
        const state = get();
        if (!state.hasFetched && !state.isLoading) {
          state.fetchUserOrders(1, 30).catch(() => null);
        }
      },

      // Get a single order by ID
      getOrder: (orderId) => {
        const state = get();
        return state.orders.find((order) => String(order.id) === String(orderId));
      },

      // Get all orders for a user (or guest orders if userId is null)
      getAllOrders: (userId = null) => {
        const state = get();
        if (userId === null) {
          return state.orders.filter((order) => order.userId === null || order.userId === undefined);
        }
        return state.orders.filter((order) => String(order.userId) === String(userId));
      },

      // Get orders for a specific vendor
      getVendorOrders: (vendorId) => {
        const state = get();
        return state.orders.filter((order) => {
          if (!order.vendorItems) return false;
          return order.vendorItems.some(
            (vi) => String(vi.vendorId) === String(vendorId) || Number(vi.vendorId) === Number(vendorId)
          );
        });
      },

      // Get order items for a specific vendor from an order
      getVendorOrderItems: (orderId, vendorId) => {
        const order = get().getOrder(orderId);
        if (!order || !order.vendorItems) return null;

        const vendorItem = order.vendorItems.find(
          (vi) => String(vi.vendorId) === String(vendorId) || Number(vi.vendorId) === Number(vendorId)
        );
        return vendorItem || null;
      },

      // Update order status locally (used by non-user modules)
      updateOrderStatus: (orderId, newStatus) => {
        set((state) => ({
          orders: state.orders.map((order) =>
            String(order.id) === String(orderId) ? { ...order, status: newStatus } : order
          ),
        }));
      },

      // Cancel an order
      cancelOrder: async (orderId, reason = 'Cancelled by customer') => {
        const order = get().getOrder(orderId);
        if (!order) return false;

        try {
          await api.patch(`/user/orders/${orderId}/cancel`, { reason });
        } catch (error) {
          throw error;
        }

        set((state) => ({
          orders: state.orders.map((o) =>
            String(o.id) === String(orderId)
              ? { ...o, status: 'cancelled', cancelledAt: new Date().toISOString() }
              : o
          ),
        }));

        return true;
      },

      uploadReturnImages: async (files = []) => {
        const formData = new FormData();
        files.forEach((file) => formData.append('images', file));
        const response = await api.post('/user/returns/images', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const payload = response?.data ?? response;
        return Array.isArray(payload?.urls) ? payload.urls : [];
      },

      requestReturn: async (orderId, payload = {}) => {
        const body = {
          reason: String(payload?.reason || '').trim(),
          ...(payload?.vendorId ? { vendorId: payload.vendorId } : {}),
          ...(Array.isArray(payload?.items) ? { items: payload.items } : {}),
          ...(Array.isArray(payload?.images) ? { images: payload.images } : {}),
        };

        const response = await api.post(`/user/orders/${orderId}/returns`, body);
        const data = response?.data ?? response;
        return data;
      },

      fetchUserReturns: async (pageOrOpts = 1, limit = 20, status = 'all') => {
        const params =
          typeof pageOrOpts === 'object' && pageOrOpts !== null
            ? {
                page: pageOrOpts.page ?? 1,
                limit: pageOrOpts.limit ?? 20,
                status: pageOrOpts.status ?? 'all',
                ...(pageOrOpts.orderId ? { orderId: pageOrOpts.orderId } : {}),
              }
            : { page: pageOrOpts, limit, status };
        const response = await api.get('/user/returns', { params });
        const payload = response?.data ?? response;
        return payload?.returnRequests || [];
      },

      resetOrders: () => {
        set({
          orders: [],
          hasFetched: false,
          lastError: null,
          orderPagination: { total: 0, page: 1, pages: 1, limit: 20 },
        });
      },
    }),
    {
      name: 'order-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        orders: state.orders.slice(0, 20),
        orderPagination: state.orderPagination,
      }),
    }
  )
);

