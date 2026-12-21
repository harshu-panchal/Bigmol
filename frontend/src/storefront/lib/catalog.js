// Data helpers for the storefront. Pure functions only — no UI.
// Normalisers mirror the API contract the backend already serves.
import { matchPath } from 'react-router-dom';
import { getVariantSignature } from '../../shared/utils/variant';

export const toId = (value) => String(value ?? '').trim();
export const toNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
export const asList = (value) => (Array.isArray(value) ? value : []);

/** Unwrap `{ data }` envelopes the API sometimes returns. */
export const unwrap = (response) => {
  if (response && typeof response === 'object' && Object.prototype.hasOwnProperty.call(response, 'data')) {
    return response.data;
  }
  return response ?? null;
};

const pickObject = (...candidates) => candidates.find((c) => c && typeof c === 'object') || null;

export const normalizeProduct = (raw) => {
  if (!raw) return null;
  const vendorObj = pickObject(raw.vendor, raw.vendorId);
  const brandObj = pickObject(raw.brand, raw.brandId);
  const categoryObj = pickObject(raw.category, raw.categoryId);

  const id = toId(raw.id || raw._id);
  if (!id) return null;

  const image = raw.image || raw.images?.[0] || '';
  const images = Array.isArray(raw.images) ? raw.images.filter(Boolean) : image ? [image] : [];
  const vendorId = toId(vendorObj?._id || vendorObj?.id || (typeof raw.vendorId === 'object' ? '' : raw.vendorId));
  const brandId = toId(brandObj?._id || brandObj?.id || (typeof raw.brandId === 'object' ? '' : raw.brandId));
  const categoryId = toId(categoryObj?._id || categoryObj?.id || (typeof raw.categoryId === 'object' ? '' : raw.categoryId));

  return {
    ...raw,
    id,
    _id: id,
    vendorId,
    brandId,
    categoryId,
    image,
    images: images.length ? images : image ? [image] : [],
    price: toNumber(raw.price, 0),
    originalPrice:
      raw.originalPrice !== undefined && raw.originalPrice !== null ? toNumber(raw.originalPrice, undefined) : undefined,
    rating: toNumber(raw.rating, 0),
    reviewCount: toNumber(raw.reviewCount, 0),
    stockQuantity: toNumber(raw.stockQuantity, 0),
    stock: raw.stock || (toNumber(raw.stockQuantity, 0) > 0 ? 'in_stock' : 'out_of_stock'),
    vendorName: raw.vendorName || vendorObj?.storeName || vendorObj?.name || '',
    brandName: raw.brandName || brandObj?.name || '',
    categoryName: raw.categoryName || categoryObj?.name || '',
    vendor: vendorObj ? { ...vendorObj, id: toId(vendorObj.id || vendorObj._id || vendorId) } : null,
    brand: brandObj ? { ...brandObj, id: toId(brandObj.id || brandObj._id || brandId) } : null,
    description: String(raw.description || '').trim(),
    isActive: raw.isActive !== false,
    flashSale: !!raw.flashSale,
    isNew: !!raw.isNewArrival,
  };
};

export const normalizeProducts = (list) =>
  asList(list)
    .map(normalizeProduct)
    .filter((p) => p && p.id && p.isActive !== false);

export const normalizeVendor = (raw) => ({
  ...raw,
  id: toId(raw?.id || raw?._id),
  _id: toId(raw?.id || raw?._id),
  name: raw?.storeName || raw?.name || '',
  isVerified: !!raw?.isVerified,
  rating: toNumber(raw?.rating, 0),
  reviewCount: toNumber(raw?.reviewCount, 0),
  status: raw?.status || 'approved',
});

export const normalizeBrand = (raw) => ({
  ...raw,
  id: toId(raw?.id || raw?._id),
  _id: toId(raw?.id || raw?._id),
  name: raw?.name || '',
  logo: raw?.logo || '',
});

export const discountPercent = (price, originalPrice) =>
  originalPrice && originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;

export const hasVariants = (product) => {
  const axes = asList(product?.variants?.attributes).some((a) => asList(a?.values).length > 0);
  return axes || asList(product?.variants?.sizes).length > 0 || asList(product?.variants?.colors).length > 0;
};

/* ---------------- Variants ---------------- */

const entriesOf = (value) => {
  if (!value) return [];
  if (value instanceof Map) return Array.from(value.entries());
  if (typeof value === 'object') return Object.entries(value);
  return [];
};

const findEntry = (entries, key) =>
  entries.find(([k]) => String(k).trim() === key) ||
  entries.find(([k]) => String(k).trim().toLowerCase() === String(key).toLowerCase());

