import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api from '../../../shared/utils/api';
import { useDeliveryNotificationStore } from './deliveryNotificationStore';

const normalizeDeliveryBoy = (raw) => {
  if (!raw) return null;
  const id = raw.id || raw._id;
  const status = raw.status
    ? raw.status
    : raw.isAvailable === false
      ? 'offline'
      : 'available';

  return {
    ...raw,
    id,
    _id: id,
    status,
  };
};

const mapBackendStatusToUI = (status, assignmentStatus = 'accepted') => {
  if (assignmentStatus === 'pending' && ['pending', 'processing'].includes(status)) {
    return 'pending-acceptance';
  }
  if (status === 'shipped') return 'in-transit';
  if (status === 'delivered') return 'completed';
  if (status === 'processing') return 'processing';
  if (status === 'pending') return 'processing';
  return status || 'pending-acceptance';
};

const toAddressLine = (shippingAddress = {}) => {
  const parts = [
    shippingAddress.address,
    shippingAddress.city,
    shippingAddress.state,
    shippingAddress.zipCode,
  ].filter(Boolean);
  return parts.join(', ');
};

const normalizeOrder = (raw) => {
  const shippingAddress = raw?.shippingAddress || {};
  const guestInfo = raw?.guestInfo || {};
  const backendStatus = raw?.status || 'pending';
  const assignmentStatus = raw?.assignmentStatus || raw?.riderAcceptance?.status || 'accepted';
  const uiStatus = mapBackendStatusToUI(backendStatus, assignmentStatus);
  const itemCount = Array.isArray(raw?.items)
    ? raw.items.length
    : typeof raw?.items === 'number'
      ? raw.items
      : 0;

  return {
    ...raw,
    id: raw?.orderId || raw?._id || raw?.id,
    orderId: raw?.orderId || raw?._id || raw?.id,
    customer: shippingAddress?.name || guestInfo?.name || 'Customer',
    phone: shippingAddress?.phone || guestInfo?.phone || '',
    email: shippingAddress?.email || guestInfo?.email || '',
    address: toAddressLine(shippingAddress),
    amount: Number(raw?.total ?? raw?.subtotal ?? 0),
    total: Number(raw?.total ?? raw?.subtotal ?? 0),
    deliveryFee: Number(raw?.shipping ?? 0),
    status: uiStatus,
    rawStatus: backendStatus,
    assignmentStatus,
    pickupContacts: Array.isArray(raw?.pickupContacts) ? raw.pickupContacts : [],
    requiresSellerPickupOtp: raw?.requiresSellerPickupOtp !== false,
    items: Array.isArray(raw?.items) ? raw.items : [],
    itemCount,
    distance: raw?.distance || '-',
    estimatedTime: raw?.estimatedTime || '-',
  };
};

