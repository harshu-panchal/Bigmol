/**
 * Courier shipments (Shiprocket): booking a seller's parcel and turning courier
 * tracking updates into order progress + notifications for customer, seller and admin.
 */
import crypto from 'crypto';
import Order from '../models/Order.model.js';
import ReturnRequest from '../models/ReturnRequest.model.js';
import Vendor from '../models/Vendor.model.js';
import Admin from '../models/Admin.model.js';
import PickupLocation from '../models/PickupLocation.model.js';
import ApiError from '../utils/ApiError.js';
import { createNotification } from './notification.service.js';
import { shiprocket, providerName, isMockMode } from './shiprocket.service.js';
import {
    applyShipmentProgress,
    computeVendorCodAmounts,
    deriveOrderStatus,
    isAwaitingPayment,
    isCodOrder,
    recordHistory,
    vendorGroupValue,
} from './orderLifecycle.service.js';
import { emitOrderRealtime, emitReturnRealtime } from './realtime.service.js';

const ACTIVE = ['booked', 'in_transit', 'out_for_delivery'];
const RANK = { booked: 0, in_transit: 1, out_for_delivery: 2, delivered: 3, rto: 4, failed: 4, cancelled: 4 };
const LABELS = {
    booked: 'Ready for courier pickup',
    in_transit: 'In transit',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    rto: 'Returning to seller',
    cancelled: 'Courier booking cancelled',
    failed: 'Shipment lost or damaged',
};

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const digits10 = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
const pad = (n) => String(n).padStart(2, '0');
const srDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Courier wording → our shipment status. */
export const classifyCourierStatus = (label) => {
    const s = String(label || '').toUpperCase();
    if (!s) return null;
    if (s.includes('RTO')) return 'rto';
    if (s.includes('UNDELIVERED')) return 'in_transit'; // failed attempt, courier still has it
    if (s.includes('DELIVERED')) return 'delivered';
    if (s.includes('CANCEL')) return 'cancelled';
    if (s.includes('LOST') || s.includes('DAMAGED') || s.includes('DESTROYED')) return 'failed';
    if (s.includes('OUT FOR DELIVERY')) return 'out_for_delivery';
    if (/PICKED UP|IN TRANSIT|SHIPPED|REACHED|DELAYED|MISROUTED|DESTINATION|HUB/.test(s)) return 'in_transit';
    return 'booked'; // pickup scheduled, out for pickup, pickup exception…
};

const findGroup = (order, vendorId) => (order.vendorItems || []).find((g) => String(g.vendorId) === String(vendorId));

/* ---------------- Booking ---------------- */

const validatePackage = (pkg = {}) => {
    const out = {
        weight: Number(pkg.weight),
        length: Number(pkg.length),
        breadth: Number(pkg.breadth),
        height: Number(pkg.height),
    };
    if (!(out.weight > 0 && out.weight <= 100)) throw new ApiError(400, 'Package weight must be between 0.01 and 100 kg.');
    for (const k of ['length', 'breadth', 'height']) {
        if (!(out[k] >= 0.5 && out[k] <= 300)) throw new ApiError(400, `Package ${k} must be between 0.5 and 300 cm.`);
    }
    return out;
};

