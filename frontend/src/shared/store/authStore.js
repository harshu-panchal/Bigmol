import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api from '../utils/api';

// Saves a login response from the server as the signed-in session.
const startSession = (set, payload) => {
  const { accessToken, refreshToken, user } = payload || {};
  if (!accessToken || !refreshToken || !user) {
    throw new Error('Invalid login response from server.');
  }

  set({ user, token: accessToken, refreshToken, isAuthenticated: true, isLoading: false });
  localStorage.setItem('token', accessToken);
  localStorage.setItem('refresh-token', refreshToken);
  import('../firebase/messaging')
    .then(({ ensureFcmToken }) => ensureFcmToken({ forcePrompt: false }))
    .catch(() => {});
  window.dispatchEvent(new Event('fcm:prompt'));
  return user;
};

export const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,

      // Login action
      login: async (email, password, rememberMe = false) => {
        set({ isLoading: true });
        try {
          const normalizedEmail = String(email || '').trim().toLowerCase();
          const response = await api.post('/user/auth/login', { email: normalizedEmail, password });
          const payload = response?.data ?? response;
          const user = startSession(set, payload);

          return { success: true, user };
        } finally {
          set({ isLoading: false });
        }
      },

      // Mobile number login and sign-up. details: { mode: 'login' | 'register', phone, name?, email? }
      sendPhoneCode: async (details) => {
        set({ isLoading: true });
        try {
          await api.post('/user/auth/phone/send-otp', details);
        } finally {
          set({ isLoading: false });
        }
      },

      verifyPhoneCode: async (details, otp) => {
        set({ isLoading: true });
        try {
          const response = await api.post('/user/auth/phone/verify-otp', { ...details, otp });
          startSession(set, response?.data ?? response);
        } finally {
          set({ isLoading: false });
        }
      },

      forgotPassword: async (email) => {
        set({ isLoading: true });
        try {
          const normalizedEmail = String(email || '').trim().toLowerCase();
          await api.post('/user/auth/forgot-password', { email: normalizedEmail });
          set({ isLoading: false });
          return { success: true };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      resetPassword: async (email, otp, password, confirmPassword) => {
        set({ isLoading: true });
        try {
          const normalizedEmail = String(email || '').trim().toLowerCase();
          await api.post('/user/auth/reset-password', { email: normalizedEmail, otp, password, confirmPassword });
          set({ isLoading: false });
          return { success: true };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Logout action
      logout: () => {
        const accessToken = localStorage.getItem('token');
        if (accessToken) {
          import('../firebase/messaging')
            .then(({ removeCurrentFcmToken }) =>
              removeCurrentFcmToken({
                role: 'user',
                endpoint: '/user/notifications/fcm-token',
                accessToken,
              })
            )
            .catch(() => {});
        }
        const refreshToken = localStorage.getItem('refresh-token');
        if (refreshToken) {
          api.post('/user/auth/logout', { refreshToken }).catch(() => {});
        }

        set({
          user: null,
          token: null,
          refreshToken: null,
          isAuthenticated: false,
        });
        localStorage.removeItem('token');
        localStorage.removeItem('refresh-token');
        localStorage.removeItem('cart-storage');
        localStorage.removeItem('wishlist-storage');
        localStorage.removeItem('address-storage');
        localStorage.removeItem('order-storage');
        import('./orderStore').then(({ useOrderStore }) => useOrderStore.getState().resetOrders()).catch(() => {});
        import('./addressStore').then(({ useAddressStore }) => useAddressStore.getState().resetAddresses()).catch(() => {});
        import('./wishlistStore').then(({ useWishlistStore }) => useWishlistStore.getState().resetWishlist()).catch(() => {});
        import('./useStore').then(({ useCartStore }) => useCartStore.getState().reconcileWithAuth()).catch(() => {});
        import('../../modules/UserApp/store/userNotificationStore')
          .then(({ useUserNotificationStore }) => useUserNotificationStore.getState().reset())
          .catch(() => {});
      },

      // Update user profile
      updateProfile: async (profileData) => {
        set({ isLoading: true });
        try {
          const response = await api.put('/user/auth/profile', {
            name: profileData?.name,
            phone: profileData?.phone,
          });
          const payload = response?.data ?? response;
          const currentUser = get().user || {};
          const updatedUser = {
            ...currentUser,
            ...payload,
            email: currentUser.email || payload.email,
          };

          set({
            user: updatedUser,
            isLoading: false,
          });
          
          return { success: true, user: updatedUser };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Change password
      changePassword: async (currentPassword, newPassword) => {
        set({ isLoading: true });
        try {
          await api.post('/user/auth/change-password', {
            currentPassword,
            newPassword,
          });
          set({ isLoading: false });
          return { success: true };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Upload profile avatar
      uploadProfileAvatar: async (file) => {
        if (!file) {
          throw new Error('Avatar file is required.');
        }

        set({ isLoading: true });
        try {
          const formData = new FormData();
          formData.append('avatar', file);

          const response = await api.post('/user/auth/profile/avatar', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          const payload = response?.data ?? response;
          const currentUser = get().user || {};
          const nextUser = {
            ...currentUser,
            ...(payload?.user || {}),
            avatar: payload?.avatar || payload?.user?.avatar || currentUser.avatar,
            email: currentUser.email || payload?.user?.email,
          };

          set({
            user: nextUser,
            isLoading: false,
          });

          return { success: true, user: nextUser };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Initialize auth state from localStorage
      initialize: () => {
        const token = localStorage.getItem('token');
        if (token) {
          const storedState = JSON.parse(localStorage.getItem('auth-storage') || '{}');
          const refreshToken = localStorage.getItem('refresh-token');
          if (storedState.state?.user) {
            set({
              user: storedState.state.user,
              token,
              refreshToken: refreshToken || null,
              isAuthenticated: true,
            });
          }
        }
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        refreshToken: state.refreshToken,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