export const useDeliveryAuthStore = create(
  persist(
    (set, get) => ({
      deliveryBoy: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,
      orders: [],
      ordersPagination: {
        total: 0,
        page: 1,
        limit: 20,
        pages: 1,
      },
      selectedOrder: null,
      isLoadingOrders: false,
      isLoadingOrder: false,
      isUpdatingStatus: false,
      isUpdatingOrderStatus: false,
      locationTrackingInterval: null,
      earnings: {
        totalDeliveries: 0,
        totalEarnings: 0,
        pendingCash: 0,
        settledCash: 0
      },
      pickups: [],
      isLoadingPickups: false,

      // Delivery boy login action
      register: async (registrationData) => {
        set({ isLoading: true });
        try {
          const formData = new FormData();
          formData.append('name', registrationData.name || '');
          formData.append('email', registrationData.email || '');
          formData.append('password', registrationData.password || '');
          formData.append('phone', registrationData.phone || '');
          formData.append('address', registrationData.address || '');
          formData.append('vehicleType', registrationData.vehicleType || '');
          formData.append('vehicleNumber', registrationData.vehicleNumber || '');
          if (registrationData.drivingLicense) {
            formData.append('drivingLicense', registrationData.drivingLicense);
          }
          if (registrationData.aadharCard) {
            formData.append('aadharCard', registrationData.aadharCard);
          }

          const response = await api.post('/delivery/auth/register', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          const payload = response?.data ?? response;
          set({ isLoading: false });
          return { success: true, message: payload?.message || 'Registration submitted.' };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      forgotPassword: async (email) => {
        set({ isLoading: true });
        try {
          const response = await api.post('/delivery/auth/forgot-password', { email });
          const payload = response?.data ?? response;
          set({ isLoading: false });
          return { success: true, message: payload?.message };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      verifyResetOtp: async (email, otp) => {
        set({ isLoading: true });
        try {
          const response = await api.post('/delivery/auth/verify-reset-otp', { email, otp });
          const payload = response?.data ?? response;
          set({ isLoading: false });
          return { success: true, message: payload?.message };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      resetPassword: async (email, password, confirmPassword) => {
        set({ isLoading: true });
        try {
          const response = await api.post('/delivery/auth/reset-password', { email, password, confirmPassword });
          const payload = response?.data ?? response;
          set({ isLoading: false });
          return { success: true, message: payload?.message };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Delivery boy login action
      login: async (email, password, rememberMe = false) => {
        set({ isLoading: true });
        try {
          const response = await api.post('/delivery/auth/login', { email, password });
          const payload = response?.data ?? response;
          const accessToken = payload?.accessToken;
          const refreshToken = payload?.refreshToken;
          const loginDeliveryBoy = normalizeDeliveryBoy(payload?.deliveryBoy);

          if (!accessToken || !refreshToken || !loginDeliveryBoy) {
            throw new Error('Invalid login response from server.');
          }

          localStorage.setItem('delivery-token', accessToken);
          localStorage.setItem('delivery-refresh-token', refreshToken);

          let enriched = loginDeliveryBoy;
          try {
            const profileResponse = await api.get('/delivery/auth/profile');
            const profilePayload = profileResponse?.data ?? profileResponse;
            enriched = normalizeDeliveryBoy({ ...loginDeliveryBoy, ...profilePayload });
          } catch {
            // Keep login payload as fallback.
          }

          set({
            deliveryBoy: enriched,
            token: accessToken,
            refreshToken,
            isAuthenticated: true,
            isLoading: false,
          });
          import('../../../shared/firebase/messaging')
            .then(({ ensureFcmToken }) => ensureFcmToken({ forcePrompt: false }))
            .catch(() => {});
          window.dispatchEvent(new Event('fcm:prompt'));

          return { success: true, deliveryBoy: enriched };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Delivery boy logout action
      logout: () => {
        const accessToken = localStorage.getItem('delivery-token');
        const refreshToken = localStorage.getItem('delivery-refresh-token');
        if (accessToken) {
          import('../../../shared/firebase/messaging')
            .then(({ removeCurrentFcmToken }) =>
              removeCurrentFcmToken({
                role: 'delivery',
                endpoint: '/delivery/notifications/fcm-token',
                accessToken,
              })
            )
            .catch(() => {});
        }
        if (refreshToken) {
          api.post('/delivery/auth/logout', { refreshToken }).catch(() => {});
        }
        get().stopLocationTracking();
        useDeliveryNotificationStore.getState().reset();
        set({
          deliveryBoy: null,
          token: null,
          refreshToken: null,
          isAuthenticated: false,
          orders: [],
          ordersPagination: {
            total: 0,
            page: 1,
            limit: 20,
            pages: 1,
          },
          selectedOrder: null,
          locationTrackingInterval: null,
        });
        localStorage.removeItem('delivery-token');
        localStorage.removeItem('delivery-refresh-token');
      },

      // Update delivery boy status
      updateStatus: async (status) => {
        const current = get().deliveryBoy;
        if (!current) return false;

        const isAvailable = status === 'available' || status === 'busy';
        set({ isUpdatingStatus: true });
        try {
          const response = await api.put('/delivery/auth/profile', { isAvailable, status });
          const payload = response?.data ?? response;
          set({
            deliveryBoy: normalizeDeliveryBoy({
              ...current,
              ...payload,
              status,
            }),
            isUpdatingStatus: false,
          });
          return true;
        } catch (error) {
          set({ isUpdatingStatus: false });
          throw error;
        }
      },

      fetchProfile: async () => {
        set({ isLoading: true });
        try {
          const response = await api.get('/delivery/auth/profile');
          const payload = response?.data ?? response;
          const deliveryBoy = normalizeDeliveryBoy(payload);
          set({ deliveryBoy, isLoading: false });
          return deliveryBoy;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      updateProfile: async (profileData) => {
        set({ isLoading: true });
        try {
          const response = await api.put('/delivery/auth/profile', profileData);
          const payload = response?.data ?? response;
          const current = get().deliveryBoy || {};
          const deliveryBoy = normalizeDeliveryBoy({ ...current, ...payload });
          set({ deliveryBoy, isLoading: false });
          return deliveryBoy;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      fetchOrders: async (options = {}) => {
        set({ isLoadingOrders: true });
        try {
          const { status, page, limit } = options || {};
          const params = {};
          if (status) params.status = status;
          if (page !== undefined) params.page = page;
          if (limit !== undefined) params.limit = limit;

          const response = await api.get('/delivery/orders', { params });
          const payload = response?.data ?? response;

          const hasPaginatedPayload =
            payload &&
            !Array.isArray(payload) &&
            Array.isArray(payload.orders);

          const rawOrders = hasPaginatedPayload ? payload.orders : (Array.isArray(payload) ? payload : []);
          const list = rawOrders.map(normalizeOrder);

          const pagination = hasPaginatedPayload
            ? {
                total: Number(payload?.pagination?.total || 0),
                page: Number(payload?.pagination?.page || 1),
                limit: Number(payload?.pagination?.limit || 20),
                pages: Number(payload?.pagination?.pages || 1),
              }
            : {
                total: list.length,
                page: 1,
                limit: list.length || 20,
                pages: 1,
              };

          set({ orders: list, ordersPagination: pagination, isLoadingOrders: false });
          return list;
        } catch (error) {
          set({ isLoadingOrders: false });
          throw error;
        }
      },

      fetchDashboardSummary: async () => {
        const response = await api.get('/delivery/orders/dashboard-summary');
        const payload = response?.data ?? response ?? {};
        const recentRaw = Array.isArray(payload?.recentOrders) ? payload.recentOrders : [];
        const recentOrders = recentRaw.map(normalizeOrder);
        return {
          totalOrders: Number(payload?.totalOrders || 0),
          completedToday: Number(payload?.completedToday || 0),
          openOrders: Number(payload?.openOrders || 0),
          pendingAcceptanceCount: Number(
            payload?.pendingAcceptanceCount ??
              recentOrders.filter((o) => o.status === 'pending-acceptance').length
          ),
          earnings: Number(payload?.earnings || 0),
          cashInHand: Number(payload?.cashInHand || 0),
          recentOrders,
        };
      },

      fetchProfileSummary: async () => {
        const response = await api.get('/delivery/orders/profile-summary', { silent: true });
        const payload = response?.data ?? response ?? {};
        return {
          totalDeliveries: Number(payload?.totalDeliveries || 0),
          completedToday: Number(payload?.completedToday || 0),
          earnings: Number(payload?.earnings || 0),
        };
      },

      fetchOrderById: async (id) => {
        set({ isLoadingOrder: true });
        try {
          const response = await api.get(`/delivery/orders/${id}`);
          const payload = response?.data ?? response;
          const order = normalizeOrder(payload);
          set({ selectedOrder: order, isLoadingOrder: false });
          return order;
        } catch (error) {
          set({ isLoadingOrder: false });
          throw error;
        }
      },

      updateOrderStatus: async (id, backendStatus, options = {}) => {
        set({ isUpdatingOrderStatus: true });
        try {
          const requestPayload = { status: backendStatus };
          if (options?.otp) {
            requestPayload.otp = String(options.otp).trim();
          }

          const response = await api.patch(`/delivery/orders/${id}/status`, requestPayload);
          const responsePayload = response?.data ?? response;
          const normalized = normalizeOrder(responsePayload);
          set((state) => ({
            orders: state.orders.map((order) => (String(order.id) === String(id) ? normalized : order)),
            selectedOrder:
              state.selectedOrder && String(state.selectedOrder.id) === String(id)
                ? normalized
                : state.selectedOrder,
            isUpdatingOrderStatus: false,
          }));
          return normalized;
        } catch (error) {
          if (error.response?.status === 409) {
            const refreshedOrder = await get().fetchOrderById(id);
            set({ isUpdatingOrderStatus: false });
            return refreshedOrder;
          }
          set({ isUpdatingOrderStatus: false });
          throw error;
        }
      },

      respondToOrder: async (id, action, reason = '') => {
        set({ isUpdatingOrderStatus: true });
        try {
          const response = await api.patch(`/delivery/orders/${id}/respond`, {
            action,
            ...(reason ? { reason } : {}),
          });
          const payload = response?.data ?? response;
          if (action === 'reject') {
            set((state) => ({
              orders: state.orders.filter((order) => String(order.id) !== String(id)),
              selectedOrder:
                state.selectedOrder && String(state.selectedOrder.id) === String(id)
                  ? null
                  : state.selectedOrder,
              isUpdatingOrderStatus: false,
            }));
            return { rejected: true };
          }
          const normalized = normalizeOrder(payload);
          set((state) => ({
            orders: state.orders.map((order) => (String(order.id) === String(id) ? normalized : order)),
            selectedOrder:
              state.selectedOrder && String(state.selectedOrder.id) === String(id)
                ? normalized
                : state.selectedOrder,
            isUpdatingOrderStatus: false,
          }));
          return normalized;
        } catch (error) {
          set({ isUpdatingOrderStatus: false });
          throw error;
        }
      },

      acceptOrder: async (id, otp) => {
        if (otp) {
          return get().updateOrderStatus(id, 'shipped', { otp });
        }
        return get().respondToOrder(id, 'accept');
      },

      verifySellerPickup: async (id, otp) => {
        return get().updateOrderStatus(id, 'shipped', { otp });
      },

      resendSellerPickupOtp: async (id) => {
        await api.post(`/delivery/orders/${id}/resend-seller-pickup-otp`);
        return true;
      },

      completeOrder: async (id, otp) => {
        const state = get();
        const current =
          state.orders.find((order) => String(order.id) === String(id)) ||
          (state.selectedOrder && String(state.selectedOrder.id) === String(id)
            ? state.selectedOrder
            : null);
            
        if (current) {
          if (['delivered', 'cancelled', 'returned'].includes(current.rawStatus)) {
            return current;
          }
        }
        return get().updateOrderStatus(id, 'delivered', { otp });
      },

      resendDeliveryOtp: async (id) => {
        await api.post(`/delivery/orders/${id}/resend-delivery-otp`);
        return true;
      },

      fetchPickups: async (options = {}) => {
        set({ isLoadingPickups: true });
        try {
          const { status, page, limit } = options || {};
          const params = {};
          if (status) params.status = status;
          if (page !== undefined) params.page = page;
          if (limit !== undefined) params.limit = limit;

          const response = await api.get('/delivery/returns', { params });
          const payload = response?.data ?? response;
          const list = (payload?.pickups || []).map(p => ({
            ...p,
            id: p._id,
            orderId: p.orderId?.orderId || 'N/A',
            customer: p.userId?.name || 'Customer',
            address: toAddressLine(p.orderId?.shippingAddress),
            phone: p.userId?.phone || '',
            vendorName: p.vendorId?.storeName || p.vendorId?.name || '',
            vendorAddress: toAddressLine(p.vendorId?.address),
            vendorPhone: p.vendorId?.phone || '',
            status: p.status === 'pickup_assigned' ? 'assigned' : p.status
          }));
          set({ pickups: list, isLoadingPickups: false });
          return list;
        } catch (error) {
          set({ isLoadingPickups: false });
          throw error;
        }
      },

      sendPickupOtp: async (id) => {
        const response = await api.post(`/delivery/returns/${id}/send-otp`);
        const payload = response?.data ?? response;
        return payload?.debugOtp || true;
      },

      completePickup: async (id, otp) => {
        set({ isLoadingOrder: true });
        try {
          const response = await api.patch(`/delivery/returns/${id}/pickup`, { otp });
          const updated = response?.data ?? response;
          set((state) => ({
            pickups: state.pickups.map(p => String(p._id) === String(id) ? { ...p, status: 'picked_up' } : p),
            isLoadingOrder: false
          }));
          return updated;
        } catch (error) {
          set({ isLoadingOrder: false });
          throw error;
        }
      },

      // Initialize delivery auth state from localStorage
      initialize: () => {
        const token = localStorage.getItem('delivery-token');
        if (token) {
          const storedState = JSON.parse(localStorage.getItem('delivery-auth-storage') || '{}');
          const refreshToken = localStorage.getItem('delivery-refresh-token');
          if (storedState.state?.deliveryBoy) {
            set({
              deliveryBoy: normalizeDeliveryBoy(storedState.state.deliveryBoy),
              token,
              refreshToken: refreshToken || null,
              isAuthenticated: true,
            });
          }
        }
      },

      fetchEarnings: async (period = 'all') => {
        try {
          const response = await api.get('/delivery/orders/earnings', { params: { period } });
          const payload = response.data || response;
          set({ earnings: payload });
          return payload;
        } catch (error) {
          console.error('Failed to fetch earnings:', error);
          return null;
        }
      },

      updateAvatar: async (file) => {
        set({ isLoading: true });
        try {
          const formData = new FormData();
          formData.append('avatar', file);
          const response = await api.post('/delivery/auth/avatar', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          const payload = response?.data ?? response ?? {};
          const nextAvatar = payload?.avatar;
          const current = get().deliveryBoy;
          if (current && nextAvatar) {
            set({ deliveryBoy: { ...current, avatar: nextAvatar } });
          }
          set({ isLoading: false });
          return nextAvatar;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      startLocationTracking: () => {},

      stopLocationTracking: () => {},
    }),
    {
      name: 'delivery-auth-storage',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