const resolvePickup = async (vendor) => {
    const active = { vendorId: vendor._id, isActive: { $ne: false } };
    const loc = (await PickupLocation.findOne({ ...active, isDefault: true }))
        || (await PickupLocation.findOne(active).sort({ createdAt: 1 }));
    const address = loc
        ? { address: loc.address, city: loc.city, state: loc.state, zipCode: loc.zipCode, phone: loc.phone }
        : { address: vendor.address?.street, city: vendor.address?.city, state: vendor.address?.state, zipCode: vendor.address?.zipCode };
    if (!address.address || !address.city || !address.state || !address.zipCode) {
        throw new ApiError(400, 'Add your pickup address (Pickup Locations) before shipping, so the courier knows where to collect from.');
    }
    // A new name per registered address version (Shiprocket addresses can't be edited by API).
    const nickname = loc
        ? loc.shiprocketName || `BM-${String(vendor._id).slice(-6)}-${Date.now().toString(36)}`
        // Profile address: the name follows the address, so an edited profile address registers again.
        : `BM-${String(vendor._id).slice(-6)}-${crypto.createHash('md5')
            .update([address.address, address.city, address.state, address.zipCode, vendor.phone].join('|'))
            .digest('hex').slice(0, 8)}`;
    return {
        loc,
        nickname,
        payload: {
            pickup_location: nickname,
            name: vendor.storeName || vendor.name,
            email: vendor.email,
            phone: digits10(address.phone || vendor.phone),
            address: address.address,
            address_2: '',
            city: address.city,
            state: address.state,
            country: 'India',
            pin_code: String(address.zipCode),
        },
    };
};

/** What the courier should collect (COD) or declare (prepaid) for this seller's part. */
const groupAmount = (order, group) => {
    if ((order.vendorItems || []).length <= 1) return round2(order.total || group.subtotal);
    if (isCodOrder(order)) {
        const cod = computeVendorCodAmounts(order).get(String(group.vendorId));
        if (cod != null) return round2(cod);
    }
    return round2(vendorGroupValue(order, group));
};

/**
 * Seller is packed: book the courier, get an AWB and schedule pickup.
 */
export const bookShipment = async (order, vendorId, pkgInput, { actorId } = {}) => {
    const group = findGroup(order, vendorId);
    if (!group) throw new ApiError(404, 'This order has no items from your store.');
    if (isAwaitingPayment(order)) throw new ApiError(409, 'This order is still waiting for online payment.');
    const canRebookAfterFailure = group.status === 'shipped' && ['rto', 'failed', 'cancelled'].includes(group.shipment?.status);
    if (group.status === 'pending') throw new ApiError(409, 'Accept the order before shipping it.');
    if (group.status !== 'processing' && !canRebookAfterFailure) throw new ApiError(409, `Your part of this order is already ${group.status}.`);
    if (order.deliveryBoyId || group.deliveryBoyId || group.deliveryMethod === 'manual') {
        throw new ApiError(409, 'A delivery partner or manual delivery is already assigned to this order.');
    }
    if (group.shipment && !['cancelled', 'failed', 'rto'].includes(group.shipment.status)) {
        throw new ApiError(409, `Already booked with ${group.shipment.courierName || 'the courier'} (AWB ${group.shipment.awb}).`);
    }

    const pkg = validatePackage(pkgInput);
    const vendor = await Vendor.findById(vendorId).select('name storeName email phone address');
    if (!vendor) throw new ApiError(404, 'Seller not found.');
    const pickup = await resolvePickup(vendor);

    const addr = order.shippingAddress || {};
    const [firstName, ...rest] = String(addr.name || order.guestInfo?.name || 'Customer').trim().split(/\s+/);
    const isCod = ['cod', 'cash'].includes(order.paymentMethod);
    const rebookSuffix = group.shipment ? `-${Date.now().toString(36)}` : '';

    const booked = await shiprocket.createShipment({
        pickup: pickup.payload,
        pkg,
        order: {
            order_id: `${order.orderId}-${String(vendorId).slice(-4)}${rebookSuffix}`,
            order_date: srDate(new Date(order.createdAt || Date.now())),
            billing_customer_name: firstName,
            billing_last_name: rest.join(' '),
            billing_address: addr.address,
            billing_city: addr.city,
            billing_pincode: String(addr.zipCode || ''),
            billing_state: addr.state,
            billing_country: addr.country || 'India',
            billing_email: addr.email || order.guestInfo?.email || vendor.email,
            billing_phone: digits10(addr.phone || order.guestInfo?.phone),
            shipping_is_billing: true,
            order_items: (group.items || []).map((it) => ({
                name: it.name,
                sku: String(it.variantKey || it.productId || it._id),
                units: Number(it.quantity || 1),
                selling_price: Number(it.price || 0),
            })),
            payment_method: isCod ? 'COD' : 'Prepaid',
            sub_total: groupAmount(order, group),
        },
    });

    if (pickup.loc && !pickup.loc.shiprocketName && !isMockMode()) {
        pickup.loc.shiprocketName = pickup.nickname;
        await pickup.loc.save();
    }

    group.deliveryMethod = 'shiprocket';
    if (canRebookAfterFailure) {
        group.status = 'processing';
        const prevOrderStatus = order.status;
        const derived = deriveOrderStatus(order.vendorItems, prevOrderStatus);
        if (derived !== prevOrderStatus) order.status = derived;
    }
    group.shipment = {
        provider: providerName(),
        ...booked,
        status: 'booked',
        currentStatus: 'Pickup scheduled',
        package: pkg,
        events: [],
        lastSyncedAt: new Date(),
    };
    if (!order.trackingNumber || canRebookAfterFailure) order.trackingNumber = booked.awb;
    recordHistory(order, {
        scope: 'shipment', vendorId, to: 'booked', role: 'vendor', actorId,
        note: `${booked.courierName || 'Courier'} · AWB ${booked.awb}`,
    });
    await order.save();
    emitOrderRealtime(order, { event: 'shipment_booked', vendorId });

    if (order.userId) {
        createNotification({
            recipientId: order.userId,
            recipientType: 'user',
            title: 'Your order is packed',
            message: `Order ${order.orderId} is packed and booked with ${booked.courierName || 'our courier partner'}. Tracking number: ${booked.awb}.`,
            type: 'order',
            data: { orderId: String(order.orderId), status: 'booked', awb: booked.awb },
        }).catch(() => {});
    }
    return order;
};

