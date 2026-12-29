import Settings from '../models/Settings.model.js';
import { onCacheInvalidation, publishCacheInvalidation } from '../utils/clusterBus.js';

/**
 * Admin → Settings. Every key here is read somewhere in the app; the admin UI only
 * shows these keys. Stored per section ({ key: 'payment', value: {...} }) and deep-merged
 * over these defaults, so a missing value always has a sensible fallback.
 */
export const SETTINGS_DEFAULTS = {
    general: {
        storeName: 'BigMol',
        storeDescription: 'Shop from independent sellers.',
        contactEmail: '',
        contactPhone: '',
        address: '',
        businessHours: '',
        socialMedia: { facebook: '', instagram: '', twitter: '', linkedin: '' },
        vendorApprovalRequired: true,
        defaultCommissionRate: 10,
    },
    payment: {
        onlineEnabled: true,
        codEnabled: true,
        emiEnabled: true,
    },
    shipping: {
        // 'live': every seller's delivery charge is Shiprocket's courier price from their pickup PIN to the
        // customer (manual-delivery sellers too); seller zones, rates and free-delivery settings are ignored.
        // 'seller': each seller's own zones and rates.
        pricingMode: 'live',
        liveRateMarkup: 0, // ₹ added to the Shiprocket price in live mode
        defaultShippingRate: 50, // per seller, when the seller has no rates of their own (live mode: when Shiprocket can't price it)
        freeShippingThreshold: 499, // per seller
        maxSellerShipping: 0, // cap on what one seller can charge per order; 0 = no cap
        freeShippingAboveOrder: 0, // whole-store free delivery when the order reaches this; 0 = off
        codCharge: 0, // cash-on-delivery fee per seller parcel, unless the seller sets one
        defaultTransitDays: { min: 3, max: 6 },
        // Free-delivery offers: { id, name, startsAt, endsAt, categoryIds: [], vendorIds: [], isActive }
        // Empty categoryIds and vendorIds = everything.
        campaigns: [],
    },
    orders: {
        minimumOrderValue: 0,
        cancellationTimeLimit: 0, // hours after placing; 0 = any time before it ships
        returnWindowDays: 7, // customers can request a return this many days after delivery
    },
    // Seller payouts. Money becomes payable once an order is delivered and its return window has passed.
    // Deduction rates start at 0: set them with your accountant (e.g. 18% GST on commission, 1% TCS, 0.1% TDS).
    payouts: {
        minimumPayout: 0, // don't pay out balances below this
        gstOnCommissionRate: 0, // % of the commission, charged to the seller
        tcsRate: 0, // % of the seller's sales, deducted (GST TCS)
        tdsRate: 0, // % of the seller's sales, deducted (income tax TDS, sec. 194-O)
    },
    products: {
        itemsPerPage: 24,
        defaultSort: 'newest',
        lowStockThreshold: 10,
        outOfStockBehavior: 'show', // 'show' | 'hide'
        stockAlertsEnabled: true,
    },
    tax: {
        defaultTaxRate: 18,
        taxCalculationMethod: 'exclusive', // 'exclusive' adds GST on top, 'inclusive' = prices already include it
    },
    features: {
        wishlistEnabled: true,
        reviewsEnabled: true,
        flashSaleEnabled: true,
        dailyDealsEnabled: true,
        liveChatEnabled: true,
        couponCodesEnabled: true,
    },
    homepage: {
        heroBannerEnabled: true,
        heroImage: '',
        heroImagePublicId: '',
        sections: {
            categories: { enabled: true },
            deals: { enabled: true },
            newArrivals: { enabled: true },
            sellers: { enabled: true },
            popular: { enabled: true },
            brands: { enabled: true },
        },
    },
    reviews: {
        moderationMode: 'manual', // 'manual' | 'auto'
        purchaseRequired: true,
        displaySettings: { verifiedOnly: false, withPhotosOnly: false },
    },
    notifications: {
        email: { orderConfirmation: true, shippingUpdate: true, deliveryUpdate: true },
        admin: { newOrders: true, lowStock: true },
    },
    email: {
        smtpHost: '',
        smtpPort: 587,
        smtpUser: '',
        smtpPassword: '',
        fromEmail: '',
        fromName: '',
    },
    seo: {
        metaTitle: '',
        metaDescription: '',
        metaKeywords: '',
        ogImage: '',
    },
};

const isPlainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

const SAFE_MERGE_SKIP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const deepMerge = (base, patch) => {
    if (!isPlainObject(base) || !isPlainObject(patch)) return patch === undefined ? base : patch;
    const out = { ...base };
    for (const [k, v] of Object.entries(patch)) {
        if (SAFE_MERGE_SKIP_KEYS.has(k)) continue;
        out[k] = deepMerge(base[k], v);
    }
    return out;
};

let cache = null;
let cacheAt = 0;
let settingsInFlight = null;
const TTL_MS = 30_000;

const clearLocalSettingsCache = () => {
    cache = null;
    cacheAt = 0;
};

onCacheInvalidation('settings', clearLocalSettingsCache);

