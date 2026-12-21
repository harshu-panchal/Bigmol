/**
 * Delivery charges, dates and COD rules — the single place they are worked out.
 * Used by the product page, cart, checkout estimate and order creation, so they always agree.
 *
 * Admin → Settings → Shipping → "Delivery pricing":
 *   live (default) — every seller's charge is Shiprocket's cheapest prepaid courier price from the seller's
 *     pickup PIN to the customer's PIN (+ the admin's markup), manual-delivery sellers included. Seller zones,
 *     rates, free-delivery settings, product free-delivery flags and seller COD fees are ignored; the admin's
 *     free-delivery rules, coupons, campaigns, cap and COD fee still apply. Without a PIN, or if Shiprocket
 *     can't answer, the admin's default charge is used. Standard delivery only.
 *   seller — the steps below.
 *
 * Per seller in the cart:
 *   1. Not deliverable if the PIN is on the seller's blocked list.
 *   2. Free if: seller turned shipping off · free-delivery coupon · a running campaign covers
 *      the items · the whole order reaches the store-wide free amount · every item is "free delivery".
 *   3. Otherwise find the seller's most specific zone for the address and the rate for the chosen
 *      method (standard / express / same-day), priced by weight (or live Shiprocket price).
 *      Sellers with no zones use their default rate, else Admin → Settings → Shipping.
 *   4. Free once the seller's items reach that rate's free amount; capped by the admin's maximum.
 *   5. Delivery dates = handling days (skipping Sundays and seller holidays) + transit days.
 */
import VendorShippingZone from '../models/VendorShippingZone.model.js';
import VendorShippingRate from '../models/VendorShippingRate.model.js';
import PickupLocation from '../models/PickupLocation.model.js';
import Category from '../models/Category.model.js';
import { getSettings } from './settings.service.js';
import { shiprocket } from './shiprocket.service.js';
import { cleanPincode, lookupPincode, normalizeState, pincodeInList } from './pincode.service.js';
import { onCacheInvalidation, publishCacheInvalidation } from '../utils/clusterBus.js';

export const SHIPPING_METHODS = ['standard', 'express', 'same_day'];
export const VENDOR_SHIPPING_FIELDS =
    'storeName shippingEnabled deliveryMode defaultShippingRate freeShippingThreshold handlingTime shippingRules address campaigns';
export const PRODUCT_SHIPPING_FIELDS = 'weightGrams dimensions shippingRules categoryId codAllowed';

const ZONE_PRIORITY = ['pincodes', 'local', 'same_state', 'states', 'metro', 'special', 'rest_of_india', 'countries'];
const DEFAULT_TRANSIT = {
    local: [1, 2], same_state: [2, 4], metro: [2, 4], states: [2, 5], pincodes: [2, 5], special: [5, 9],
};
const DEFAULT_ITEM_GRAMS = 500;

const num = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
};
const round2 = (v) => Math.round(num(v) * 100) / 100;
const isSet = (v) => v !== undefined && v !== null && v !== '';

/* ---------------- Weight ---------------- */

/** Billable grams for one unit: max(actual, volumetric L×B×H/5000 kg). */
const unitGrams = (product) => {
    const actual = num(product?.weightGrams) > 0 ? num(product.weightGrams) : DEFAULT_ITEM_GRAMS;
    const d = product?.dimensions || {};
    const volumetric = (num(d.length) * num(d.breadth) * num(d.height) / 5000) * 1000;
    return Math.max(actual, volumetric);
};

const priceByWeight = (rate, grams) => {
    const base = Math.max(0, num(rate.rate));
    const extraGrams = Math.max(0, grams - Math.max(1, num(rate.baseWeightGrams, 500)));
    const steps = Math.ceil(extraGrams / Math.max(1, num(rate.stepGrams, 500)));
    return base + steps * Math.max(0, num(rate.extraPerStep));
};

/* ---------------- Live courier price (cached 10 min, coalesced, negative-cached 30s) ---------------- */

const LIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const LIVE_FAIL_TTL_MS = 30 * 1000;
const liveCache = new Map();
const liveInFlight = new Map();