/* ---------------- Tracking ---------------- */

const notifyAdmins = async (title, message, data) => {
    const admins = await Admin.find({}).select('_id').lean();
    await Promise.allSettled(admins.map((a) => createNotification({ recipientId: a._id, recipientType: 'admin', title, message, type: 'order', data })));
};

const announce = (order, group, status) => {
    const s = group.shipment;
    const where = s.currentLocation ? ` (${s.currentLocation})` : '';
    const data = { orderId: String(order.orderId), status, awb: s.awb };
    const tasks = [];
    const customerText = {
        in_transit: `Order ${order.orderId} is on its way${where}.`,
        out_for_delivery: `Order ${order.orderId} is out for delivery today.`,
        delivered: `Order ${order.orderId} has been delivered.`,
    }[status];
    if (customerText && order.userId) {
        tasks.push(createNotification({ recipientId: order.userId, recipientType: 'user', title: LABELS[status], message: customerText, type: 'order', data }));
    }
    tasks.push(createNotification({
        recipientId: group.vendorId, recipientType: 'vendor', title: `Shipment ${LABELS[status].toLowerCase()}`,
        message: `Order ${order.orderId} (AWB ${s.awb}): ${s.currentStatus || LABELS[status]}${where}.`, type: 'order', data,
    }));
    if (['rto', 'failed', 'cancelled'].includes(status)) {
        tasks.push(notifyAdmins(`Shipment needs attention: ${LABELS[status]}`, `Order ${order.orderId} (AWB ${s.awb}) — ${s.currentStatus || LABELS[status]}.`, data));
    }
    return Promise.allSettled(tasks);
};

const TERMINAL = new Set(['delivered', 'rto', 'failed', 'cancelled']);

const applyTrackingUpdateToShipment = (s, tracking) => {
    const prev = s.status;
    let next = classifyCourierStatus(tracking.currentStatus) || prev;
    if (TERMINAL.has(prev)) {
        next = prev;
    } else if (RANK[next] !== undefined && RANK[prev] !== undefined && RANK[next] < RANK[prev]) {
        next = prev;
    }

    if (Array.isArray(tracking.events) && tracking.events.length) {
        s.events = tracking.events
            .filter((e) => e && (e.status || e.activity))
            .sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0))
            .slice(0, 100);
    }
    if (tracking.currentStatus) s.currentStatus = tracking.currentStatus;
    if (tracking.location) s.currentLocation = tracking.location;
    if (tracking.etd && !Number.isNaN(new Date(tracking.etd).getTime())) {
        s.estimatedDelivery = new Date(tracking.etd);
    }
    s.lastSyncedAt = new Date();
    s.status = next;
    return { prev, next, changed: next !== prev };
};