/** All settings, merged over defaults. Cached; saving through updateSettings clears the cache. */
export const getSettings = async () => {
    if (cache && Date.now() - cacheAt < TTL_MS) return cache;
    if (settingsInFlight) return settingsInFlight;
    settingsInFlight = Settings.find({ key: { $in: Object.keys(SETTINGS_DEFAULTS) } })
        .lean()
        .then((docs) => {
            const stored = Object.fromEntries(docs.map((d) => [d.key, d.value]));
            cache = Object.fromEntries(
                Object.entries(SETTINGS_DEFAULTS).map(([key, defaults]) => [key, deepMerge(defaults, stored[key] || {})]),
            );
            cacheAt = Date.now();
            return cache;
        })
        .finally(() => {
            settingsInFlight = null;
        });
    return settingsInFlight;
};

/** Merge a partial patch ({ section: { field } }) into what is stored. Unknown sections are ignored. */
export const updateSettings = async (patch = {}) => {
    const current = await getSettings();
    const ops = [];
    for (const [key, value] of Object.entries(patch)) {
        if (!Object.hasOwn(SETTINGS_DEFAULTS, key) || !isPlainObject(value)) continue;
        const next = deepMerge(current[key], value);
        // An empty password field means "keep the saved one".
        if (key === 'email' && !value.smtpPassword) next.smtpPassword = current.email.smtpPassword;
        ops.push({
            updateOne: {
                filter: { key },
                update: { $set: { key, value: next } },
                upsert: true,
            },
        });
    }
    if (ops.length) {
        await Settings.bulkWrite(ops);
    }
    clearLocalSettingsCache();
    publishCacheInvalidation('settings', null);
    return getSettings();
};

/** Safe to show admins: secrets replaced by a flag. */
export const adminView = (s) => ({
    ...s,
    email: { ...s.email, smtpPassword: '', smtpPasswordSet: Boolean(s.email.smtpPassword) },
});

/** What the storefront needs (no secrets, no internal seller policy). */
export const publicView = (s) => ({
    general: {
        storeName: s.general.storeName,
        storeDescription: s.general.storeDescription,
        contactEmail: s.general.contactEmail,
        contactPhone: s.general.contactPhone,
        address: s.general.address,
        businessHours: s.general.businessHours,
        socialMedia: s.general.socialMedia,
    },
    payment: s.payment,
    shipping: s.shipping,
    orders: s.orders,
    products: { itemsPerPage: s.products.itemsPerPage, defaultSort: s.products.defaultSort },
    tax: s.tax,
    features: s.features,
    homepage: {
        heroBannerEnabled: s.homepage.heroBannerEnabled,
        heroImage: s.homepage.heroImage || '',
        sections: s.homepage.sections,
    },
    reviews: { purchaseRequired: s.reviews.purchaseRequired, moderationMode: s.reviews.moderationMode },
    seo: s.seo,
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
});

/** GST for an amount under the current settings. */
/** A product's GST rate (%), falling back to the store default. */
export const productTaxRate = (product, taxSettings) => {
    const own = Number(product?.taxRate);
    return Number.isFinite(own) && own >= 0 ? own : Math.max(0, Number(taxSettings?.defaultTaxRate) || 0);
};

const taxAt = (amount, ratePct, inclusive) => {
    const rate = Math.max(0, Number(ratePct) || 0) / 100;
    const base = Math.max(0, Number(amount) || 0);
    return inclusive ? base - base / (1 + rate) : base * rate;
};

/**
 * GST line by line, each at its own product's rate. A coupon is spread over the
 * lines in proportion to their value. Lines: [{ price, quantity, taxRate, vendorId }].
 * Returns { total, byVendor: { [vendorId]: tax } }, rounded to paise.
 */
export const computeLineTax = (lines, { couponDiscount = 0, taxSettings } = {}) => {
    const inclusive = taxSettings?.taxCalculationMethod === 'inclusive';
    const gross = lines.reduce((s, l) => s + (Number(l.price) || 0) * (Number(l.quantity) || 0), 0);
    const keep = gross > 0 ? Math.max(0, 1 - Math.min(couponDiscount, gross) / gross) : 1;
    const byVendor = {};
    let total = 0;
    for (const l of lines) {
        const t = taxAt((Number(l.price) || 0) * (Number(l.quantity) || 0) * keep, l.taxRate, inclusive);
        total += t;
        const v = String(l.vendorId || '');
        byVendor[v] = (byVendor[v] || 0) + t;
    }
    for (const v of Object.keys(byVendor)) byVendor[v] = Math.round(byVendor[v] * 100) / 100;
    return { total: Math.round(total * 100) / 100, byVendor };
};

export const computeTax = (amount, taxSettings) => {
    const rate = Math.max(0, Number(taxSettings?.defaultTaxRate) || 0) / 100;
    const base = Math.max(0, Number(amount) || 0);
    const tax = taxSettings?.taxCalculationMethod === 'inclusive' ? base - base / (1 + rate) : base * rate;
    return Math.round(tax * 100) / 100;
};
