import { create } from 'zustand';
import * as adminService from '../../modules/Admin/services/adminService';
import toast from 'react-hot-toast';
import { getPlaceholderImage } from '../utils/helpers';

const PRODUCT_IMAGE_PLACEHOLDER = getPlaceholderImage(50, 50, 'Product');

export const useProductStore = create((set, get) => ({
    products: [],
    isLoading: false,
    pagination: {
        total: 0,
        page: 1,
        limit: 10,
        pages: 1
    },

    fetchProducts: async (params = {}) => {
        set({ isLoading: true });
        try {
            const response = await adminService.getAllProducts(params);
            // Check if response.data is an array or object with products
            const productsData = Array.isArray(response.data) ? response.data : (response.data.products || []);
            const normalizedProducts = productsData.map(p => ({
                ...p,
                id: p._id,
                stockQuantity: p.stockQuantity || 0,
                price: p.price || 0,
                image: p.image || p.images?.[0] || PRODUCT_IMAGE_PLACEHOLDER
            }));

            const data = response.data || {};
            const pagination = data.pagination || {
                total: Number(data.total ?? normalizedProducts.length),
                page: Number(data.page ?? params.page ?? 1),
                limit: Number(data.limit ?? params.limit ?? 10),
                pages: Number(data.pages ?? 1),
            };
            set({
                products: normalizedProducts,
                pagination,
                isLoading: false
            });
        } catch (error) {
            set({ isLoading: false });
            toast.error(error.message || 'Failed to fetch products');
        }
    }
}));