export const normalizeAxisName = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, '_');

/** Axes the shopper chooses from: dynamic attributes, else legacy size/colour. */
export const getVariantAxes = (variants) => {
  const dynamic = asList(variants?.attributes)
    .map((attr) => ({
      label: String(attr?.name || '').trim(),
      key: normalizeAxisName(attr?.name),
      values: asList(attr?.values),
    }))
    .filter((a) => a.label && a.key && a.values.length);
  const axes = [];
  if (asList(variants?.sizes).length && !dynamic.some((a) => a.key === 'size')) axes.push({ label: 'Size', key: 'size', values: variants.sizes });
  if (asList(variants?.colors).length && !dynamic.some((a) => a.key === 'color')) axes.push({ label: 'Colour', key: 'color', values: variants.colors });
  return [...axes, ...dynamic];
};

export const getDefaultSelection = (variants, axes) => {
  const defaults = variants?.defaultSelection && typeof variants.defaultSelection === 'object' ? variants.defaultSelection : {};
  const out = {};
  axes.forEach((axis) => {
    const legacy =
      axis.key === 'size' ? variants?.defaultVariant?.size : axis.key === 'color' ? variants?.defaultVariant?.color : '';
    // Seller's default, else the first option, so price/stock/photo show on load.
    const v = String(defaults?.[axis.key] || legacy || axis.values?.[0] || '').trim();
    if (v) out[axis.key] = v;
  });
  return out;
};

/** The seller's default selection, or the first in-stock combination when that one is sold out. */
export const getInStockDefaultSelection = (product, axes) => {
  const base = getDefaultSelection(product?.variants, axes);
  const stockOf = (sel) => {
    const v = getVariantStock(product, sel);
    return v === null ? 1 : v;
  };
  if (!axes.length || stockOf(base) > 0) return base;
  let combos = [{}];
  for (const axis of axes) {
    combos = combos.flatMap((c) => (axis.values || []).map((v) => ({ ...c, [axis.key]: String(v) })));
    if (combos.length > 500) return base; // too many combinations to scan; keep the seller's default
  }
  return combos.find((c) => stockOf(c) > 0) || base;
};

/** Map entry for a selection: `axis=value|…` keys, then legacy `size|color` style keys. */
const findVariantEntry = (entries, selection) => {
  if (!entries.length || !selection) return null;
  const signature = getVariantSignature(selection);
  const hit = signature ? findEntry(entries, signature) : null;
  if (hit) return hit;
  const size = String(selection.size || '').trim().toLowerCase();
  const color = String(selection.color || '').trim().toLowerCase();
  if (!size && !color) return null;
  const candidates = [
    `${size}|${color}`, `${size}-${color}`, `${size}_${color}`, `${size}:${color}`,
    size && !color ? size : null,
    color && !size ? color : null,
  ].filter(Boolean);
  for (const c of candidates) {
    const legacy = findEntry(entries, c);
    if (legacy) return legacy;
  }
  return null;
};

/** Stock for one selection, or null when the product has no per-variant stock. */
export const getVariantStock = (product, selection) => {
  const hit = findVariantEntry(entriesOf(product?.variants?.stockMap), selection || {});
  if (!hit) return null;
  const n = Number(hit[1]);
  return Number.isFinite(n) ? n : null;
};

export const getAvailableStock = (product, selection) => {
  const v = getVariantStock(product, selection);
  return v === null ? toNumber(product?.stockQuantity, 0) : Math.max(0, v);
};

