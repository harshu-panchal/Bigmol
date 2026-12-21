import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import VendorShippingZone from '../../../models/VendorShippingZone.model.js';
import VendorShippingRate from '../../../models/VendorShippingRate.model.js';
import PickupLocation from '../../../models/PickupLocation.model.js';
import { INDIAN_STATES, normalizeState, parsePincodeList, lookupPincode } from '../../../services/pincode.service.js';
import { quoteShipping, invalidateVendorShippingCache, VENDOR_SHIPPING_FIELDS } from '../../../services/vendorShipping.service.js';
import { getSettings } from '../../../services/settings.service.js';

const ZONE_TYPES = ['local', 'same_state', 'metro', 'states', 'pincodes', 'special', 'rest_of_india', 'countries'];
const ONE_PER_VENDOR = ['local', 'same_state', 'metro', 'special', 'rest_of_india'];
const METHODS = ['standard', 'express', 'same_day'];
const METHOD_LABEL = { standard: 'Standard', express: 'Express', same_day: 'Same-day' };

const money = (value, label, { max = 100000 } = {}) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > max) throw new ApiError(400, `${label} must be between 0 and ${max}.`);
    return Math.round(n * 100) / 100;
};
const optionalInt = (value, label, max) => {
    if (value === undefined || value === null || value === '') return undefined;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > max) throw new ApiError(400, `${label} must be a whole number from 0 to ${max}.`);
    return n;
};

/* ---------------- Zones ---------------- */

const readZone = async (body, vendorId, existingId = null) => {
    const name = String(body?.name || '').trim();
    if (!name) throw new ApiError(400, 'Zone name is required.');
    if (name.length > 60) throw new ApiError(400, 'Zone name is too long.');
    const type = ZONE_TYPES.includes(body?.type) ? body.type : 'rest_of_india';

    const states = type === 'states'
        ? [...new Set((Array.isArray(body?.states) ? body.states : String(body?.states || '').split(','))
            .map((s) => INDIAN_STATES.find((known) => normalizeState(known) === normalizeState(s)))
            .filter(Boolean))]
        : [];
    if (type === 'states' && !states.length) throw new ApiError(400, 'Pick at least one state for this zone.');

    const pincodes = type === 'pincodes' ? parsePincodeList(body?.pincodes) : [];
    if (type === 'pincodes' && !pincodes.length) throw new ApiError(400, 'Add at least one PIN code (or the first 2–5 digits of one).');
    if (pincodes.length > 2000) throw new ApiError(400, 'A zone can have at most 2000 PIN codes.');

    const others = { vendorId, ...(existingId ? { _id: { $ne: existingId } } : {}) };
    const sameName = await VendorShippingZone.findOne({ ...others, name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }).lean();
    if (sameName) throw new ApiError(409, `You already have a zone called "${sameName.name}".`);
    if (ONE_PER_VENDOR.includes(type)) {
        const sameType = await VendorShippingZone.findOne({ ...others, type }).lean();
        if (sameType) throw new ApiError(409, `You already have a zone of this type ("${sameType.name}"). Edit that one instead.`);
    }
    return { name, type, states, pincodes, countries: [] };
};

export const getShippingZones = asyncHandler(async (req, res) => {
    const zones = await VendorShippingZone.find({ vendorId: req.user.id }).sort({ createdAt: 1 });
    res.status(200).json(new ApiResponse(200, zones, 'Shipping zones fetched.'));
});

export const createShippingZone = asyncHandler(async (req, res) => {
    const data = await readZone(req.body, req.user.id);
    const zone = await VendorShippingZone.create({ vendorId: req.user.id, ...data });
    invalidateVendorShippingCache(req.user.id);
    res.status(201).json(new ApiResponse(201, zone, 'Shipping zone created.'));
});

