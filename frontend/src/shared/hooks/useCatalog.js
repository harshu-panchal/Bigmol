import { useQuery } from '@tanstack/react-query';
import api from '../utils/api';

export const useProducts = (params = {}) => {
  return useQuery({
    queryKey: ['products', params],
    queryFn: async ({ signal }) => {
      const response = await api.get('/products', { 
        params,
        signal // React Query provides AbortController signal
      });
      return response?.data || response;
    },
    staleTime: 2 * 60 * 1000, // 2 minutes
    gcTime: 10 * 60 * 1000,
  });
};

/**
 * Fetches storefront catalog pages up to `maxPages` so homepage department counts
 * and shelves reflect all active categories rather than only the first newest slice.
 */
export const useHomeCatalog = ({ pageLimit = 100, maxPages = 5 } = {}) => {
  return useQuery({
    queryKey: ['products', 'home-catalog', { pageLimit, maxPages }],
    queryFn: async ({ signal }) => {
      const firstRes = await api.get('/products', {
        params: { page: 1, limit: pageLimit, lite: 1 },
        signal,
      });
      const firstPayload = firstRes?.data || firstRes || {};
      const firstList = Array.isArray(firstPayload.products) ? firstPayload.products : [];
      const total = Number(firstPayload.total) || firstList.length;
      const totalPages = Math.min(Math.max(Number(firstPayload.pages) || 1, 1), maxPages);

      if (totalPages <= 1) {
        return { products: firstList, total, page: 1, pages: totalPages };
      }

      const extraPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, i) =>
          api
            .get('/products', { params: { page: i + 2, limit: pageLimit, lite: 1 }, signal })
            .then((res) => {
              const payload = res?.data || res || {};
              return Array.isArray(payload.products) ? payload.products : [];
            })
        )
      );

      return {
        products: [firstList, ...extraPages].flat(),
        total,
        page: 1,
        pages: totalPages,
      };
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
};

export const useBanners = () => {
  return useQuery({
    queryKey: ['banners'],
    queryFn: async ({ signal }) => {
      const response = await api.get('/banners', { signal });
      return response?.data || response;
    },
    staleTime: 10 * 60 * 1000, // 10 minutes
  });
};

export const useVendors = (params = { status: 'approved', page: 1, limit: 50 }, options = {}) => {
  return useQuery({
    queryKey: ['vendors', params],
    enabled: options.enabled ?? true,
    queryFn: async ({ signal }) => {
      const response = await api.get('/vendors/all', { params, signal });
      return response?.data || response;
    },
    staleTime: 10 * 60 * 1000,
  });
};

export const useBrands = (options = {}) => {
  return useQuery({
    queryKey: ['brands'],
    enabled: options.enabled ?? true,
    queryFn: async ({ signal }) => {
      const response = await api.get('/brands/all', { signal });
      return response?.data || response;
    },
    staleTime: 30 * 60 * 1000, // Brands don't change often
  });
};
