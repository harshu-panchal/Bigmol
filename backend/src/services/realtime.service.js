import { randomUUID } from 'crypto';

const ONLINE_METHODS = new Set(['card', 'emi', 'upi', 'wallet', 'bank', 'online']);
const HEARTBEAT_INTERVAL_MS = 25 * 1000;
const MAX_CLIENTS_PER_CHANNEL = 30;

// In-memory SSE registry keyed by channel (`admin`, `user:<id>`, `vendor:<id>`, `delivery:<id>`, `track:<orderId>`).
const channelsMap = new Map();
let eventSeq = 0;

const idOf = (value) => {
    if (!value) return '';
    if (typeof value === 'object') {
        return String(value._id || value.id || '').trim();
    }
    return String(value).trim();
};

const isAwaitingPaymentDoc = (order) =>
    ONLINE_METHODS.has(String(order?.paymentMethod || ''))
    && ['pending', 'failed'].includes(String(order?.paymentStatus || 'pending'));

const detachClient = (client) => {
    if (client.closed) return;
    client.closed = true;
    if (client.heartbeat) clearInterval(client.heartbeat);
    for (const ch of client.channels) {
        const set = channelsMap.get(ch);
        if (!set) continue;
        set.delete(client);
        if (set.size === 0) channelsMap.delete(ch);
    }
};

const writeSse = (client, payloadText) => {
    if (client.closed || client.res.writableEnded || client.res.destroyed) {
        detachClient(client);
        return;
    }
    try {
        client.res.write(payloadText);
        if (typeof client.res.flush === 'function') client.res.flush();
    } catch {
        detachClient(client);
    }
};

/**
 * Registers an SSE response on one or more authorized channels.
 */