const livePrice = async ({ pickupPincode, deliveryPincode, grams, cod }) => {
    const key = `${pickupPincode}|${deliveryPincode}|${Math.ceil(grams / 500)}|${cod ? 1 : 0}`;
    const hit = liveCache.get(key);
    if (hit) {
        const ttl = hit.failed ? LIVE_FAIL_TTL_MS : LIVE_CACHE_TTL_MS;
        if (Date.now() - hit.at < ttl) {
            liveCache.delete(key);
            liveCache.set(key, hit);
            return hit.value;
        }
        liveCache.delete(key);
    }
    if (liveInFlight.has(key)) return liveInFlight.get(key);

    const pending = shiprocket
        .checkServiceability({ pickupPincode, deliveryPincode, weightKg: grams / 1000, cod })
        .then((value) => {
            if (liveCache.size >= 2000) liveCache.delete(liveCache.keys().next().value);
            liveCache.set(key, { at: Date.now(), value, failed: false });
            return value;
        })
        .catch((err) => {
            console.warn(`[shipping] live rate failed, using fixed rate: ${err.message}`);
            if (liveCache.size >= 2000) liveCache.delete(liveCache.keys().next().value);
            liveCache.set(key, { at: Date.now(), value: undefined, failed: true });
            return undefined; // undefined = unavailable, fall back; null = no courier serves the route
        })
        .finally(() => {
            liveInFlight.delete(key);
        });

    liveInFlight.set(key, pending);
    return pending;
};

/* ---------------- Dates ---------------- */

const dayKey = (d) => d.toISOString().slice(0, 10);
const addWorkingDays = (start, days, holidays) => {
    const d = new Date(start);
    let left = Math.max(0, Math.round(days));
    const skip = (x) => x.getDay() === 0 || holidays.has(dayKey(x));
    while (skip(d)) d.setDate(d.getDate() + 1);
    while (left > 0) {
        d.setDate(d.getDate() + 1);
        if (!skip(d)) left -= 1;
    }
    return d;
};

const estimateDates = ({ handlingDays, transit, holidays, now }) => {
    const dispatch = addWorkingDays(now, handlingDays, holidays);
    return {
        from: addWorkingDays(dispatch, transit[0], new Set()),
        to: addWorkingDays(dispatch, Math.max(transit[0], transit[1]), new Set()),
    };
};

/* ---------------- Zones ---------------- */

const zoneMatches = (zone, dest, origin, country) => {
    const destState = normalizeState(dest?.state);
    switch (zone.type) {
        case 'pincodes': return Boolean(dest?.pincode) && pincodeInList(dest.pincode, zone.pincodes);
        case 'local': return Boolean(dest?.area && origin?.area) && dest.area === origin.area;
        case 'same_state': return Boolean(destState && origin?.state) && destState === normalizeState(origin.state);
        case 'states': return Boolean(destState) && (zone.states || []).some((s) => normalizeState(s) === destState);
        case 'metro': return Boolean(dest?.metro);
        case 'special': return Boolean(dest?.special);
        case 'rest_of_india': return !country || country === 'india';
        case 'countries':
        default: {
            const list = (zone.countries || []).map((c) => String(c).trim().toLowerCase()).filter(Boolean);
            return !list.length || (!!country && list.includes(country));
        }
    }
};

const pickZone = (zones, dest, origin, country) => {
    for (const type of ZONE_PRIORITY) {
        const z = zones.find((zone) => (zone.type || 'countries') === type && zoneMatches(zone, dest, origin, country));
        if (z) return z;
    }
    return null;
};

/* ---------------- Context loading (bounded LRU cache + in-flight coalescing) ---------------- */

const VENDOR_CONTEXT_TTL_MS = 15_000;
const VENDOR_CONTEXT_MAX_ENTRIES = 4000;
const vendorContextCache = new Map();
const vendorContextInFlight = new Map();

