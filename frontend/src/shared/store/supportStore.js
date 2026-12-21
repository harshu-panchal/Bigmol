import { create } from 'zustand';
import * as adminService from '../../modules/Admin/services/adminService';
import toast from 'react-hot-toast';

let latestTicketFetchId = 0;

const isCanceled = (error) =>
    error?.code === 'ERR_CANCELED' ||
    error?.name === 'CanceledError' ||
    error?.name === 'AbortError';

export const useSupportStore = create((set, get) => ({
    tickets: [],
    isLoading: false,
    error: null,
    pagination: {
        total: 0,
        page: 1,
        limit: 10,
        pages: 1
    },

    fetchTickets: async (params = {}, silent = false, config = {}) => {
        const reqId = ++latestTicketFetchId;
        if (!silent) set({ isLoading: true });
        try {
            const response = await adminService.getAllTickets(params, config);
            if (reqId !== latestTicketFetchId || config?.signal?.aborted) return;
            set({
                tickets: response.data.tickets,
                pagination: response.data.pagination,
                isLoading: false
            });
        } catch (error) {
            if (isCanceled(error) || reqId !== latestTicketFetchId) return;
            set({ error: error.message, isLoading: false });
            if (!silent) toast.error(error.message || 'Failed to fetch tickets');
        }
    },

    fetchTicketById: async (id, silent = false) => {
        if (!silent) set({ isLoading: true });
        try {
            const response = await adminService.getTicketById(id);
            if (!silent) set({ isLoading: false });
            return response.data;
        } catch (error) {
            if (!silent) {
                set({ isLoading: false });
                toast.error(error.message || 'Failed to fetch ticket details');
            }
            return null;
        }
    },

    updateTicketStatus: async (id, status) => {
        try {
            await adminService.updateTicketStatus(id, status);
            set((state) => ({
                tickets: state.tickets.map((t) =>
                    (t.id === id || t._id === id) ? { ...t, status } : t
                )
            }));
            toast.success('Status updated successfully');
            return true;
        } catch (error) {
            toast.error(error.message || 'Failed to update status');
            return false;
        }
    },

    addReply: async (id, message) => {
        set({ isLoading: true });
        try {
            const response = await adminService.addTicketMessage(id, message);
            set({ isLoading: false });
            toast.success('Reply added successfully');
            return response.data;
        } catch (error) {
            set({ isLoading: false });
            toast.error(error.message || 'Failed to add reply');
            return null;
        }
    }
}));
