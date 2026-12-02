import { create } from 'zustand';
import * as adminService from '../../modules/Admin/services/adminService';
import toast from 'react-hot-toast';

// Not saved in the browser: customer names, phones and addresses must not
// stay on the admin's computer after they log out.
// Earlier versions saved the customer list here; remove that copy.
try { if (typeof localStorage !== 'undefined') localStorage.removeItem('admin-customer-storage'); } catch { /* storage unavailable */ }

export const useCustomerStore = create(
    (set, get) => ({
      customers: [],
      selectedCustomer: null,
      pagination: {
        total: 0,
        page: 1,
        limit: 10,
        pages: 0
      },
      isLoading: false,

      // Initialize/Fetch customers
      initialize: async (params = {}) => {
        set({ isLoading: true });
        try {
          const response = await adminService.getAllCustomers(params);
          const { customers, pagination } = response.data;

          // Map backend data to frontend expectations
          const normalizedCustomers = customers.map(c => ({
            ...c,
            id: c._id,
            status: c.isActive ? 'active' : 'blocked'
          }));

          set({
            customers: normalizedCustomers,
            pagination,
            isLoading: false
          });
        } catch (error) {
          set({ isLoading: false });
          // Error handled by api interceptor
        }
      },

      // Get customer by ID from API
      fetchCustomerById: async (id) => {
        set({ isLoading: true });
        try {
          const response = await adminService.getCustomerById(id);
          const customer = response.data;

          const normalizedCustomer = {
            ...customer,
            id: customer._id,
            status: customer.isActive ? 'active' : 'blocked'
          };

          set({ selectedCustomer: normalizedCustomer, isLoading: false });
          return normalizedCustomer;
        } catch (error) {
          set({ isLoading: false });
          return null;
        }
      },

      // Update customer details via API
      updateCustomer: async (id, customerData) => {
        set({ isLoading: true });
        try {
          const response = await adminService.updateCustomer(id, customerData);
          const updatedCustomer = response.data;

          set((state) => ({
            customers: state.customers.map(c =>
              String(c.id) === String(id)
                ? { ...c, ...updatedCustomer, id: updatedCustomer._id, status: updatedCustomer.isActive ? 'active' : 'blocked' }
                : c
            ),
            isLoading: false
          }));

          toast.success('Customer updated successfully');
          return {
            ...updatedCustomer,
            id: updatedCustomer._id,
            status: updatedCustomer.isActive ? 'active' : 'blocked'
          };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Update customer status via API
      // Sets the status explicitly (never "flip"), so a second click can't undo the first.
      setCustomerStatus: async (id, isActive, reason = '') => {
        const newIsActive = Boolean(isActive);

        set({ isLoading: true });
        try {
          const response = await adminService.updateCustomerStatus(id, newIsActive, reason);
          const updatedCustomer = response.data;

          // Update local state
          set((state) => ({
            customers: state.customers.map(c =>
              String(c.id) === String(id)
                ? { ...c, isActive: updatedCustomer.isActive, status: updatedCustomer.isActive ? 'active' : 'blocked' }
                : c
            ),
            isLoading: false
          }));

          toast.success(response?.message || (updatedCustomer.isActive ? 'Customer unblocked' : 'Customer blocked'));
          return {
            ...updatedCustomer,
            id: updatedCustomer._id,
            status: updatedCustomer.isActive ? 'active' : 'blocked'
          };
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Select a customer (local)
      setSelectedCustomer: (customer) => {
        set({ selectedCustomer: customer });
      },
    })
);