const clearLocalVendorShippingCache = (vendorId = null) => {
    if (!vendorId) {
        vendorContextCache.clear();
        return;
    }
    const id = String(vendorId);
    vendorContextCache.delete(`${id}:L`);
    vendorContextCache.delete(`${id}:S`);
};

export const invalidateVendorShippingCache = (vendorId = null) => {
    clearLocalVendorShippingCache(vendorId);
    publishCacheInvalidation('vendorShipping', vendorId ? String(vendorId) : null);
};

onCacheInvalidation('vendorShipping', clearLocalVendorShippingCache);

const CATEGORY_PARENTS_TTL_MS = 30_000;
let categoryParentsCache = null;
let categoryParentsAt = 0;
let categoryParentsInFlight = null;

const clearLocalShippingCategoryCache = () => {
    categoryParentsCache = null;
    categoryParentsAt = 0;
};

export const invalidateShippingCategoryCache = () => {
    clearLocalShippingCategoryCache();
    publishCacheInvalidation('shippingCategories', null);
};

onCacheInvalidation('shippingCategories', clearLocalShippingCategoryCache);

const loadContext = async (vendorIds, { live = false } = {}) => {
    const ids = [...new Set(vendorIds.map(String).filter(Boolean))];
    const modeTag = live ? 'L' : 'S';
    const zones = new Map();
    const rates = new Map();
    const pickups = new Map();
    if (!ids.length) return { zones, rates, pickups };

    const now = Date.now();
    const missingIds = [];
    const awaitingInFlight = [];

    for (const id of ids) {
        const key = `${id}:${modeTag}`;
        const hit = vendorContextCache.get(key);
        if (hit && hit.expiresAt > now) {
            vendorContextCache.delete(key);
            vendorContextCache.set(key, hit);
            zones.set(id, hit.zones);
            rates.set(id, hit.rates);
            pickups.set(id, hit.pickups);
            continue;
        }
        if (hit) vendorContextCache.delete(key);

        if (vendorContextInFlight.has(key)) {
            awaitingInFlight.push({ id, promise: vendorContextInFlight.get(key) });
        } else {
            missingIds.push(id);
        }
    }

    if (missingIds.length) {
        const batchPromise = (async () => {
            const [zoneRows, rateRows, pickupRows] = await Promise.all([
                live ? Promise.resolve([]) : VendorShippingZone.find({ vendorId: { $in: missingIds } }).lean(),
                live ? Promise.resolve([]) : VendorShippingRate.find({ vendorId: { $in: missingIds } }).lean(),
                PickupLocation.find({ vendorId: { $in: missingIds }, isActive: { $ne: false } })
                    .sort({ isDefault: -1, createdAt: 1 })
                    .select('vendorId zipCode state isDefault createdAt')
                    .lean(),
            ]);

            const groupByVendor = (list) => {
                const map = new Map();
                for (const row of list) {
                    const vId = String(row.vendorId);
                    if (!map.has(vId)) map.set(vId, []);
                    map.get(vId).push(row);
                }
                return map;
            };

            const zMap = groupByVendor(zoneRows);
            const rMap = groupByVendor(rateRows);
            const pMap = groupByVendor(pickupRows);
            const expiresAt = Date.now() + VENDOR_CONTEXT_TTL_MS;
            const outById = new Map();

            for (const id of missingIds) {
                const key = `${id}:${modeTag}`;
                const entry = {
                    zones: zMap.get(id) || [],
                    rates: rMap.get(id) || [],
                    pickups: pMap.get(id) || [],
                    expiresAt,
                };
                if (vendorContextCache.size >= VENDOR_CONTEXT_MAX_ENTRIES) {
                    const oldestKey = vendorContextCache.keys().next().value;
                    if (oldestKey !== undefined) vendorContextCache.delete(oldestKey);
                }
                vendorContextCache.set(key, entry);
                outById.set(id, entry);
            }
            return outById;
        })();

        for (const id of missingIds) {
            const key = `${id}:${modeTag}`;
            const singlePromise = batchPromise
                .then((map) => map.get(id))
                .finally(() => {
                    vendorContextInFlight.delete(key);
                });
            vendorContextInFlight.set(key, singlePromise);
            awaitingInFlight.push({ id, promise: singlePromise });
        }
    }

    if (awaitingInFlight.length) {
        const resolved = await Promise.all(awaitingInFlight.map((item) => item.promise));
        awaitingInFlight.forEach((item, idx) => {
            const entry = resolved[idx] || { zones: [], rates: [], pickups: [] };
            zones.set(item.id, entry.zones);
            rates.set(item.id, entry.rates);
            pickups.set(item.id, entry.pickups);
        });
    }

    return { zones, rates, pickups };
};