export const resolveVariantPrice = (product, selection) => {
  const base = toNumber(product?.price, 0);
  if (!selection || !product?.variants?.prices) return base;

  const entries = entriesOf(product.variants.prices);

  const readPrice = (hit) => {
    if (!hit) return null;
    const n = Number(hit[1]);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const p = readPrice(findVariantEntry(entries, selection));
  return p !== null ? p : base;
};

export const getVariantImage = (product, selection) => {
  const entries = entriesOf(product?.variants?.imageMap);
  const hit = findVariantEntry(entries, selection || {});
  if (hit) return String(hit[1] || '').trim();
  // Partial pick (e.g. colour chosen, size not yet): use the first image of a matching variant.
  const picked = Object.values(selection || {}).map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (!picked.length) return '';
  const partial = entries.find(([key, url]) => {
    const parts = String(key).toLowerCase().split('|').map((p) => p.split('=').pop());
    return url && picked.every((v) => parts.includes(v));
  });
  return String(partial?.[1] || '').trim();
};

/* ---------------- Banners ---------------- */

const STORE_ROUTES = [
  '/', '/home', '/search', '/offers', '/daily-deals', '/flash-sale', '/new-arrivals', '/categories',
  '/category/:id', '/brand/:id', '/seller/:id', '/product/:id', '/sale/:slug', '/track-order/:orderId',
];

export const isExternalLink = (target) => /^https?:\/\//i.test(String(target || '').trim());

export const resolveBannerLink = (banner) => {
  const candidate = String(banner?.linkUrl || banner?.link || banner?.url || '').trim();
  if (!candidate) return '';
  if (isExternalLink(candidate)) return candidate;
  const path = candidate.split('?')[0].split('#')[0];
  if (candidate.startsWith('/') && STORE_ROUTES.some((p) => matchPath({ path: p, end: true }, path))) {
    return path === '/home' ? `/${candidate.slice('/home'.length)}` : candidate;
  }
  return '';
};

export const groupBanners = (raw) => {
  const all = asList(unwrap(raw))
    .filter((b) => b?.image && b?.isActive !== false)
    .sort((a, b) => toNumber(a.order) - toNumber(b.order));
  const shape = (b, i, prefix) => ({
    id: toId(b._id || b.id || `${prefix}-${i}`),
    image: b.image,
    title: b.title || '',
    subtitle: b.subtitle || '',
    description: b.description || '',
    link: resolveBannerLink(b),
  });
  return {
    hero: all.filter((b) => ['home_slider', 'hero'].includes(String(b.type || ''))).map((b, i) => shape(b, i, 'hero')),
    // Promo cards below the slider: the admin's 'Promo banners' (side_banner) and older 'promotional' ones.
    promo: all.filter((b) => ['side_banner', 'promotional'].includes(String(b.type || ''))).map((b, i) => shape(b, i, 'promo')),
  };
};

/* ---------------- Orders ---------------- */

// Status → stamp tone. The stamp (dot + label) is BigMol's signature and
// reads the same in the storefront, seller and admin panels.
export const ORDER_STATUS = {
  awaiting_payment: { label: 'Awaiting payment', tone: 'amber' },
  pending: { label: 'Placed', tone: 'amber' },
  confirmed: { label: 'Confirmed', tone: 'ink' },
  processing: { label: 'Packing', tone: 'ink' },
  shipped: { label: 'On the way', tone: 'ink' },
  out_for_delivery: { label: 'Out for delivery', tone: 'ink' },
  delivered: { label: 'Delivered', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
  returned: { label: 'Returned', tone: 'neutral' },
  return_requested: { label: 'Return requested', tone: 'amber' },
  return_pending: { label: 'Return pending', tone: 'amber' },
  return_approved: { label: 'Return approved', tone: 'green' },
  return_pickup_assigned: { label: 'Pickup assigned', tone: 'ink' },
  return_picked_up: { label: 'Picked up', tone: 'ink' },
  return_processing: { label: 'Inspecting return', tone: 'ink' },
  return_completed: { label: 'Return completed', tone: 'green' },
  return_rejected: { label: 'Return rejected', tone: 'red' },
};

const ONLINE_METHODS = ['card', 'emi', 'upi', 'wallet', 'bank', 'online'];

/** True while an online order has not been paid yet (it expires 30 minutes after checkout). */
export const isAwaitingPayment = (order) =>
  ONLINE_METHODS.includes(String(order?.paymentMethod || '')) &&
  ['pending', 'failed'].includes(String(order?.paymentStatus || 'pending')) &&
  String(order?.status || 'pending') === 'pending';

/** Status to show a customer: an unpaid online order reads "Awaiting payment", not "Placed". */
export const customerOrderStatus = (order) => (isAwaitingPayment(order) ? 'awaiting_payment' : String(order?.status || 'pending').toLowerCase());

export const orderStatusMeta = (status) => {
  const key = String(status || 'pending').toLowerCase();
  return ORDER_STATUS[key] || { label: key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), tone: 'neutral' };
};

export const formatDate = (value, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', opts);
};

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'popular', label: 'Popular' },
  { value: 'rating', label: 'Top rated' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
];

export const sortProducts = (list, sort) => {
  const arr = [...list];
  switch (sort) {
    case 'price-asc':
      return arr.sort((a, b) => a.price - b.price);
    case 'price-desc':
      return arr.sort((a, b) => b.price - a.price);
    case 'rating':
      return arr.sort((a, b) => b.rating - a.rating);
    case 'popular':
      return arr.sort((a, b) => b.reviewCount - a.reviewCount || b.rating - a.rating);
    default:
      return arr;
  }
};
