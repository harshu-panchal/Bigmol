import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import api from '../utils/api';
import toast from 'react-hot-toast';

const loadAdminService = () => import('../../modules/Admin/services/adminService');

const parentOf = (cat) => {
  const p = typeof cat?.parentId === 'object' ? (cat.parentId?._id ?? cat.parentId?.id ?? null) : cat?.parentId;
  return p ? String(p) : null;
};

// Only what the shop may show is kept in the browser: hidden categories, and
// anything under a hidden parent, never leave the admin page.
const shopVisible = (categories = []) => {
  const byId = new Map(categories.map((c) => [String(c.id ?? c._id), c]));
  const visible = (cat, seen = new Set()) => {
    if (!cat || cat.isActive === false) return false;
    const pid = parentOf(cat);
    if (!pid) return true;
    if (seen.has(pid)) return false;
    seen.add(pid);
    const parent = byId.get(pid);
    return parent ? visible(parent, seen) : true;
  };
  return categories.filter((c) => visible(c)).map(({ productCount, ...rest }) => rest);
};

let categoryInitInFlight = null;
let lastSyncedAt = 0;
const SYNC_TTL_MS = 60_000;

export const useCategoryStore = create(
  persist(
    (set, get) => ({
      categories: [],
      isLoading: false,

      // Initialize / stale-while-revalidate refresh categories from server
      initialize: async (force = false) => {
        if (!force && categoryInitInFlight) return categoryInitInFlight;
        if (!force && lastSyncedAt > 0 && Date.now() - lastSyncedAt < SYNC_TTL_MS && get().categories.length > 0) {
          return;
        }
        if (get().categories.length === 0) {
          set({ isLoading: true });
        }
        categoryInitInFlight = (async () => {
          try {
            const isAdminArea =
              typeof window !== 'undefined' &&
              window.location.pathname.startsWith('/admin');
            const response = isAdminArea
              ? await (await loadAdminService()).getAllCategories()
              : await api.get('/categories/all');
            const normalizedCategories = response.data.map(cat => ({
              ...cat,
              id: cat._id // Ensure UI compatibility by aliasing _id to id
            }));
            lastSyncedAt = Date.now();
            set({ categories: normalizedCategories, isLoading: false });
          } catch (error) {
            set({ isLoading: false });
            // Error toast is handled in api.js interceptor
          } finally {
            categoryInitInFlight = null;
          }
        })();
        return categoryInitInFlight;
      },

      // Get all categories
      getCategories: () => {
        const state = get();
        if (state.categories.length === 0 && !state.isLoading) {
          state.initialize();
        }
        return get().categories;
      },

      // Get category by ID
      getCategoryById: (id) => {
        return get().categories.find((cat) => String(cat.id) === String(id));
      },

      // Create category
      createCategory: async (categoryData) => {
        set({ isLoading: true });
        try {
          const { createCategory } = await loadAdminService();
          const response = await createCategory(categoryData);
          const newCategory = {
            ...response.data,
            id: response.data._id
          };

          set((state) => ({
            categories: [...state.categories, newCategory],
            isLoading: false
          }));
          toast.success('Category created successfully');
          return newCategory;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Update category
      updateCategory: async (id, categoryData) => {
        set({ isLoading: true });
        try {
          const { updateCategory } = await loadAdminService();
          const response = await updateCategory(id, categoryData);
          const updatedCategory = {
            ...response.data,
            id: response.data._id
          };

          set((state) => ({
            categories: state.categories.map((cat) =>
              String(cat.id) === String(id) ? updatedCategory : cat
            ),
            isLoading: false
          }));
          toast.success('Category updated successfully');
          return updatedCategory;
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      // Delete category. Resolves true only when the server really deleted it;
      // a refusal (products or sub-categories inside) shows the server's reason.
      deleteCategory: async (id) => {
        set({ isLoading: true });
        try {
          const { deleteCategory } = await loadAdminService();
          await deleteCategory(id);
          set((state) => ({
            categories: state.categories.filter((cat) => String(cat.id) !== String(id)),
            isLoading: false
          }));
          toast.success('Category deleted successfully');
          return true;
        } catch (error) {
          set({ isLoading: false });
          return false;
        }
      },

      // Bulk delete categories
      bulkDeleteCategories: async (ids) => {
        set({ isLoading: true });
        try {
          // Sequentially delete for now, or updating backend to support bulk delete would be better
          // But to stick to constraints and existing service, we'll map
          const { deleteCategory } = await loadAdminService();
          await Promise.all(ids.map(id => deleteCategory(id)));

          set((state) => ({
            categories: state.categories.filter(
              (cat) => !ids.map(String).includes(String(cat.id))
            ),
            isLoading: false
          }));
          toast.success(`${ids.length} categories deleted successfully`);
          return true;
        } catch (error) {
          set({ isLoading: false });
          return false;
        }
      },

      // Toggle category status
      toggleCategoryStatus: (id) => {
        const category = get().getCategoryById(id);
        if (category) {
          get().updateCategory(id, { isActive: !category.isActive });
        }
      },

      // Get categories by parent
      getCategoriesByParent: (parentId) => {
        return get().categories.filter((cat) => {
          const normalizedParent = typeof cat.parentId === 'object'
            ? (cat.parentId?._id ?? cat.parentId?.id ?? null)
            : cat.parentId;
          const catParentId = normalizedParent ? String(normalizedParent) : null;
          const targetParentId = parentId ? String(parentId) : null;
          return catParentId === targetParentId;
        });
      },

      // Get root categories
      getRootCategories: () => {
        return get().categories.filter((cat) => !cat.parentId);
      },

      // Reorder categories
      reorderCategories: async (categoryIds) => {
        set({ isLoading: true });
        try {
          const { reorderCategories: reorderCategoriesApi } = await loadAdminService();
          const response = await reorderCategoriesApi(categoryIds);
          const normalizedCategories = (response.data || []).map((cat) => ({
            ...cat,
            id: cat._id,
          }));
          set({ categories: normalizedCategories, isLoading: false });
          toast.success('Category order updated successfully');
          return true;
        } catch (error) {
          set({ isLoading: false });
          return false;
        }
      },
    }),
    {
      name: 'category-storage',
      version: 2,
      migrate: () => ({ categories: [] }),
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ categories: shopVisible(state.categories) }),
    }
  )
);
