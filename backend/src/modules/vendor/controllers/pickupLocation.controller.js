import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import PickupLocation from '../../../models/PickupLocation.model.js';
import Vendor from '../../../models/Vendor.model.js';
import { INDIAN_STATES, lookupPincode, normalizeState } from '../../../services/pincode.service.js';
import { invalidateVendorShippingCache } from '../../../services/vendorShipping.service.js';

// The default active address is where couriers collect parcels, and the origin for
// Local / Same-state delivery zones on the Delivery Charges page.

const FIELDS = ['name', 'address', 'city', 'state', 'zipCode', 'phone', 'email', 'isActive', 'isDefault'];
const ADDRESS_FIELDS = ['address', 'city', 'state', 'zipCode', 'phone'];

const pick = (body = {}) => Object.fromEntries(FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));

/** Cleans and checks one location. Returns { data, warning }. */
const clean = (raw) => {
    const data = {
        name: String(raw.name || '').trim(),
        address: String(raw.address || '').trim(),
        city: String(raw.city || '').trim(),
        state: String(raw.state || '').trim(),
        zipCode: String(raw.zipCode || '').replace(/\D/g, ''),
        country: 'India', // couriers here ship within India only
        email: String(raw.email || '').trim().toLowerCase(),
        isActive: raw.isActive !== false,
        isDefault: Boolean(raw.isDefault),
    };
    if (!data.name) throw new ApiError(400, 'Location name is required.');
    if (data.name.length > 60) throw new ApiError(400, 'Location name is too long (max 60 characters).');
    if (data.address.length < 10) throw new ApiError(400, 'Address must be at least 10 characters (include house / shop number and street).');
    if (data.address.length > 200) throw new ApiError(400, 'Address is too long (max 200 characters).');
    if (!data.city) throw new ApiError(400, 'City is required.');

    const pin = lookupPincode(data.zipCode);
    if (!pin) throw new ApiError(400, 'Enter a valid 6-digit PIN code.');

    const knownState = INDIAN_STATES.find((s) => normalizeState(s) === normalizeState(data.state));
    if (!knownState) throw new ApiError(400, 'Choose the state from the list.');
    data.state = knownState;

    // Customers' phone numbers aren't involved; this is the seller's pickup contact for the courier.
    let phone = String(raw.phone || '').replace(/\D/g, '');
    if (phone.length === 12 && phone.startsWith('91')) phone = phone.slice(2);
    if (phone.length === 11 && phone.startsWith('0')) phone = phone.slice(1);
    if (!/^[6-9]\d{9}$/.test(phone)) throw new ApiError(400, 'Enter a valid 10-digit mobile number for courier pickup.');
    data.phone = phone;

    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) throw new ApiError(400, 'Enter a valid email or leave it empty.');

    // PIN prefixes follow states closely but not perfectly near borders, so this only warns.
    const warning = pin.state && normalizeState(pin.state) !== normalizeState(knownState) && pin.state !== 'North East'
        ? `PIN ${data.zipCode} usually belongs to ${pin.state}, not ${knownState}. Please double-check.`
        : '';
    return { data, warning };
};

const ensureUniqueName = async (vendorId, name, exceptId) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const clash = await PickupLocation.findOne({
        vendorId,
        name: new RegExp(`^${escaped}$`, 'i'),
        ...(exceptId ? { _id: { $ne: exceptId } } : {}),
    }).lean();
    if (clash) throw new ApiError(409, `You already have a location called "${clash.name}".`);
};

/**
 * Exactly one default among active locations (none if nothing is active).
 * The default location is also the seller's store address: its city is shown on the store page,
 * and it is the fallback pickup address. Settings no longer has a separate address form.
 * With no active location the last address is kept.
 */