const parseWebhookTracking = (body, shipment) => {
    const scans = Array.isArray(body.scans) ? body.scans : [];
    const events = scans.map((sc) => ({
        status: sc['sr-status-label'] || sc.status,
        activity: sc.activity,
        location: sc.location,
        at: sc.date ? new Date(sc.date) : undefined,
    }));
    const latest = [...events].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0))[0];
    const currentStatus = body.current_status || body.shipment_status;
    if (!events.length && currentStatus) {
        events.push(...(shipment.events || []).map((e) => (typeof e.toObject === 'function' ? e.toObject() : e)));
        const ts = new Date(body.current_timestamp);
        events.unshift({ status: currentStatus, at: Number.isNaN(ts.getTime()) ? new Date() : ts });
    }
    return { currentStatus, location: latest?.location, etd: body.etd, events };
};

/**
 * Apply a courier update to one seller's shipment. Mutates and saves the order.
 * tracking: { currentStatus, location, etd, events[] (newest first) }
 */
export const applyTracking = async (order, vendorId, tracking) => {
    const group = findGroup(order, vendorId);
    const s = group?.shipment;
    if (!s) return false;

    const { prev, next, changed } = applyTrackingUpdateToShipment(s, tracking);
    if (s.estimatedDelivery) order.estimatedDelivery = s.estimatedDelivery;

    if (changed) {
        recordHistory(order, {
            scope: 'shipment', vendorId, from: prev, to: next, role: 'system',
            note: [s.currentStatus, s.currentLocation].filter(Boolean).join(' · '),
        });
        if (['in_transit', 'out_for_delivery'].includes(next)) applyShipmentProgress(order, vendorId, 'shipped', { note: `Picked up by ${s.courierName || 'courier'}` });
        if (next === 'delivered') applyShipmentProgress(order, vendorId, 'delivered', { note: `Delivered by ${s.courierName || 'courier'}` });
    }
    await order.save();
    if (changed) {
        emitOrderRealtime(order, { event: 'shipment_updated', vendorId });
        announce(order, findGroup(order, vendorId), next).catch(() => {});
    }
    return changed;
};

/**
 * Book a Shiprocket reverse pickup for an approved return request:
 * courier collects from Customer shippingAddress and delivers back to Seller's PickupLocation.
 */
