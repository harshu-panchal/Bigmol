import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import razorpayInstance from '../../../config/razorpay.js';
import crypto from 'crypto';
import { recordPaymentCaptured, recordHistory, syncRefundPaymentStatus } from '../../../services/orderLifecycle.service.js';
import { emitOrderRealtime } from '../../../services/realtime.service.js';

const sameHexSignature = (provided, expectedHex) => {
    if (!provided || !expectedHex) return false;
    const a = Buffer.from(String(provided), 'utf8');
    const b = Buffer.from(String(expectedHex), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// verify-payment
export const verifyPayment = asyncHandler(async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    // 1. Validate required fields
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        const missing = [];
        if (!razorpay_order_id) missing.push('razorpay_order_id');
        if (!razorpay_payment_id) missing.push('razorpay_payment_id');
        if (!razorpay_signature) missing.push('razorpay_signature');

        throw new ApiError(400, `Missing payment fields: ${missing.join(', ')}`);
    }

    // 2. Find order owned by authenticated customer
    const order = await Order.findOne({
        razorpayOrderId: razorpay_order_id,
        userId: req.user.id,
        isDeleted: { $ne: true },
    });
    if (!order) {
        throw new ApiError(404, 'Order not found');
    }

    // 3. Idempotency check: if order is already paid, return success
    if (order.paymentStatus === 'paid' || order.paymentStatus === 'partially_paid') {
        return res.status(200).json(
            new ApiResponse(200, order, 'Payment already verified')
        );
    }

    // 4. Verify signature (HMAC SHA256: order_id + "|" + payment_id)
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
        console.error('[Payment Verification] RAZORPAY_KEY_SECRET is not defined in environment variables');
        throw new ApiError(500, 'Payment configuration error');
    }

    const text = `${razorpay_order_id}|${razorpay_payment_id}`;
    const generated_signature = crypto
        .createHmac('sha256', secret)
        .update(text)
        .digest('hex');

    if (!sameHexSignature(razorpay_signature, generated_signature)) {
        if (process.env.NODE_ENV !== 'production') {
            console.error('[Payment Verification] Signature mismatch for', razorpay_order_id);
        }
        throw new ApiError(400, 'Invalid signature');
    }

    const updated = await recordPaymentCaptured(order, {
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
        source: 'checkout',
    });

    if (updated.status === 'cancelled') {
        throw new ApiError(409, 'This order had already expired, so your payment is being refunded. Please place the order again.');
    }
    res.status(200).json(new ApiResponse(200, updated, 'Payment verified successfully'));
});

// Razorpay Webhook
export const handleWebhook = asyncHandler(async (req, res) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers['x-razorpay-signature'];
    if (!secret || !signature) {
        return res.status(400).send('Webhook not configured');
    }

    const payloadBuffer = Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : Buffer.from(JSON.stringify(req.body || {}), 'utf8');
    const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(payloadBuffer)
        .digest('hex');

    if (!sameHexSignature(signature, expectedSignature)) {
        return res.status(400).send('Invalid signature');
    }

    const event = req.body.event;
    if (event === 'refund.processed' || event === 'refund.failed') {
        const refundEntity = req.body?.payload?.refund?.entity;
        if (!refundEntity?.payment_id && !refundEntity?.id) {
            return res.status(200).json({ status: 'ignored' });
        }
        const order = await Order.findOne({
            $or: [
                ...(refundEntity.id ? [{ 'refunds.razorpayRefundId': refundEntity.id }] : []),
                ...(refundEntity.payment_id ? [{ razorpayPaymentId: refundEntity.payment_id }] : []),
            ],
            isDeleted: { $ne: true },
        });
        if (!order) return res.status(200).send('Order not found');

        const refundAmountRupees = Math.round(Number(refundEntity.amount || 0)) / 100;
        const target =
            (refundEntity.id && (order.refunds || []).find((r) => r.razorpayRefundId === refundEntity.id))
            || (order.refunds || []).find(
                (r) => ['processing', 'pending', 'failed'].includes(r.status)
                    && Math.abs(Number(r.amount || 0) - refundAmountRupees) <= 0.05
            );
        if (target) {
            if (event === 'refund.processed') {
                target.status = 'processed';
                target.razorpayRefundId = refundEntity.id || target.razorpayRefundId;
                target.processedAt = target.processedAt || new Date();
                target.processingStartedAt = undefined;
                target.error = undefined;
            } else {
                target.status = 'failed';
                target.processingStartedAt = undefined;
                target.error = String(refundEntity.error_description || refundEntity.error_reason || refundEntity.status || 'Refund failed at gateway').slice(0, 300);
            }
            syncRefundPaymentStatus(order);
            await order.save();
            emitOrderRealtime(order, { event: 'refund_updated' });
        }
        return res.status(200).json({ status: 'ok' });
    }

    const payment = req.body?.payload?.payment?.entity;
    if (!payment?.order_id) return res.status(200).json({ status: 'ignored' });

    const order = await Order.findOne({ razorpayOrderId: payment.order_id, isDeleted: { $ne: true } });
    if (!order) return res.status(200).send('Order not found');

    if (event === 'payment.captured' || event === 'order.paid') {
        const expectedCharge =
            order.paymentMethod === 'emi' && Number(order.downPaymentAmount) > 0
                ? Number(order.downPaymentAmount)
                : Number(order.total || 0);
        const expectedPaise = Math.round(expectedCharge * 100);
        const capturedPaise = Number(payment.amount);
        const currency = String(payment.currency || 'INR').toUpperCase();
        if (currency !== 'INR' || !Number.isFinite(capturedPaise) || Math.abs(capturedPaise - expectedPaise) > 1) {
            console.error('[Razorpay Webhook] Amount/currency mismatch:', {
                orderId: order.orderId,
                expectedPaise,
                capturedPaise,
                currency,
            });
            return res.status(200).json({ status: 'amount_mismatch' });
        }
        if (payment.method === 'emi') order.paymentMethod = 'emi';
        await recordPaymentCaptured(order, { paymentId: payment.id, source: 'webhook' });
    } else if (event === 'payment.failed' && order.paymentStatus === 'pending') {
        // The customer can retry in the popup; the expiry job cancels the order if they never do.
        recordHistory(order, { scope: 'payment', from: 'pending', to: 'failed', role: 'system', note: payment.error_description || 'Payment failed' });
        order.paymentStatus = 'failed';
        await order.save();
        emitOrderRealtime(order, { event: 'payment_failed' });
    }

    res.status(200).json({ status: 'ok' });
});