export const updateShippingZone = asyncHandler(async (req, res) => {
    const zone = await VendorShippingZone.findOne({ _id: req.params.id, vendorId: req.user.id });
    if (!zone) throw new ApiError(404, 'Shipping zone not found.');
    Object.assign(zone, await readZone({ ...zone.toObject(), ...req.body }, req.user.id, zone._id));
    await zone.save();
    invalidateVendorShippingCache(req.user.id);
    res.status(200).json(new ApiResponse(200, zone, 'Shipping zone updated.'));
});

export const deleteShippingZone = asyncHandler(async (req, res) => {
    const zone = await VendorShippingZone.findOneAndDelete({ _id: req.params.id, vendorId: req.user.id });
    if (!zone) throw new ApiError(404, 'Shipping zone not found.');
    await VendorShippingRate.deleteMany({ vendorId: req.user.id, zoneId: zone._id });
    invalidateVendorShippingCache(req.user.id);
    res.status(200).json(new ApiResponse(200, null, 'Shipping zone deleted.'));
});

/* ---------------- Rates ---------------- */

const readRate = async (body, vendorId, existing = null) => {
    const merged = { ...(existing || {}), ...body };
    const zoneId = String(merged.zoneId?._id || merged.zoneId || '').trim();
    if (!mongoose.Types.ObjectId.isValid(zoneId)) throw new ApiError(400, 'Choose a zone.');
    const zone = await VendorShippingZone.findOne({ _id: zoneId, vendorId }).lean();
    if (!zone) throw new ApiError(404, 'Shipping zone not found.');

    const method = METHODS.includes(merged.method) ? merged.method : 'standard';
    if (method === 'same_day' && zone.type !== 'local' && zone.type !== 'pincodes') {
        throw new ApiError(400, 'Same-day delivery can only be added to a Local or PIN-code zone.');
    }
    const clash = await VendorShippingRate.findOne({
        vendorId, zoneId, method, ...(existing?._id ? { _id: { $ne: existing._id } } : {}),
    }).lean();
    if (clash) throw new ApiError(409, `This zone already has a ${METHOD_LABEL[method]} rate. Edit that one instead.`);

    const transitDaysMin = optionalInt(merged.transitDaysMin, 'Fastest delivery days', 30);
    const transitDaysMax = optionalInt(merged.transitDaysMax, 'Slowest delivery days', 30);
    if (transitDaysMin !== undefined && transitDaysMax !== undefined && transitDaysMax < transitDaysMin) {
        throw new ApiError(400, 'Slowest delivery days cannot be less than fastest.');
    }

    // Live Shiprocket prices only apply to Shiprocket sellers; the fixed charge is their fallback.
    const vendor = await Vendor.findById(vendorId).select('deliveryMode').lean();
    const useLiveRate = Boolean(merged.useLiveRate) && vendor?.deliveryMode !== 'manual';
    const rate = money(merged.rate ?? 0, 'Rate');
    if (useLiveRate && rate <= 0) {
        throw new ApiError(400, 'Enter a fallback charge. It is used when Shiprocket does not answer, so delivery is never free by mistake.');
    }
    return {
        zoneId,
        method,
        name: `${METHOD_LABEL[method]} delivery`,
        rate,
        baseWeightGrams: Math.max(1, money(merged.baseWeightGrams ?? 500, 'Included weight', { max: 100000 })),
        extraPerStep: money(merged.extraPerStep ?? 0, 'Extra charge per step'),
        stepGrams: Math.max(1, money(merged.stepGrams ?? 500, 'Weight step', { max: 100000 })),
        freeShippingThreshold: money(merged.freeShippingThreshold ?? 0, 'Free delivery amount', { max: 10000000 }),
        transitDaysMin,
        transitDaysMax: transitDaysMax ?? transitDaysMin,
        useLiveRate,
        liveRateMarkup: money(merged.liveRateMarkup ?? 0, 'Markup'),
    };
};

const withZoneName = (doc) => {
    const r = doc.toObject ? doc.toObject() : doc;
    return { ...r, zoneName: r.zoneId?.name || '', zoneId: r.zoneId?._id || r.zoneId };
};