export const bookReturnShipment = async (returnRequest, vendorId, pkgInput) => {
    if (String(returnRequest.vendorId?._id || returnRequest.vendorId) !== String(vendorId)) {
        throw new ApiError(404, 'Return request not found.');
    }
    const status = String(returnRequest.status || '');
    if (status === 'pending') throw new ApiError(409, 'Approve this return request before booking a reverse pickup.');
    if (!['approved', 'pickup_assigned'].includes(status)) {
        throw new ApiError(409, `Cannot book courier pickup while return status is ${status}.`);
    }
    if (returnRequest.deliveryBoyId || returnRequest.pickupMethod === 'manual') {
        throw new ApiError(409, 'A manual delivery boy is already assigned to this return pickup.');
    }
    if (returnRequest.shipment && !['cancelled', 'failed'].includes(returnRequest.shipment.status)) {
        throw new ApiError(409, `Return courier already booked (AWB ${returnRequest.shipment.awb}).`);
    }

    const pkg = validatePackage(pkgInput);
    const [vendor, order] = await Promise.all([
        Vendor.findById(vendorId).select('name storeName email phone address'),
        Order.findById(returnRequest.orderId?._id || returnRequest.orderId).lean(),
    ]);
    if (!vendor) throw new ApiError(404, 'Seller not found.');
    if (!order) throw new ApiError(404, 'Original order not found.');

    const pickup = await resolvePickup(vendor);
    const addr = order.shippingAddress || {};
    if (!addr.address || !addr.city || !addr.state || !addr.zipCode) {
        throw new ApiError(400, 'Customer pickup address is incomplete on this order.');
    }

    const [custFirst, ...custRest] = String(addr.name || order.guestInfo?.name || 'Customer').trim().split(/\s+/);
    const [sellerFirst, ...sellerRest] = String(vendor.storeName || vendor.name || 'Seller').trim().split(/\s+/);
    const rebookSuffix = returnRequest.shipment ? `-${Date.now().toString(36)}` : '';

    const booked = await shiprocket.createReturnShipment({
        pickup: pickup.payload,
        pkg,
        returnOrder: {
            order_id: `RET-${String(returnRequest._id).slice(-8)}${rebookSuffix}`,
            order_date: srDate(new Date(returnRequest.createdAt || Date.now())),
            pickup_customer_name: custFirst,
            pickup_last_name: custRest.join(' '),
            pickup_address: addr.address,
            pickup_city: addr.city,
            pickup_state: addr.state,
            pickup_country: addr.country || 'India',
            pickup_pincode: String(addr.zipCode || ''),
            pickup_email: addr.email || order.guestInfo?.email || vendor.email,
            pickup_phone: digits10(addr.phone || order.guestInfo?.phone),
            shipping_customer_name: sellerFirst,
            shipping_last_name: sellerRest.join(' '),
            shipping_address: pickup.payload.address,
            shipping_city: pickup.payload.city,
            shipping_state: pickup.payload.state,
            shipping_country: 'India',
            shipping_pincode: pickup.payload.pin_code,
            shipping_email: vendor.email,
            shipping_phone: digits10(pickup.payload.phone || vendor.phone),
            order_items: (returnRequest.items || []).map((it) => {
                const matched = (order.items || []).find((oi) => String(oi.productId) === String(it.productId));
                return {
                    name: it.name || matched?.name || 'Returned item',
                    sku: String(matched?.variantKey || it.productId || it._id),
                    units: Number(it.quantity || 1),
                    selling_price: Number(matched?.price || 0),
                };
            }),
            payment_method: 'Prepaid',
            sub_total: round2(returnRequest.refundAmount || 0),
        },
    });

    if (pickup.loc && !pickup.loc.shiprocketName && !isMockMode()) {
        pickup.loc.shiprocketName = pickup.nickname;
        await pickup.loc.save();
    }

    returnRequest.pickupMethod = 'shiprocket';
    returnRequest.shipment = {
        provider: providerName(),
        ...booked,
        status: 'booked',
        currentStatus: 'Return pickup scheduled',
        package: pkg,
        events: [],
        lastSyncedAt: new Date(),
    };
    returnRequest.status = 'pickup_assigned';
    await returnRequest.save();
    emitReturnRealtime(returnRequest, { event: 'return_shipment_booked', order });

    const orderNum = String(order.orderId || '');
    const noteTasks = [];
    if (returnRequest.userId) {
        noteTasks.push(createNotification({
            recipientId: returnRequest.userId?._id || returnRequest.userId,
            recipientType: 'user',
            title: 'Return pickup courier booked',
            message: `${booked.courierName || 'Courier'} scheduled pickup for your return on order ${orderNum}. AWB: ${booked.awb}.`,
            type: 'order',
            data: { returnRequestId: String(returnRequest._id), orderId: orderNum, awb: booked.awb, status: 'pickup_assigned' },
        }));
    }
    noteTasks.push(notifyAdmins(
        'Return pickup courier booked',
        `Seller booked ${booked.courierName || 'Shiprocket'} reverse pickup for return on order ${orderNum} (AWB ${booked.awb}).`,
        { returnRequestId: String(returnRequest._id), orderId: orderNum, awb: booked.awb }
    ));
    await Promise.allSettled(noteTasks);

    return returnRequest;
};

