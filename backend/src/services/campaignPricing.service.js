import Campaign from '../models/Campaign.model.js';

/**
 * Campaign (festival / flash sale / daily deal / special offer) discounts.
 *
 * The discounted price IS the sale price: the shop shows it, checkout charges it,
 * and commission / seller earnings are worked out on it (the seller funds the
 * discount, as if they had lowered their own price).
 */
export const PRICE_CAMPAIGN_TYPES = ['flash_sale', 'daily_deal', 'special_offer', 'festival'];

const CACHE_MS = 30 * 1000;
let cache = { at: 0, campaigns: [], signature: '' };
let campaignsInFlight = null;
let pricingVersion = 1;

const liveQuery = (now) => ({
    isActive: true,
    type: { $in: PRICE_CAMPAIGN_TYPES },
    discountValue: { $gt: 0 },
    $and: [
        { $or: [{ startDate: null }, { startDate: { $exists: false } }, { startDate: { $lte: now } }] },
        { $or: [{ endDate: null }, { endDate: { $exists: false } }, { endDate: { $gte: now } }] },
    ],
});

const buildCampaignSignature = (campaigns = []) =>
    campaigns
        .map((c) => `${c._id}:${c.discountType}:${c.discountValue}:${c.endDate ? new Date(c.endDate).getTime() : 0}`)
        .join('|');

export const getCampaignPricingVersion = () => pricingVersion;

/** Campaigns running right now (cached for 30 seconds with in-flight deduplication). */
export const liveCampaigns = async () => {
    const now = Date.now();
    if (now - cache.at < CACHE_MS) {
        // Drop any that ended since they were cached.
        const active = cache.campaigns.filter((c) => !c.endDate || new Date(c.endDate).getTime() >= now);
        if (active.length !== cache.campaigns.length) {
            cache = { at: cache.at, campaigns: active, signature: buildCampaignSignature(active) };
            pricingVersion += 1;
        }
        return active;
    }
    if (campaignsInFlight) return campaignsInFlight;

    campaignsInFlight = Campaign.find(liveQuery(new Date(now)))
        .select('name slug type route discountType discountValue endDate productIds')
        .lean()
        .then((campaigns) => {
            const signature = buildCampaignSignature(campaigns);
            if (signature !== cache.signature) {
                pricingVersion += 1;
            }
            cache = { at: Date.now(), campaigns, signature };
            return campaigns;
        })
        .finally(() => {
            campaignsInFlight = null;
        });

    return campaignsInFlight;
};

/** Call after a campaign is created, changed or deleted. */
export const clearCampaignPricingCache = () => {
    cache = { at: 0, campaigns: [], signature: '' };
    pricingVersion += 1;
};

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Price after a campaign's discount. Never below ₹1. */
export const discountedPrice = (price, campaign) => {
    const p = Number(price);
    if (!campaign || !Number.isFinite(p) || p <= 0) return p;
    const v = Number(campaign.discountValue) || 0;
    const next = campaign.discountType === 'fixed' ? p - v : p * (1 - Math.min(v, 100) / 100);
    return r2(Math.max(1, next));
};

/** The best (largest) live discount for each product id. Map<productId, campaign>. */
export const campaignsForProducts = async (productIds = [], priceByProductId = null) => {
    const wanted = new Set(productIds.map(String));
    const best = new Map();
    if (!wanted.size) return best;
    for (const c of await liveCampaigns()) {
        for (const raw of c.productIds || []) {
            const id = String(raw || '').trim();
            if (!wanted.has(id)) continue;
            const current = best.get(id);
            const refPrice = Number(priceByProductId?.get?.(id) ?? 1000) || 1000;
            if (!current || discountedPrice(refPrice, c) < discountedPrice(refPrice, current)) best.set(id, c);
        }
    }
    return best;
};

export const campaignTag = (c) => ({
    id: String(c._id),
    name: c.name,
    slug: c.slug || '',
    type: c.type,
    discountType: c.discountType,
    discountValue: c.discountValue,
    endsAt: c.endDate || null,
});

/** A product (plain object) with its campaign price applied; unchanged if none. */
export const priceProduct = (product, campaign) => {
    if (!campaign || !product) return product;
    const regular = Number(product.price);
    const out = {
        ...product,
        price: discountedPrice(regular, campaign),
        // The struck-through price: the seller's MRP if higher, else the regular price.
        originalPrice: Math.max(Number(product.originalPrice) || 0, regular),
        regularPrice: regular,
        campaign: campaignTag(campaign),
    };
    const prices = product.variants?.prices;
    if (prices && typeof prices === 'object') {
        const entries = prices instanceof Map ? [...prices.entries()] : Object.entries(prices);
        out.variants = { ...product.variants, prices: Object.fromEntries(entries.map(([k, v]) => [k, discountedPrice(v, campaign)])) };
    }
    return out;
};

const looksLikeProduct = (x) => x && typeof x === 'object' && !Array.isArray(x)
    && x._id && typeof x.price === 'number' && ('vendorId' in x || 'categoryId' in x || 'stockQuantity' in x);

/**
 * Apply campaign prices to every product found in an API response body
 * (data itself, data[], data.products[], data.items[]).
 */
export const applyCampaignPricing = async (body) => {
    const data = body?.data;
    if (!data) return body;
    const lists = [];
    if (Array.isArray(data)) lists.push(['root', data]);
    if (Array.isArray(data.products)) lists.push(['products', data.products]);
    if (Array.isArray(data.items)) lists.push(['items', data.items]);
    const single = looksLikeProduct(data) ? data : null;

    const productPairs = [
        ...lists.flatMap(([, list]) => list.filter(looksLikeProduct).map((p) => [String(p._id), Number(p.price || 0)])),
        ...(single ? [[String(single._id), Number(single.price || 0)]] : []),
    ];
    if (!productPairs.length) return body;
    const ids = [...new Set(productPairs.map(([id]) => id))];
    const priceMap = new Map(productPairs);
    const found = await campaignsForProducts(ids, priceMap);
    if (!found.size) return body;

    const price = (p) => (looksLikeProduct(p) ? priceProduct(p, found.get(String(p._id))) : p);
    let next = single ? price(single) : data;
    if (!Array.isArray(next)) next = { ...next };
    for (const [key, list] of lists) {
        if (key === 'root') next = list.map(price);
        else next[key] = list.map(price);
    }
    return { ...body, data: next };
};

/** Express middleware: campaign prices on every product the shop's API returns. */
export const campaignPricingMiddleware = (req, res, next) => {
    if (req.method !== 'GET') return next();
    const originalJson = res.json.bind(res);
    res.json = (body) => {
        applyCampaignPricing(body)
            .then((priced) => originalJson(priced))
            .catch(() => originalJson(body));
        return res;
    };
    next();
};