const settleDefault = async (vendorId, preferId = null) => {
    const active = await PickupLocation.find({ vendorId, isActive: { $ne: false } }).sort({ isDefault: -1, createdAt: 1 }).lean();
    const keep = active.find((l) => String(l._id) === String(preferId)) || active[0];
    await PickupLocation.updateMany({ vendorId, ...(keep ? { _id: { $ne: keep._id } } : {}) }, { $set: { isDefault: false } });
    if (keep && !keep.isDefault) await PickupLocation.updateOne({ _id: keep._id }, { $set: { isDefault: true } });
    if (keep) {
        await Vendor.updateOne({ _id: vendorId }, {
            $set: { address: { street: keep.address, city: keep.city, state: keep.state, zipCode: keep.zipCode, country: keep.country || 'India' } },
        });
    }
    invalidateVendorShippingCache(vendorId);
};

const list = (vendorId) => PickupLocation.find({ vendorId }).sort({ isDefault: -1, createdAt: 1 });

// GET /api/vendor/pickup-locations
export const listPickupLocations = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await list(req.user.id), 'Pickup locations fetched.'));
});

// POST /api/vendor/pickup-locations
export const createPickupLocation = asyncHandler(async (req, res) => {
    const { data, warning } = clean(pick(req.body));
    await ensureUniqueName(req.user.id, data.name);
    if ((await PickupLocation.countDocuments({ vendorId: req.user.id })) >= 20) {
        throw new ApiError(400, 'You can have up to 20 pickup locations.');
    }
    const loc = await PickupLocation.create({ ...data, vendorId: req.user.id, isDefault: false });
    await settleDefault(req.user.id, data.isDefault && data.isActive ? loc._id : null);
    const saved = await PickupLocation.findById(loc._id);
    res.status(201).json(new ApiResponse(201, { location: saved, warning }, 'Pickup location added.'));
});

// PUT /api/vendor/pickup-locations/:id
export const updatePickupLocation = asyncHandler(async (req, res) => {
    const loc = await PickupLocation.findOne({ _id: req.params.id, vendorId: req.user.id });
    if (!loc) throw new ApiError(404, 'Pickup location not found.');
    const { data, warning } = clean({ ...loc.toObject(), ...pick(req.body) });
    await ensureUniqueName(req.user.id, data.name, loc._id);

    if (loc.isDefault && !data.isDefault && data.isActive) {
        const otherActive = await PickupLocation.countDocuments({ vendorId: req.user.id, _id: { $ne: loc._id }, isActive: { $ne: false } });
        if (otherActive) throw new ApiError(400, 'To change the default, set another location as default instead.');
        data.isDefault = true; // the only active location stays the default
    }

    // Shiprocket addresses can't be edited via API: a changed address registers under a new name.
    if (ADDRESS_FIELDS.some((k) => String(data[k] ?? '') !== String(loc[k] ?? ''))) loc.shiprocketName = undefined;
    const wantsDefault = data.isDefault && data.isActive;
    Object.assign(loc, { ...data, isDefault: loc.isDefault && data.isActive });
    await loc.save();
    await settleDefault(req.user.id, wantsDefault ? loc._id : null);
    res.status(200).json(new ApiResponse(200, { location: await PickupLocation.findById(loc._id), warning }, 'Pickup location updated.'));
});

// PATCH /api/vendor/pickup-locations/:id/default
export const setDefaultPickupLocation = asyncHandler(async (req, res) => {
    const loc = await PickupLocation.findOne({ _id: req.params.id, vendorId: req.user.id });
    if (!loc) throw new ApiError(404, 'Pickup location not found.');
    if (loc.isActive === false) throw new ApiError(400, 'Turn this location on before making it the default.');
    await settleDefault(req.user.id, loc._id);
    res.status(200).json(new ApiResponse(200, await list(req.user.id), 'Default pickup location changed.'));
});

// DELETE /api/vendor/pickup-locations/:id
export const deletePickupLocation = asyncHandler(async (req, res) => {
    const loc = await PickupLocation.findOneAndDelete({ _id: req.params.id, vendorId: req.user.id });
    if (!loc) throw new ApiError(404, 'Pickup location not found.');
    await settleDefault(req.user.id);
    res.status(200).json(new ApiResponse(200, null, 'Pickup location deleted.'));
});