export const applyReturnTracking = async (returnRequest, tracking) => {
    const s = returnRequest?.shipment;
    if (!s) return false;

    const { next, changed } = applyTrackingUpdateToShipment(s, tracking);
    const prevReturnStatus = returnRequest.status;

    if (['in_transit', 'out_for_delivery'].includes(next) && returnRequest.status === 'pickup_assigned') {
        returnRequest.status = 'picked_up';
        returnRequest.pickupOtpVerifiedAt = returnRequest.pickupOtpVerifiedAt || new Date();
    }
    if (next === 'delivered' && ['approved', 'pickup_assigned', 'picked_up'].includes(returnRequest.status)) {
        returnRequest.status = 'processing';
        returnRequest.pickupOtpVerifiedAt = returnRequest.pickupOtpVerifiedAt || new Date();
    }

    await returnRequest.save();

    if (changed || returnRequest.status !== prevReturnStatus) {
        emitReturnRealtime(returnRequest, { event: 'return_tracking_updated' });
        const orderIdVal = String(returnRequest.orderId?.orderId || returnRequest.orderId || '');
        const tasks = [];
        if (returnRequest.userId) {
            tasks.push(createNotification({
                recipientId: returnRequest.userId?._id || returnRequest.userId,
                recipientType: 'user',
                title: next === 'delivered' ? 'Returned parcel reached seller' : 'Return pickup in transit',
                message: `Return shipment (${s.awb}): ${s.currentStatus || LABELS[next] || next}.`,
                type: 'order',
                data: { returnRequestId: String(returnRequest._id), orderId: orderIdVal, awb: s.awb, status: String(returnRequest.status) },
            }));
        }
        if (returnRequest.vendorId) {
            tasks.push(createNotification({
                recipientId: returnRequest.vendorId?._id || returnRequest.vendorId,
                recipientType: 'vendor',
                title: next === 'delivered' ? 'Return delivered to your warehouse' : 'Return shipment update',
                message: `Return AWB ${s.awb}: ${s.currentStatus || LABELS[next] || next}.`,
                type: 'order',
                data: { returnRequestId: String(returnRequest._id), orderId: orderIdVal, awb: s.awb, status: String(returnRequest.status) },
            }));
        }
        if (['cancelled', 'failed'].includes(next)) {
            tasks.push(notifyAdmins(
                'Return courier needs attention',
                `Return AWB ${s.awb}: ${s.currentStatus || LABELS[next] || next}.`,
                { returnRequestId: String(returnRequest._id), orderId: orderIdVal, awb: s.awb }
            ));
        }
        await Promise.allSettled(tasks);
    }
    return changed;
};

export const syncReturnShipment = async (returnRequest, { force = false } = {}) => {
    const s = returnRequest?.shipment;
    if (!s?.awb || !ACTIVE.includes(s.status)) return returnRequest;
    const minAgeMs = isMockMode() ? 45 * 1000 : 15 * 60 * 1000;
    if (!force && s.lastSyncedAt && Date.now() - new Date(s.lastSyncedAt).getTime() < minAgeMs) return returnRequest;
    try {
        const tracking = await shiprocket.trackAwb(s.awb, s);
        await applyReturnTracking(returnRequest, tracking);
    } catch (err) {
        console.warn(`[return-shipment] tracking ${s.awb} failed: ${err.message}`);
        await ReturnRequest.updateOne({ _id: returnRequest._id }, { $set: { 'shipment.lastSyncedAt': new Date() } }).catch(() => {});
    }
    return returnRequest;
};