export const addRealtimeClient = ({ channels = [], req, res }) => {
    const cleanChannels = [...new Set((channels || []).map((c) => String(c || '').trim()).filter(Boolean))];
    if (!cleanChannels.length) {
        res.status(400).end();
        return null;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    req.socket?.setTimeout?.(0);
    req.socket?.setKeepAlive?.(true, 30000);

    const client = {
        id: randomUUID(),
        res,
        channels: cleanChannels,
        closed: false,
        heartbeat: null,
    };

    for (const ch of cleanChannels) {
        let set = channelsMap.get(ch);
        if (!set) {
            set = new Set();
            channelsMap.set(ch, set);
        }
        while (set.size >= MAX_CLIENTS_PER_CHANNEL) {
            const oldest = set.values().next().value;
            if (!oldest) break;
            try { oldest.res.end(); } catch {}
            detachClient(oldest);
        }
        set.add(client);
    }

    writeSse(client, `event: connected\ndata: ${JSON.stringify({ ok: true, channels: cleanChannels })}\n\n`);

    client.heartbeat = setInterval(() => {
        writeSse(client, `: ping ${Date.now()}\n\n`);
    }, HEARTBEAT_INTERVAL_MS);
    if (typeof client.heartbeat.unref === 'function') client.heartbeat.unref();

    req.on('close', () => detachClient(client));
    res.on('error', () => detachClient(client));
    return client;
};

/**
 * Pushes an SSE event to every unique connected client subscribed to any target channel.
 */
export const publishToChannels = (channels = [], eventName = 'update', payload = {}) => {
    const uniqueClients = new Set();
    for (const ch of channels || []) {
        const set = channelsMap.get(String(ch || '').trim());
        if (!set) continue;
        for (const client of set) uniqueClients.add(client);
    }
    if (uniqueClients.size === 0) return 0;

    eventSeq += 1;
    const frame = `id: ${eventSeq}\nevent: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of uniqueClients) {
        writeSse(client, frame);
    }
    return uniqueClients.size;
};

/**
 * Broadcasts an order update across customer, sellers (when paid/COD), riders, admin,
 * and sanitized public tracking listeners. Never includes OTPs or PII.
 */
export const emitOrderRealtime = (order, { event = 'order:updated', extraRiderIds = [], vendorId = null } = {}) => {
    if (!order || order.isDeleted) return;
    const orderNum = String(order.orderId || '').trim();
    const orderRef = idOf(order._id);
    if (!orderNum && !orderRef) return;

    const groups = Array.isArray(order.vendorItems) ? order.vendorItems : [];
    const payload = {
        type: event,
        orderId: orderNum || orderRef,
        orderRef,
        status: String(order.status || 'pending'),
        paymentStatus: String(order.paymentStatus || 'pending'),
        ...(vendorId ? { vendorId: idOf(vendorId) } : {}),
        vendorStatuses: groups.map((g) => ({
            vendorId: idOf(g.vendorId),
            status: String(g.status || 'pending'),
            shipmentStatus: g.shipment?.status || null,
        })),
        updatedAt: new Date().toISOString(),
    };

    const roleChannels = ['admin'];
    const uid = idOf(order.userId);
    if (uid) roleChannels.push(`user:${uid}`);

    const hideFromVendors =
        event === 'expired_unpaid'
        || (isAwaitingPaymentDoc(order) && order.status !== 'cancelled' && event !== 'payment_captured');
    if (!hideFromVendors) {
        for (const g of groups) {
            const vid = idOf(g.vendorId);
            if (vid) roleChannels.push(`vendor:${vid}`);
        }
    }

    const riderIds = new Set([
        idOf(order.deliveryBoyId),
        ...groups.map((g) => idOf(g.deliveryBoyId)),
        ...(extraRiderIds || []).map(idOf),
    ].filter(Boolean));
    for (const rid of riderIds) {
        roleChannels.push(`delivery:${rid}`);
    }

    publishToChannels(roleChannels, 'order:update', payload);

    if (orderNum) {
        publishToChannels([`track:${orderNum}`], 'order:update', {
            type: event,
            orderId: orderNum,
            status: payload.status,
            vendorStatuses: payload.vendorStatuses,
            updatedAt: payload.updatedAt,
        });
    }
};

/**
 * Broadcasts a return request lifecycle update to customer, vendor, assigned riders, and admins.
 */
export const emitReturnRealtime = (returnReq, { event = 'return:updated', order = null, extraRiderIds = [] } = {}) => {
    if (!returnReq) return;
    const returnId = idOf(returnReq._id || returnReq.id);
    const orderObj = returnReq.orderId && typeof returnReq.orderId === 'object' ? returnReq.orderId : null;
    const orderNum = String(orderObj?.orderId || order?.orderId || returnReq.orderNumber || '').trim();
    const orderRef = idOf(returnReq.orderId) || idOf(order?._id);
    const uid = idOf(returnReq.userId) || idOf(order?.userId);
    const vid = idOf(returnReq.vendorId);

    const channels = ['admin'];
    if (uid) channels.push(`user:${uid}`);
    if (vid) channels.push(`vendor:${vid}`);

    const riderIds = new Set([
        idOf(returnReq.deliveryBoyId),
        ...(extraRiderIds || []).map(idOf),
    ].filter(Boolean));
    for (const rid of riderIds) {
        channels.push(`delivery:${rid}`);
    }

    publishToChannels(channels, 'return:update', {
        type: event,
        returnId,
        orderId: orderNum || orderRef,
        orderRef,
        ...(vid ? { vendorId: vid } : {}),
        status: String(returnReq.status || 'pending'),
        pickupStatus: returnReq.shipment?.status || null,
        refundStatus: String(returnReq.refundStatus || 'pending'),
        updatedAt: new Date().toISOString(),
    });
};

/**
 * Broadcasts COD cash settlement updates to admin, rider, and affected sellers.
 */
export const emitCashSettledRealtime = ({ riderId, vendorIds = [] } = {}) => {
    const rid = idOf(riderId);
    const channels = ['admin'];
    if (rid) channels.push(`delivery:${rid}`);
    for (const vid of vendorIds || []) {
        const clean = idOf(vid);
        if (clean) channels.push(`vendor:${clean}`);
    }
    publishToChannels(channels, 'cash:update', {
        type: 'cash_settled',
        riderId: rid,
        updatedAt: new Date().toISOString(),
    });
};

export const getRealtimeStats = () => ({
    channels: channelsMap.size,
});