export const getShippingRates = asyncHandler(async (req, res) => {
    const rates = await VendorShippingRate.find({ vendorId: req.user.id }).populate('zoneId', 'name').sort({ createdAt: 1 });
    res.status(200).json(new ApiResponse(200, rates.map(withZoneName), 'Shipping rates fetched.'));
});

export const createShippingRate = asyncHandler(async (req, res) => {
    const data = await readRate(req.body, req.user.id);
    const rate = await VendorShippingRate.create({ vendorId: req.user.id, ...data });
    await rate.populate('zoneId', 'name');
    invalidateVendorShippingCache(req.user.id);
    res.status(201).json(new ApiResponse(201, withZoneName(rate), 'Shipping rate created.'));
});

export const updateShippingRate = asyncHandler(async (req, res) => {
    const rate = await VendorShippingRate.findOne({ _id: req.params.id, vendorId: req.user.id });
    if (!rate) throw new ApiError(404, 'Shipping rate not found.');
    Object.assign(rate, await readRate(req.body, req.user.id, rate.toObject()));
    await rate.save();
    await rate.populate('zoneId', 'name');
    invalidateVendorShippingCache(req.user.id);
    res.status(200).json(new ApiResponse(200, withZoneName(rate), 'Shipping rate updated.'));
});

export const deleteShippingRate = asyncHandler(async (req, res) => {
    const rate = await VendorShippingRate.findOneAndDelete({ _id: req.params.id, vendorId: req.user.id });
    if (!rate) throw new ApiError(404, 'Shipping rate not found.');
    invalidateVendorShippingCache(req.user.id);
    res.status(200).json(new ApiResponse(200, null, 'Shipping rate deleted.'));
});

/* ---------------- Delivery settings (handling, holidays, blocked PINs, COD) ---------------- */

const todayKey = () => new Date().toISOString().slice(0, 10);

export const getDeliverySettings = asyncHandler(async (req, res) => {
    const [vendor, pickup, storeSettings] = await Promise.all([
        Vendor.findById(req.user.id).select(VENDOR_SHIPPING_FIELDS).lean(),
        // Same pickup address the delivery charges use (default active pickup location first).
        PickupLocation.findOne({ vendorId: req.user.id, isActive: { $ne: false } }).sort({ isDefault: -1, createdAt: 1 }).select('name zipCode city state').lean(),
        getSettings(),
    ]);
    if (!vendor) throw new ApiError(404, 'Seller not found.');
    const pickupPincode = pickup?.zipCode || vendor.address?.zipCode || '';
    const pickupArea = lookupPincode(pickupPincode);
    res.status(200).json(new ApiResponse(200, {
        shippingEnabled: vendor.shippingEnabled !== false,
        deliveryMode: vendor.deliveryMode === 'manual' ? 'manual' : 'shiprocket',
        defaultShippingRate: vendor.defaultShippingRate ?? null,
        freeShippingThreshold: vendor.freeShippingThreshold ?? null,
        handlingTime: vendor.handlingTime ?? 1,
        blockedPincodes: vendor.shippingRules?.blockedPincodes || [],
        holidays: (vendor.shippingRules?.holidays || []).map((d) => new Date(d).toISOString().slice(0, 10)).filter((d) => d >= todayKey()),
        offerExpress: vendor.shippingRules?.offerExpress !== false,
        codCharge: vendor.shippingRules?.codCharge ?? null,
        codMaxOrderValue: vendor.shippingRules?.codMaxOrderValue ?? null,
        codBlockedPincodes: vendor.shippingRules?.codBlockedPincodes || [],
        pickupPincode,
        pickupSource: pickup?.zipCode ? 'pickup_location' : (vendor.address?.zipCode ? 'store_address' : ''),
        pickupName: pickup?.zipCode ? pickup.name : '',
        pickupState: pickupArea?.state || pickup?.state || vendor.address?.state || '',
        states: INDIAN_STATES,
        // 'live' = the store prices delivery from Shiprocket; the seller's zones and charges don't apply.
        pricingMode: storeSettings.shipping?.pricingMode === 'seller' ? 'seller' : 'live',
    }, 'Delivery settings fetched.'));
});