/** Pull the latest tracking for one order (admin "refresh" button / job). */
export const syncOrderShipments = async (order, { force = false } = {}) => {
    const minAgeMs = isMockMode() ? 45 * 1000 : 15 * 60 * 1000;
    for (const g of order.vendorItems || []) {
        const s = g.shipment;
        if (!s?.awb || !ACTIVE.includes(s.status)) continue;
        if (!force && s.lastSyncedAt && Date.now() - new Date(s.lastSyncedAt).getTime() < minAgeMs) continue;
        try {
            const tracking = await shiprocket.trackAwb(s.awb, s);
            await applyTracking(order, g.vendorId, tracking);
        } catch (err) {
            console.warn(`[shipment] tracking ${s.awb} failed: ${err.message}`);
            // Push it to the back of the sync queue so one broken AWB can't starve the rest.
            await Order.updateOne(
                { _id: order._id, 'vendorItems.vendorId': g.vendorId },
                { $set: { 'vendorItems.$.shipment.lastSyncedAt': new Date() } },
            ).catch(() => {});
        }
    }
    return order;
};

let shipmentSyncInterval = null;
let shipmentSyncTimeout = null;
let shipmentSyncRunning = false;

const runWithConcurrency = async (items = [], limit = 5, worker) => {
    if (!items.length) return;
    let index = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (index < items.length) {
            const current = items[index++];
            await worker(current).catch((err) => console.warn('[shipment-sync]', err?.message || err));
        }
    });
    await Promise.all(workers);
};

/** Background safety net for missed webhooks (and the only source in test mode / localhost). */
export const syncActiveShipments = async () => {
    if (shipmentSyncRunning) return;
    shipmentSyncRunning = true;
    try {
        // Only pick shipments not synced recently, oldest first, so every active shipment
        // gets its turn instead of the same first 100 documents every run.
        const dueBefore = new Date(Date.now() - (isMockMode() ? 45 * 1000 : 15 * 60 * 1000));
        const [orders, returns] = await Promise.all([
            Order.find({
                vendorItems: {
                    $elemMatch: {
                        'shipment.status': { $in: ACTIVE },
                        $or: [{ 'shipment.lastSyncedAt': { $lte: dueBefore } }, { 'shipment.lastSyncedAt': null }],
                    },
                },
                status: { $nin: ['cancelled', 'returned'] },
                isDeleted: { $ne: true },
            }).sort({ 'vendorItems.shipment.lastSyncedAt': 1 }).limit(100),
            ReturnRequest.find({
                'shipment.status': { $in: ACTIVE },
                status: { $in: ['pickup_assigned', 'picked_up'] },
                $or: [{ 'shipment.lastSyncedAt': { $lte: dueBefore } }, { 'shipment.lastSyncedAt': null }],
            }).sort({ 'shipment.lastSyncedAt': 1 }).limit(100),
        ]);
        await runWithConcurrency(orders, 5, (order) => syncOrderShipments(order));
        await runWithConcurrency(returns, 5, (ret) => syncReturnShipment(ret));
    } finally {
        shipmentSyncRunning = false;
    }
};

/** Shiprocket webhook body → tracking update (forward orders and reverse return pickups). */
export const handleCourierWebhook = async (body = {}) => {
    const awb = String(body.awb || '').trim();
    if (!awb) return false;
    const order = await Order.findOne({ 'vendorItems.shipment.awb': awb });
    if (order) {
        const group = order.vendorItems.find((g) => g.shipment?.awb === awb);
        return applyTracking(order, group.vendorId, parseWebhookTracking(body, group.shipment));
    }
    const ret = await ReturnRequest.findOne({ 'shipment.awb': awb });
    if (ret?.shipment) {
        return applyReturnTracking(ret, parseWebhookTracking(body, ret.shipment));
    }
    return false;
};

export const startShipmentJobs = () => {
    const run = () => syncActiveShipments().catch((err) => console.error('[shipment-sync]', err.message));
    shipmentSyncTimeout = setTimeout(run, 20 * 1000);
    shipmentSyncTimeout.unref();
    shipmentSyncInterval = setInterval(run, 60 * 1000);
    shipmentSyncInterval.unref();
};

export const stopShipmentJobs = () => {
    if (shipmentSyncTimeout) { clearTimeout(shipmentSyncTimeout); shipmentSyncTimeout = null; }
    if (shipmentSyncInterval) { clearInterval(shipmentSyncInterval); shipmentSyncInterval = null; }
};
