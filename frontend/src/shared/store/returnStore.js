import { create } from 'zustand';
import * as adminService from '../../modules/Admin/services/adminService';
import toast from 'react-hot-toast';

let latestReturnFetchId = 0;

const isCanceled = (error) =>
    error?.code === 'ERR_CANCELED' ||
    error?.name === 'CanceledError' ||
    error?.name === 'AbortError';

export const useReturnStore = create((set, get) => ({
    returnRequests: [],
    isLoading: false,
    error: null,
    pagination: {
        total: 0,
        page: 1,
        limit: 10,
        pages: 1
    },

    fetchReturnRequests: async (params = {}, config = {}) => {
        const reqId = ++latestReturnFetchId;
        set({ isLoading: true });
        try {
            const { fetchAll = true, ...queryParams } = params || {};
            const pageSize = Math.max(Number.parseInt(queryParams.limit, 10) || 100, 1);
            let currentPage = Math.max(Number.parseInt(queryParams.page, 10) || 1, 1);
            let totalPages = 1;
            let latestPagination = {
                total: 0,
                page: currentPage,
                limit: pageSize,
                pages: 1,
            };
            const allRequests = [];

            do {
                if (config?.signal?.aborted || reqId !== latestReturnFetchId) return;
                const response = await adminService.getAllReturnRequests({
                    ...queryParams,
                    page: currentPage,
                    limit: pageSize,
                }, config);
                if (config?.signal?.aborted || reqId !== latestReturnFetchId) return;

                const pageRequests = Array.isArray(response?.data?.returnRequests)
                    ? response.data.returnRequests
                    : [];
                allRequests.push(...pageRequests);

                const pagination = response?.data?.pagination || {};
                latestPagination = {
                    total: Number.isFinite(Number(pagination.total))
                        ? Number(pagination.total)
                        : allRequests.length,
                    page: Number.isFinite(Number(pagination.page))
                        ? Number(pagination.page)
                        : currentPage,
                    limit: Number.isFinite(Number(pagination.limit))
                        ? Number(pagination.limit)
                        : pageSize,
                    pages: Math.max(Number.parseInt(pagination.pages, 10) || 1, 1),
                };

                totalPages = fetchAll ? latestPagination.pages : currentPage;
                currentPage += 1;
            } while (fetchAll && currentPage <= totalPages);

            if (reqId !== latestReturnFetchId) return;
            set({
                returnRequests: allRequests,
                pagination: fetchAll
                    ? {
                        total: latestPagination.total,
                        page: 1,
                        limit: latestPagination.limit,
                        pages: latestPagination.pages,
                    }
                    : latestPagination,
                isLoading: false
            });
        } catch (error) {
            if (isCanceled(error) || reqId !== latestReturnFetchId) return;
            set({ error: error.message, isLoading: false });
            toast.error(error.message || 'Failed to fetch return requests');
        }
    },

    fetchReturnRequestById: async (id) => {
        set({ isLoading: true });
        try {
            const response = await adminService.getReturnRequestById(id);
            set({ isLoading: false });
            return response.data;
        } catch (error) {
            set({ isLoading: false });
            toast.error(error.message || 'Failed to fetch return request details');
            return null;
        }
    },

    updateReturnStatus: async (id, statusData) => {
        set({ isLoading: true });
        try {
            const response = await adminService.updateReturnRequestStatus(id, statusData);
            const updatedReq = response.data;
            set((state) => ({
                returnRequests: state.returnRequests.map((req) =>
                    req.id === id ? { ...req, ...updatedReq } : req
                ),
                isLoading: false
            }));
            toast.success('Return status updated successfully');
            return true;
        } catch (error) {
            set({ isLoading: false });
            toast.error(error.message || 'Failed to update return status');
            return false;
        }
    },

    assignDeliveryForReturn: async (id, deliveryBoyId) => {
        set({ isLoading: true });
        try {
            const response = await adminService.assignDeliveryBoyForReturn(id, deliveryBoyId);
            const updatedReq = response.data;
            set((state) => ({
                returnRequests: state.returnRequests.map((req) =>
                    req.id === id ? { ...req, ...updatedReq } : req
                ),
                isLoading: false
            }));
            toast.success('Delivery boy assigned for pickup');
            return true;
        } catch (error) {
            set({ isLoading: false });
            toast.error(error.message || 'Failed to assign delivery boy');
            return false;
        }
    },

    refreshReturnTracking: async (id) => {
        try {
            const response = await adminService.refreshAdminReturnTracking(id);
            const updatedReq = response.data;
            set((state) => ({
                returnRequests: state.returnRequests.map((req) =>
                    req.id === id ? { ...req, ...updatedReq } : req
                ),
            }));
            return updatedReq;
        } catch (error) {
            toast.error(error.message || 'Failed to refresh return tracking');
            return null;
        }
    }
}));
