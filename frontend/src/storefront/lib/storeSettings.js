import { create } from 'zustand';
import api from '../../shared/utils/api';

/** Mirrors the backend defaults so the store works before (or without) the fetch. */
const DEFAULTS = {
  general: { storeName: 'BigMol', storeDescription: '', contactEmail: '', contactPhone: '', address: '', businessHours: '', socialMedia: {} },
  payment: { onlineEnabled: true, codEnabled: true, emiEnabled: true },
  shipping: { defaultShippingRate: 50, freeShippingThreshold: 499 },
  orders: { minimumOrderValue: 0, cancellationTimeLimit: 0 },
  products: { itemsPerPage: 24, defaultSort: 'newest' },
  tax: { defaultTaxRate: 18, taxCalculationMethod: 'exclusive' },
  features: {
    wishlistEnabled: true,
    reviewsEnabled: true,
    flashSaleEnabled: true,
    dailyDealsEnabled: true,
    liveChatEnabled: true,
    couponCodesEnabled: true,
  },
  homepage: { heroBannerEnabled: true, heroImage: '', sections: {} },
  reviews: { purchaseRequired: true },
  seo: { metaTitle: '', metaDescription: '', metaKeywords: '', ogImage: '' },
};

const merge = (base, patch) => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = base?.[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) ? merge(base[k], v) : v;
  }
  return out;
};

let settingsInFlight = null;

/** Admin → Settings, as the storefront sees them (GET /api/store-settings). */
export const useStoreSettings = create((set, get) => ({
  settings: DEFAULTS,
  loadedAt: 0,
  hasLoaded: false,
  load: async (force = false) => {
    if (!force && get().hasLoaded && Date.now() - get().loadedAt < 30_000) return;
    if (settingsInFlight && !force) return settingsInFlight;
    const request = (async () => {
      try {
        const res = await api.get('/store-settings', { silent: true });
        set({
          settings: merge(DEFAULTS, res?.data || {}),
          loadedAt: Date.now(),
          hasLoaded: true,
        });
      } catch {
        set({ hasLoaded: true });
      } finally {
        if (settingsInFlight === request) {
          settingsInFlight = null;
        }
      }
    })();
    settingsInFlight = request;
    return request;
  },
}));

/** Feature switch helper: useFeature('wishlistEnabled') */
export const useFeature = (key) => useStoreSettings((s) => s.settings.features?.[key] !== false);

/** GST the way the server computes it. Returns { tax, added } — `added` is what goes on top of the price. */
export const computeTax = (amount, tax) => {
  const rate = Math.max(0, Number(tax?.defaultTaxRate) || 0) / 100;
  const base = Math.max(0, Number(amount) || 0);
  const inclusive = tax?.taxCalculationMethod === 'inclusive';
  const value = Math.round((inclusive ? base - base / (1 + rate) : base * rate) * 100) / 100;
  return { tax: value, added: inclusive ? 0 : value, inclusive, rate: rate * 100 };
};
