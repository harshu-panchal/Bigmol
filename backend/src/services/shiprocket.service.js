/**
 * Thin Shiprocket API client.
 *
 * Without SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD (and outside production) it runs in
 * test mode: shipments get a fake AWB and the tracking job walks them to "Delivered",
 * so the whole flow can be tried before the account is connected.
 */
import ApiError from '../utils/ApiError.js';

const BASE_URL = 'https://apiv2.shiprocket.in/v1/external';
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000; // tokens live 10 days

const hasCredentials = () => Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);
const isProduction = () => String(process.env.NODE_ENV || '').toLowerCase() === 'production';

export const isMockMode = () => !hasCredentials() && !isProduction();
export const providerName = () => (isMockMode() ? 'mock' : 'shiprocket');

let cachedToken = null;
let tokenExpiresAt = 0;

const SHIPROCKET_TIMEOUT_MS = 15_000;

const login = async () => {
    const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: process.env.SHIPROCKET_EMAIL, password: process.env.SHIPROCKET_PASSWORD }),
        signal: AbortSignal.timeout(SHIPROCKET_TIMEOUT_MS),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.token) throw new ApiError(502, `Shiprocket login failed: ${body.message || res.status}`);
    cachedToken = body.token;
    tokenExpiresAt = Date.now() + TOKEN_TTL_MS;
    return cachedToken;
};

const describeError = (body, status) => {
    if (body?.errors && typeof body.errors === 'object') {
        return Object.values(body.errors).flat().join(' ');
    }
    return body?.message || `HTTP ${status}`;
};

const request = async (method, path, payload, { retry = true } = {}) => {
    if (!hasCredentials()) {
        throw new ApiError(503, 'Shiprocket is not connected. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to the backend .env.');
    }
    const token = cachedToken && Date.now() < tokenExpiresAt ? cachedToken : await login();
    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(SHIPROCKET_TIMEOUT_MS),
    });
    if (res.status === 401 && retry) {
        cachedToken = null;
        return request(method, path, payload, { retry: false });
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(502, `Shiprocket: ${describeError(body, res.status)}`);
    return body;
};

/* ---------------- Real API ---------------- */

/** Registers a pickup address. Shiprocket rejects duplicates, which we treat as success. */
const addPickupLocation = async (loc) => {
    try {
        await request('POST', '/settings/company/addpickup', loc);
    } catch (err) {
        if (!/already exists/i.test(err.message)) throw err;
    }
};

const assignAndScheduleAwb = async (shipmentId, extraAssign = {}) => {
    const awbRes = await request('POST', '/courier/assign/awb', { shipment_id: shipmentId, ...extraAssign });
    const awbData = awbRes?.response?.data || {};
    if (!awbData.awb_code) {
        throw new ApiError(502, `Shiprocket could not assign a courier: ${awbRes?.message || awbData?.awb_assign_error || 'no courier serves this route'}`);
    }

    let pickupScheduledAt;
    let labelUrl;
    try {
        const p = await request('POST', '/courier/generate/pickup', { shipment_id: [shipmentId] });
        const date = p?.response?.pickup_scheduled_date;
        pickupScheduledAt = date ? new Date(date) : undefined;
    } catch (err) {
        console.warn(`[shiprocket] pickup scheduling failed for ${shipmentId}: ${err.message}`);
    }
    try {
        const l = await request('POST', '/courier/generate/label', { shipment_id: [shipmentId] });
        labelUrl = l?.label_url;
    } catch (err) {
        console.warn(`[shiprocket] label failed for ${shipmentId}: ${err.message}`);
    }

    return { awbData, pickupScheduledAt, labelUrl };
};

const createShipment = async ({ pickup, order, pkg }) => {
    await addPickupLocation(pickup);
    const created = await request('POST', '/orders/create/adhoc', { ...order, pickup_location: pickup.pickup_location, ...pkg });
    const shipmentId = created.shipment_id;
    if (!shipmentId) throw new ApiError(502, `Shiprocket did not create a shipment: ${created.message || 'unknown error'}`);

    const { awbData, pickupScheduledAt, labelUrl } = await assignAndScheduleAwb(shipmentId);

    return {
        providerOrderId: String(created.order_id || ''),
        shipmentId: String(shipmentId),
        awb: String(awbData.awb_code),
        courierName: awbData.courier_name,
        labelUrl,
        trackingUrl: `https://shiprocket.co/tracking/${awbData.awb_code}`,
        pickupScheduledAt,
        courierCharge: Number(awbData.freight_charges ?? awbData.rate) || undefined,
    };
};

const createReturnShipment = async ({ pickup, returnOrder, pkg }) => {
    await addPickupLocation(pickup);
    const created = await request('POST', '/orders/create/return', { ...returnOrder, ...pkg });
    const shipmentId = created.shipment_id;
    if (!shipmentId) throw new ApiError(502, `Shiprocket did not create a return shipment: ${created.message || 'unknown error'}`);

    const { awbData, pickupScheduledAt, labelUrl } = await assignAndScheduleAwb(shipmentId, { is_return: 1 });

    return {
        providerOrderId: String(created.order_id || ''),
        shipmentId: String(shipmentId),
        awb: String(awbData.awb_code),
        courierName: awbData.courier_name,
        labelUrl,
        trackingUrl: `https://shiprocket.co/tracking/${awbData.awb_code}`,
        pickupScheduledAt,
        courierCharge: Number(awbData.freight_charges ?? awbData.rate) || undefined,
    };
};