export const updateDeliverySettings = asyncHandler(async (req, res) => {
    const b = req.body || {};
    const blank = (v) => v === undefined || v === null || v === '';
    const holidays = (Array.isArray(b.holidays) ? b.holidays : [])
        .map((d) => new Date(d))
        .filter((d) => !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) >= todayKey()) // past holidays are dropped
        .slice(0, 100);
    const update = {
        shippingEnabled: b.shippingEnabled !== false,
        ...(b.deliveryMode && ['shiprocket', 'manual'].includes(b.deliveryMode) ? { deliveryMode: b.deliveryMode } : {}),
        handlingTime: optionalInt(b.handlingTime, 'Packing days', 30) ?? 1,
        'shippingRules.blockedPincodes': parsePincodeList(b.blockedPincodes).slice(0, 2000),
        'shippingRules.codBlockedPincodes': parsePincodeList(b.codBlockedPincodes).slice(0, 2000),
        'shippingRules.holidays': holidays,
        'shippingRules.offerExpress': b.offerExpress !== false,
    };
    const unset = {};
    const setOrUnset = (path, value, label, max) => {
        if (blank(value)) unset[path] = 1;
        else update[path] = money(value, label, { max });
    };
    setOrUnset('defaultShippingRate', b.defaultShippingRate, 'Default delivery charge', 100000);
    setOrUnset('freeShippingThreshold', b.freeShippingThreshold, 'Free delivery amount', 10000000);
    setOrUnset('shippingRules.codCharge', b.codCharge, 'Cash on delivery fee', 10000);
    setOrUnset('shippingRules.codMaxOrderValue', b.codMaxOrderValue, 'Cash on delivery limit', 10000000);

    await Vendor.updateOne({ _id: req.user.id }, { $set: update, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { runValidators: true });
    invalidateVendorShippingCache(req.user.id);
    res.status(200).json(new ApiResponse(200, null, 'Delivery settings saved.'));
});

/* ---------------- Preview: what a customer at this PIN would pay ---------------- */

export const previewShipping = asyncHandler(async (req, res) => {
    const pincode = String(req.query.pincode || '').replace(/\D/g, '');
    if (!lookupPincode(pincode)) throw new ApiError(400, 'Enter a valid 6-digit PIN code.');
    const subtotal = money(req.query.subtotal ?? 500, 'Order value', { max: 10000000 });
    const grams = money(req.query.weightGrams ?? 500, 'Weight', { max: 1000000 });
    const paymentMethod = req.query.paymentMethod === 'cod' ? 'cod' : 'online';
    const vendor = await Vendor.findById(req.user.id).select(VENDOR_SHIPPING_FIELDS).lean();
    const methods = ['standard', 'express', 'same_day'];
    const quotes = await Promise.all(
        methods.map((method) =>
            quoteShipping({
                groups: [{ vendorId: req.user.id, vendor, subtotal, items: [{ product: { weightGrams: grams }, quantity: 1 }] }],
                address: { zipCode: pincode },
                method,
                paymentMethod,
            })
        )
    );
    const results = {};
    methods.forEach((method, idx) => {
        const v = Object.values(quotes[idx].byVendor)[0];
        if (v.method === method || !v.deliverable) results[method] = v;
    });
    // Not deliverable at all (blocked PIN, no zone): one message instead of one per delivery type.
    const all = Object.values(results);
    const notDeliverable = all.length > 0 && all.every((v) => !v.deliverable) ? all[0].reason : '';
    res.status(200).json(new ApiResponse(200, {
        pincode, area: lookupPincode(pincode), paymentMethod, notDeliverable, results: notDeliverable ? {} : results,
    }, 'Preview ready.'));
});