const activeCampaigns = (settings, now) =>
    (settings.shipping.campaigns || []).filter((c) =>
        c && c.isActive !== false &&
        (!c.startsAt || new Date(c.startsAt) <= now) &&
        (!c.endsAt || new Date(c.endsAt) >= now));

const categoryParents = async (campaigns) => {
    if (!campaigns.some((c) => (c.categoryIds || []).length)) return new Map();
    if (categoryParentsCache && Date.now() - categoryParentsAt < CATEGORY_PARENTS_TTL_MS) {
        return categoryParentsCache;
    }
    if (categoryParentsInFlight) return categoryParentsInFlight;
    categoryParentsInFlight = Category.find()
        .select('_id parentId')
        .lean()
        .then((cats) => {
            categoryParentsCache = new Map(cats.map((c) => [String(c._id), c.parentId ? String(c.parentId) : '']));
            categoryParentsAt = Date.now();
            return categoryParentsCache;
        })
        .finally(() => {
            categoryParentsInFlight = null;
        });
    return categoryParentsInFlight;
};

const campaignFor = (campaigns, vendorId, items, parents, vendor) =>
    campaigns.find((c) => {
        const campId = String(c.id || c._id || '');
        const vendorCamp = (vendor?.campaigns || []).find(
            (vc) => String(vc.campaignId) === campId || String(vc.campaignName) === String(c.name)
        );

        // 1. If seller explicitly opted out:
        if (vendorCamp && vendorCamp.joined === false) {
            return false;
        }

        // 2. If seller has not joined yet, check if admin explicitly invited/listed them
        if (!vendorCamp || !vendorCamp.joined) {
            const vendors = (c.vendorIds || []).map(String);
            if (!vendors.length || !vendors.includes(String(vendorId))) {
                return false;
            }
        }

        // 3. Category & sub-category check (Decided by Admin)
        const cats = (c.categoryIds || []).map(String);
        if (cats.length) {
            const allMatch = items.every(({ product }) => {
                const id = String(product?.categoryId?._id || product?.categoryId || '');
                return cats.includes(id) || cats.includes(parents.get(id) || '');
            });
            if (!allMatch) return false;
        }

        // 4. Product selection check (Decided by Seller)
        if (vendorCamp && vendorCamp.allEligibleProducts === false) {
            const selectedSet = new Set((vendorCamp.selectedProductIds || []).map(String));
            const allSelected = items.every(({ product }) => {
                const pId = String(product?._id || product?.id || '');
                return selectedSet.has(pId);
            });
            if (!allSelected) return false;
        }

        return true;
    }) || null;

/* ---------------- Quote ---------------- */

/**
 * groups: [{ vendorId, vendor (VENDOR_SHIPPING_FIELDS), subtotal, items: [{ product (PRODUCT_SHIPPING_FIELDS), quantity }] }]
 * address: { zipCode | pincode, state, city, country }   (all optional — no PIN gives "from" prices)
 */