/** Cheapest courier for a route: { rate, etdDays, courierName } or null when no courier serves it. */
const checkServiceability = async ({ pickupPincode, deliveryPincode, weightKg, cod }) => {
    const qs = new URLSearchParams({
        pickup_postcode: String(pickupPincode),
        delivery_postcode: String(deliveryPincode),
        weight: String(Math.max(0.1, Number(weightKg) || 0.5)),
        cod: cod ? '1' : '0',
    });
    const body = await request('GET', `/courier/serviceability/?${qs}`);
    const couriers = body?.data?.available_courier_companies || [];
    if (!couriers.length) return null;
    const best = couriers
        .map((c) => ({ rate: Number(c.rate ?? c.freight_charge), etdDays: Number(c.estimated_delivery_days) || null, courierName: c.courier_name }))
        .filter((c) => Number.isFinite(c.rate))
        .sort((a, b) => a.rate - b.rate)[0];
    return best || null;
};

/** Normalised tracking: { currentStatus, location, etd, events[] } */
const trackAwb = async (awb) => {
    const body = await request('GET', `/courier/track/awb/${encodeURIComponent(awb)}`);
    const data = body?.tracking_data || {};
    const activities = Array.isArray(data.shipment_track_activities) ? data.shipment_track_activities : [];
    const track = Array.isArray(data.shipment_track) ? data.shipment_track[0] || {} : {};
    return {
        currentStatus: track.current_status || activities[0]?.['sr-status-label'] || activities[0]?.activity,
        location: activities[0]?.location,
        etd: data.etd || track.edd,
        events: activities.map((a) => ({
            status: a['sr-status-label'] || a.status,
            activity: a.activity,
            location: a.location,
            at: a.date ? new Date(a.date) : undefined,
        })),
    };
};

const cancelShipment = (providerOrderId) => request('POST', '/orders/cancel', { ids: [Number(providerOrderId) || providerOrderId] });

/* ---------------- Test mode ---------------- */

// Each sync moves a test shipment one step along this route.
export const MOCK_STEPS = [
    { status: 'Picked Up', activity: 'Shipment picked up from seller', location: 'Seller warehouse' },
    { status: 'In Transit', activity: 'Shipment arrived at origin hub', location: 'Origin hub' },
    { status: 'In Transit', activity: 'Shipment reached destination hub', location: 'Destination hub' },
    { status: 'Out For Delivery', activity: 'Out for delivery with courier executive', location: 'Local delivery centre' },
    { status: 'Delivered', activity: 'Shipment delivered', location: 'Customer address' },
];

export const MOCK_RETURN_STEPS = [
    { status: 'Picked Up', activity: 'Return parcel picked up from customer', location: 'Customer address' },
    { status: 'In Transit', activity: 'Return parcel in transit to seller city', location: 'Origin hub' },
    { status: 'Out For Delivery', activity: 'Out for delivery to seller warehouse', location: 'Destination hub' },
    { status: 'Delivered', activity: 'Return delivered to seller warehouse', location: 'Seller warehouse' },
];

// Test-mode courier price: ₹40 for the first 500 g, ₹30 per extra 500 g.
const mockRate = (weightKg) => 40 + 30 * Math.max(0, Math.ceil((Math.max(0.1, Number(weightKg) || 0.5) - 0.5) / 0.5));

const mockServiceability = async ({ pickupPincode, deliveryPincode, weightKg }) => {
    const sameArea = String(pickupPincode).slice(0, 3) === String(deliveryPincode).slice(0, 3);
    return { rate: mockRate(weightKg), etdDays: sameArea ? 2 : 5, courierName: 'Test Courier' };
};

const mockCreateShipment = async ({ order, pkg, isReturn = false }) => {
    const awb = `${isReturn ? 'RET' : 'TEST'}${Date.now()}${Math.floor(Math.random() * 90 + 10)}`;
    const prefix = isReturn ? 'MOCK-RET-' : 'MOCK-';
    return {
        providerOrderId: `${prefix}${order.order_id}`,
        shipmentId: `MOCK-${awb}`,
        awb,
        courierName: 'Test Courier (no Shiprocket keys yet)',
        labelUrl: undefined,
        trackingUrl: undefined,
        pickupScheduledAt: new Date(),
        courierCharge: mockRate(pkg?.weight),
    };
};

// Events are kept newest first, like Shiprocket returns them.
const mockTrackAwb = async (_awb, shipment) => {
    const existing = (shipment?.events || []).map((e) => (typeof e.toObject === 'function' ? e.toObject() : e));
    const steps = String(shipment?.providerOrderId || '').startsWith('MOCK-RET-') ? MOCK_RETURN_STEPS : MOCK_STEPS;
    const next = steps[existing.length];
    const events = next ? [{ ...next, at: new Date() }, ...existing] : existing;
    return {
        currentStatus: events[0]?.status || shipment?.currentStatus || 'Pickup scheduled',
        location: events[0]?.location || shipment?.currentLocation,
        etd: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        events,
    };
};

export const shiprocket = {
    createShipment: (args) => (isMockMode() ? mockCreateShipment(args) : createShipment(args)),
    createReturnShipment: ({ pickup, returnOrder, pkg }) =>
        isMockMode() ? mockCreateShipment({ order: returnOrder, pkg, isReturn: true }) : createReturnShipment({ pickup, returnOrder, pkg }),
    trackAwb: (awb, shipment) => (shipment?.provider === 'mock' ? mockTrackAwb(awb, shipment) : trackAwb(awb)),
    checkServiceability: (args) => (isMockMode() ? mockServiceability(args) : checkServiceability(args)),
    cancelShipment: (shipment) => (shipment?.provider === 'mock' ? Promise.resolve() : cancelShipment(shipment.providerOrderId)),
};
