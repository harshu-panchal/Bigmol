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