export const quoteShipping = async ({
    groups = [],
    address = {},
    method = 'standard',
    paymentMethod = '',
    couponType = null,
    now = new Date(),
}) => {
    const settings = await getSettings();
    const platform = settings.shipping;
    // Live mode: the store prices delivery from Shiprocket for every seller; seller pricing settings don't apply.
    const live = platform.pricingMode !== 'seller';
    const chosen = SHIPPING_METHODS.includes(method) ? method : 'standard';
    const isCod = ['cod', 'cash'].includes(String(paymentMethod).toLowerCase());
    const country = String(address?.country || 'India').trim().toLowerCase();
    const destPin = cleanPincode(address?.zipCode || address?.pincode);
    const destLookup = lookupPincode(destPin);
    const dest = destLookup
        ? { ...destLookup }
        : (address?.state ? { state: address.state } : null);

    const orderSubtotal = groups.reduce((s, g) => s + num(g.subtotal), 0);
    const storeFree = num(platform.freeShippingAboveOrder) > 0 && orderSubtotal >= num(platform.freeShippingAboveOrder);
    const campaigns = activeCampaigns(settings, now);
    const parents = await categoryParents(campaigns);
    const ctx = await loadContext(groups.map((g) => g.vendorId), { live });

    const byVendor = {};
    for (const group of groups) {
        const vendorId = String(group.vendorId);
        const vendor = group.vendor || {};
        const rules = vendor.shippingRules || {};
        const items = group.items || [];
        const subtotal = num(group.subtotal);
        const holidays = new Set((rules.holidays || []).map((d) => dayKey(new Date(d))));
        const pickup = (ctx.pickups.get(vendorId) || [])[0];
        const originPin = cleanPincode(pickup?.zipCode || vendor.address?.zipCode);
        const origin = lookupPincode(originPin) || (vendor.address?.state ? { state: vendor.address.state } : null);
        if (origin && (pickup?.state || vendor.address?.state)) origin.state = pickup?.state || vendor.address.state;

        const out = {
            vendorId,
            vendorName: vendor.storeName || group.vendorName || 'Seller',
            amount: 0,
            method: chosen,
            methods: [],
            zone: null,
            deliverable: true,
            reason: '',
            freeReason: '',
            freeThreshold: 0,
            amountToFree: 0,
            eta: null,
            codAllowed: Boolean(settings.payment?.codEnabled),
            codCharge: 0,
            codReason: '',
        };

        // 1. Seller does not deliver to this PIN.
        if (destPin && pincodeInList(destPin, rules.blockedPincodes)) {
            byVendor[vendorId] = { ...out, deliverable: false, reason: `${out.vendorName} does not deliver to ${destPin}.` };
            continue;
        }

        // 2. Zone and rate for the chosen method. A zone without rates is skipped, so the
        //    customer falls through to the seller's next zone (e.g. Rest of India).
        const rates = live ? [] : ctx.rates.get(vendorId) || [];
        const zones = (live ? [] : ctx.zones.get(vendorId) || []).filter((z) => rates.some((r) => String(r.zoneId) === String(z._id)));
        const usesZones = zones.length > 0 && rates.length > 0;
        let zone = null;
        let zoneRates = [];
        if (usesZones) {
            zone = pickZone(zones, dest, origin, country);
            if (!zone && !destPin) {
                // No address yet: quote from the seller's widest zone so customers still see a price.
                zone = zones.find((z) => z.type === 'rest_of_india') || zones[0];
            }
            zoneRates = zone ? rates.filter((r) => String(r.zoneId) === String(zone._id)) : [];
            if (!zoneRates.length) {
                byVendor[vendorId] = {
                    ...out,
                    deliverable: false,
                    reason: destPin ? `${out.vendorName} does not deliver to ${destPin} yet.` : `${out.vendorName} has not set delivery charges.`,
                };
                continue;
            }
        }
        out.zone = zone ? zone.name : null;
        out.methods = usesZones
            ? SHIPPING_METHODS.filter((m) => zoneRates.some((r) => (r.method || 'standard') === m))
            : (live || rules.offerExpress === false ? ['standard'] : ['standard', 'express']);
        const useMethod = out.methods.includes(chosen) ? chosen : (out.methods.includes('standard') ? 'standard' : out.methods[0]);
        out.method = useMethod;
        const rate = usesZones ? zoneRates.find((r) => (r.method || 'standard') === useMethod) : null;

        // 3. Weight: free-delivery items are excluded; "ships separately" items are their own parcels.
        //    Each parcel also carries the highest product "delivery charge if Shiprocket can't price it".
        let mainGrams = 0;
        let mainFallback = 0;
        const separateParcels = [];
        let extraCharges = 0;
        for (const { product, quantity } of items) {
            const qty = Math.max(1, num(quantity, 1));
            const sr = product?.shippingRules || {};
            if (sr.freeShipping && !live) continue;
            if (!live) extraCharges += Math.max(0, num(sr.extraCharge)) * qty;
            const g = unitGrams(product);
            const fallback = Math.max(0, num(sr.fallbackCharge));
            if (sr.shipsSeparately) for (let i = 0; i < qty; i += 1) separateParcels.push({ grams: g, fallback });
            else {
                mainGrams += g * qty;
                mainFallback = Math.max(mainFallback, fallback);
            }
        }
        const parcels = [...(mainGrams > 0 ? [{ grams: mainGrams, fallback: mainFallback }] : []), ...separateParcels];

        // 4. Price the parcels.
        let liveEtd = null;
        const flatCharge = () => {
            const flat = !live && isSet(vendor.defaultShippingRate) ? Math.max(0, num(vendor.defaultShippingRate)) : num(platform.defaultShippingRate);
            return useMethod === 'express' ? flat * 2 : flat;
        };
        const priceParcel = async ({ grams, fallback }) => {
            if (live) {
                // When Shiprocket can't price it: the product's own delivery charge, else the store default.
                const liveFallback = () => (fallback > 0 ? fallback : flatCharge());
                if (!originPin || !destPin) return liveFallback(); // no address yet
                // COD fee is the store's own, added separately, so ask for the prepaid courier price.
                const quote = await livePrice({ pickupPincode: originPin, deliveryPincode: destPin, grams, cod: false });
                if (quote) {
                    liveEtd = quote.etdDays;
                    return num(quote.rate) + Math.max(0, num(platform.liveRateMarkup));
                }
                // No courier on this route: own-rider sellers can still deliver at the fallback charge.
                if (quote === null && vendor.deliveryMode !== 'manual') return null;
                return liveFallback();
            }
            if (vendor.deliveryMode !== 'manual' && rate?.useLiveRate && originPin && destPin) {
                const live = await livePrice({ pickupPincode: originPin, deliveryPincode: destPin, grams, cod: isCod });
                if (live === null) return null; // no courier serves this route
                if (live) {
                    liveEtd = live.etdDays;
                    return num(live.rate) + num(rate.liveRateMarkup);
                }
            }
            // Live-price rates saved before a fallback charge was required have ₹0: never let that mean free delivery.
            if (rate?.useLiveRate && num(rate.rate) <= 0) return flatCharge();
            if (rate) return priceByWeight(rate, grams);
            return flatCharge();
        };
        let charge = 0;
        let unserviceable = false;
        for (const g of parcels) {
            const p = await priceParcel(g);
            if (p === null) { unserviceable = true; break; }
            charge += p;
        }
        if (unserviceable) {
            byVendor[vendorId] = { ...out, deliverable: false, reason: `No courier delivers from ${out.vendorName} to ${destPin}.` };
            continue;
        }
        charge += extraCharges;

        // 5. Free delivery rules.
        const threshold = live
            ? Math.max(0, num(platform.freeShippingThreshold))
            : rate
                ? Math.max(0, num(rate.freeShippingThreshold))
                : (isSet(vendor.freeShippingThreshold) ? Math.max(0, num(vendor.freeShippingThreshold)) : num(platform.freeShippingThreshold));
        out.freeThreshold = threshold;
        const campaign = campaignFor(campaigns, vendorId, items, parents, vendor);
        if (!live && vendor.shippingEnabled === false) out.freeReason = 'Free delivery from this seller';
        else if (String(couponType).toLowerCase() === 'freeship') out.freeReason = 'Free delivery coupon';
        else if (campaign) out.freeReason = campaign.name ? `Free delivery: ${campaign.name}` : 'Free delivery offer';
        else if (storeFree) out.freeReason = `Free delivery on orders over ₹${num(platform.freeShippingAboveOrder)}`;
        else if (parcels.length === 0 && extraCharges === 0) out.freeReason = 'Free delivery on these items';
        else if (threshold > 0 && subtotal >= threshold) out.freeReason = `Free delivery over ₹${threshold}`;

        if (out.freeReason) {
            out.amount = 0;
        } else {
            const cap = num(platform.maxSellerShipping);
            out.amount = round2(cap > 0 ? Math.min(charge, cap) : charge);
            if (threshold > 0) out.amountToFree = round2(Math.max(0, threshold - subtotal));
        }

        // 6. Delivery dates.
        const zoneType = zone?.type || '';
        let transit = rate && isSet(rate.transitDaysMin)
            ? [num(rate.transitDaysMin), isSet(rate.transitDaysMax) ? num(rate.transitDaysMax) : num(rate.transitDaysMin)]
            : (liveEtd ? [liveEtd, liveEtd + 1] : (DEFAULT_TRANSIT[zoneType] || [num(platform.defaultTransitDays?.min, 3), num(platform.defaultTransitDays?.max, 6)]));
        let handlingDays = Math.max(0, num(vendor.handlingTime, 1));
        if (useMethod === 'express' && !(rate && isSet(rate.transitDaysMin))) transit = transit.map((d) => Math.max(1, Math.ceil(d / 2)));
        if (useMethod === 'same_day') { transit = [0, 0]; handlingDays = 0; }
        const dates = estimateDates({ handlingDays, transit, holidays, now });
        out.eta = { from: dates.from.toISOString(), to: dates.to.toISOString() };

        // 7. Cash on delivery.
        const codBlockedItem = items.find(({ product }) => product?.codAllowed === false);
        if (!out.codAllowed) out.codReason = 'Cash on delivery is turned off.';
        else if (codBlockedItem) {
            out.codAllowed = false;
            out.codReason = `${codBlockedItem.product?.name || 'An item in your order'} is not eligible for cash on delivery.`;
        } else if (destPin && pincodeInList(destPin, rules.codBlockedPincodes)) {
            out.codAllowed = false;
            out.codReason = `${out.vendorName} does not offer cash on delivery to ${destPin}.`;
        } else if (num(rules.codMaxOrderValue) > 0 && subtotal > num(rules.codMaxOrderValue)) {
            out.codAllowed = false;
            out.codReason = `${out.vendorName} offers cash on delivery up to ₹${num(rules.codMaxOrderValue)}.`;
        }
        if (out.codAllowed) out.codCharge = !live && isSet(rules.codCharge) ? Math.max(0, num(rules.codCharge)) : Math.max(0, num(platform.codCharge));

        byVendor[vendorId] = out;
    }

    const list = Object.values(byVendor);
    const deliverable = list.every((v) => v.deliverable);
    const totalShipping = round2(list.reduce((s, v) => s + (v.deliverable ? v.amount : 0), 0));
    const codAllowed = list.every((v) => v.codAllowed);
    const codCharge = isCod && codAllowed ? round2(list.reduce((s, v) => s + v.codCharge, 0)) : 0;
    const methods = SHIPPING_METHODS.filter((m) => list.some((v) => v.methods.includes(m)));
    const etaTo = list.map((v) => v.eta?.to).filter(Boolean).sort().pop() || null;
    const etaFrom = list.map((v) => v.eta?.from).filter(Boolean).sort().pop() || null;

    return {
        method: chosen,
        totalShipping,
        shippingByVendor: Object.fromEntries(list.map((v) => [v.vendorId, v.amount])),
        byVendor,
        deliverable,
        undeliverable: list.filter((v) => !v.deliverable).map((v) => v.reason),
        methods,
        codAllowed,
        codReasons: list.filter((v) => !v.codAllowed && v.codReason).map((v) => v.codReason),
        codCharge,
        codChargeIfCod: codAllowed ? round2(list.reduce((s, v) => s + v.codCharge, 0)) : 0,
        eta: etaTo ? { from: etaFrom, to: etaTo } : null,
        pincode: destPin || null,
    };
};
