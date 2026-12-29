import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import Product from '../../../models/Product.model.js';
import Coupon from '../../../models/Coupon.model.js';
import Commission from '../../../models/Commission.model.js';
import ReturnRequest, { ensureReturnIndexes } from '../../../models/ReturnRequest.model.js';
import Admin from '../../../models/Admin.model.js';
import DeliveryBoy from '../../../models/DeliveryBoy.model.js';
import { generateOrderId } from '../../../utils/generateOrderId.js';
import { generateTrackingNumber } from '../../../utils/generateTrackingNumber.js';
import mongoose from 'mongoose';
import { createNotification } from '../../../services/notification.service.js';
import { quoteShipping, VENDOR_SHIPPING_FIELDS } from '../../../services/vendorShipping.service.js';
import { computeLineTax, productTaxRate, getSettings } from '../../../services/settings.service.js';
import { isInHiddenCatalog } from '../../../services/catalogVisibility.service.js';
import { campaignsForProducts, discountedPrice } from '../../../services/campaignPricing.service.js';
import razorpayInstance from '../../../config/razorpay.js';
import {
    normalizeVariantPart, normalizeAxisName, createDynamicVariantKey, toVariantPriceEntries, toVariantStockEntries,
    getVariantStock, getActualStockKey,
} from '../../../utils/variantStock.js';
import {
    ONLINE_METHODS, PAYMENT_WINDOW_MS, AWAITING_PAYMENT_FILTER, cancelOrder as cancelOrderLifecycle, announceNewOrder, alertLowStock,
    isAwaitingPayment,
} from '../../../services/orderLifecycle.service.js';
import { debitWallet, getWalletBalance } from '../../../services/wallet.service.js';

const MAX_OPEN_UNPAID_ORDERS = 3;
import { clearResponseCache } from '../../../middlewares/responseCache.js';
import { optimizeLocalFileToMediaAndCleanup, cleanupLocalFiles } from '../../../services/upload.service.js';
import { emitOrderRealtime, emitReturnRealtime } from '../../../services/realtime.service.js';


const resolveVariantSelection = (product, selectedVariant) => {
    const basePrice = Number(product?.price);
    if (!Number.isFinite(basePrice)) {
        throw new ApiError(400, `Invalid price configured for product ${product?.name || product?._id || ''}.`);
    }

    const priceEntries = toVariantPriceEntries(product?.variants?.prices);
    const targetEntries = priceEntries;

    const attributeAxes = Array.isArray(product?.variants?.attributes)
        ? product.variants.attributes
            .map((attr) => ({
                axisKey: normalizeAxisName(attr?.name),
                values: Array.isArray(attr?.values) ? attr.values : [],
            }))
            .filter((attr) => attr.axisKey && attr.values.length > 0)
        : [];
    // Size and colour are axes too when a product mixes them with custom attributes
    // (its variant keys then look like `color=black|size=m|material=wool`).
    if (attributeAxes.length > 0) {
        for (const [axisKey, values] of [['size', product?.variants?.sizes], ['color', product?.variants?.colors]]) {
            if (Array.isArray(values) && values.length > 0 && !attributeAxes.some((a) => a.axisKey === axisKey)) {
                attributeAxes.push({ axisKey, values });
            }
        }
    }
    const hasDynamicAxes = attributeAxes.length > 0;

    // Support explicit variant ID if provided in selection
    const explicitId = selectedVariant?._id || selectedVariant?.id || selectedVariant?.variantId;
    if (explicitId) {
        const stockEntries = toVariantStockEntries(product?.variants?.stockMap);
        const priceEntries = toVariantPriceEntries(product?.variants?.prices);
        const allKeys = [...new Set([...stockEntries.map(e => e[0]), ...priceEntries.map(e => e[0])])];
        
        const matchedKey = allKeys.find(k => String(k) === String(explicitId));
        if (matchedKey) {
            const price = Number(priceEntries.find(e => String(e[0]) === String(matchedKey))?.[1] ?? basePrice);
            return { price, variantKey: String(matchedKey), hasVariantAxes: true };
        }
    }

    if (hasDynamicAxes) {
        const allowedAxes = new Set(attributeAxes.map((attr) => attr.axisKey));
        const normalizedSelection = {};
        Object.entries(selectedVariant || {}).forEach(([axis, value]) => {
            const axisKey = normalizeAxisName(axis);
            const selectedValue = String(value || '').trim();
            if (axisKey && allowedAxes.has(axisKey) && selectedValue) {
                normalizedSelection[axisKey] = selectedValue;
            }
        });

        const missingAxis = attributeAxes.find((attr) => !String(normalizedSelection[attr.axisKey] || '').trim());
        if (missingAxis) {
            throw new ApiError(400, `Please select ${missingAxis.axisKey.replace(/_/g, ' ')} for ${product?.name || 'product'}.`);
        }

        const selectionKey = createDynamicVariantKey(normalizedSelection);
        if (!selectionKey) {
            throw new ApiError(400, `Please select a variant for ${product?.name || 'product'}.`);
        }
        if (!targetEntries.length) {
            return { price: basePrice, variantKey: selectionKey, hasVariantAxes: true };
        }

        const exact = targetEntries.find(([rawKey]) => String(rawKey).trim() === selectionKey);
        if (exact) {
            const price = Number(exact[1]);
            if (Number.isFinite(price) && price >= 0) {
                return { price, variantKey: String(exact[0]).trim(), hasVariantAxes: true };
            }
        }
        const normalized = targetEntries.find(
            ([rawKey]) => normalizeVariantPart(rawKey) === normalizeVariantPart(selectionKey)
        );
        if (normalized) {
            const price = Number(normalized[1]);
            if (Number.isFinite(price) && price >= 0) {
                return { price, variantKey: String(normalized[0]).trim(), hasVariantAxes: true };
            }
        }
        throw new ApiError(400, `Selected variant is not available for ${product?.name || 'product'}.`);
    }

    const sizes = Array.isArray(product?.variants?.sizes) ? product.variants.sizes : [];
    const colors = Array.isArray(product?.variants?.colors) ? product.variants.colors : [];
    const hasVariantAxes = sizes.length > 0 || colors.length > 0;

    const size = normalizeVariantPart(selectedVariant?.size);
    const color = normalizeVariantPart(selectedVariant?.color);
    if (hasVariantAxes && (!size && !color || (sizes.length > 0 && !size) || (colors.length > 0 && !color))) {
        throw new ApiError(400, `Please select a complete variant for ${product?.name || 'product'}.`);
    }
    if (!targetEntries.length || (!size && !color)) {
        return { price: basePrice, variantKey: null, hasVariantAxes };
    }

    const candidateKeys = [
        `${size}|${color}`,
        `${size}-${color}`,
        `${size}_${color}`,
        `${size}:${color}`,
        size && !color ? size : null,
        color && !size ? color : null,
    ].filter(Boolean);

    for (const candidate of candidateKeys) {
        const exact = targetEntries.find(([rawKey]) => String(rawKey).trim() === candidate);
        if (exact) {
            const price = Number(exact[1]);
            if (Number.isFinite(price) && price >= 0) {
                return { price, variantKey: String(exact[0]).trim(), hasVariantAxes };
            }
        }

        const normalized = targetEntries.find(
            ([rawKey]) => normalizeVariantPart(rawKey) === normalizeVariantPart(candidate)
        );
        if (normalized) {
            const price = Number(normalized[1]);
            if (Number.isFinite(price) && price >= 0) {
                return { price, variantKey: String(normalized[0]).trim(), hasVariantAxes };
            }
        }
    }

    if (hasVariantAxes) {
        throw new ApiError(400, `Selected variant is not available for ${product?.name || 'product'}.`);
    }
    return { price: basePrice, variantKey: null, hasVariantAxes };
};


// POST /api/user/orders
export const placeOrder = asyncHandler(async (req, res) => {
    const { items, shippingAddress, paymentMethod, couponCode, shippingOption, emiDetails, useWallet } = req.body;
    
    // Normalize and restrict methods
    const allowedMethods = ['online', 'cod', 'emi'];
    const normalizedPaymentMethod = paymentMethod === 'cash' || paymentMethod === 'COD' ? 'cod' : paymentMethod;
    
    if (!allowedMethods.includes(normalizedPaymentMethod)) {
        throw new ApiError(400, `Invalid payment method. Allowed: ${allowedMethods.join(', ')}`);
    }

    // Admin → Settings: payment methods, minimum order, coupons, GST.
    const storeSettings = await getSettings();
    const methodSwitch = { online: 'onlineEnabled', cod: 'codEnabled', emi: 'emiEnabled' }[normalizedPaymentMethod];
    if (storeSettings.payment[methodSwitch] === false) {
        throw new ApiError(400, 'This payment method is not available right now. Please choose another.');
    }
    // Wallet balance is spent first and the rest is paid online. It is not mixed with COD
    // (riders collect the full order value) or EMI (financed in full).
    if (useWallet && normalizedPaymentMethod !== 'online') {
        throw new ApiError(400, 'Wallet balance can be used with Pay now only.');
    }
    if (couponCode && !storeSettings.features.couponCodesEnabled) {
        throw new ApiError(400, 'Coupon codes are not available right now.');
    }

    const userId = req.user?.id || null;
    const rawIdempotencyKey = String(req.get('x-idempotency-key') || '').trim();
    const idempotencyKey = rawIdempotencyKey || null;
    const normalizedGuestEmail = String(shippingAddress?.email || '').trim().toLowerCase();
    const normalizedGuestPhone = String(shippingAddress?.phone || '').replace(/\D/g, '').slice(-10);
    const idempotencyScope = userId
        ? `user:${String(userId)}`
        : `guest:${normalizedGuestEmail || normalizedGuestPhone || 'anonymous'}`;

    if (idempotencyKey) {
        const existingOrder = await Order.findOne({ idempotencyScope, idempotencyKey, status: { $ne: 'cancelled' } })
            .select('orderId total walletUsed paymentStatus trackingNumber razorpayOrderId downPaymentAmount paymentMethod emiDetails')
            .lean();
        if (existingOrder) {
            return res.status(200).json(
                new ApiResponse(
                    200,
                    {
                        orderId: existingOrder.orderId,
                        total: existingOrder.total,
                        walletUsed: existingOrder.walletUsed || 0,
                        paymentStatus: existingOrder.paymentStatus,
                        trackingNumber: existingOrder.trackingNumber,
                        razorpayOrderId: existingOrder.razorpayOrderId,
                        downPaymentAmount: existingOrder.downPaymentAmount,
                        paymentMethod: existingOrder.paymentMethod,
                        emiDetails: existingOrder.emiDetails,
                        idempotentReplay: true,
                    },
                    'Duplicate order request. Returning existing order details.'
                )
            );
        }
    }

    // Online orders hold stock until paid or expired; cap how many a customer can leave unpaid.
    if (userId && ONLINE_METHODS.includes(normalizedPaymentMethod)) {
        const openUnpaid = await Order.countDocuments({
            userId,
            ...AWAITING_PAYMENT_FILTER,
            status: 'pending',
            isDeleted: { $ne: true },
        });
        if (openUnpaid >= MAX_OPEN_UNPAID_ORDERS) {
            throw new ApiError(429, 'You have unpaid orders waiting. Please pay for or cancel them before placing another.');
        }
    }

    // 1. Validate items and calculate subtotal
    let subtotal = 0;
    const enrichedItems = [];
    const vendorMap = {};

    // Live campaign discounts for everything in the cart, looked up once.
    const productIds = [...new Set(items.map((i) => String(i.productId)))];
    const productDocs = await Product.find({ _id: { $in: productIds } })
        .populate('vendorId', `commissionRate storeName status ${VENDOR_SHIPPING_FIELDS}`)
        .lean();
    const productById = new Map(productDocs.map((p) => [String(p._id), p]));
    const basePriceMap = new Map(productDocs.map((p) => [String(p._id), Number(p.price || 0)]));
    const liveDiscounts = await campaignsForProducts(productIds, basePriceMap);

    // Enforce cumulative per-product quantity bounds across split cart lines.
    const totalQtyByProduct = new Map();
    for (const item of items) {
        const pid = String(item.productId);
        totalQtyByProduct.set(pid, (totalQtyByProduct.get(pid) || 0) + Number(item.quantity || 0));
    }

    for (const item of items) {
        const product = productById.get(String(item.productId));
        if (!product) throw new ApiError(404, `Product not found: ${item.productId}`);
        if (!product.isActive || product.isVisible === false || product.vendorId?.status !== 'approved' || (await isInHiddenCatalog(product))) {
            throw new ApiError(400, `${product.name} is no longer available. Please remove it from your cart.`);
        }
        const quantity = Number(item.quantity || 0);
        const totalForProduct = totalQtyByProduct.get(String(product._id)) || quantity;
        if (product.minimumOrderQuantity && Number(product.minimumOrderQuantity) > 0 && totalForProduct < Number(product.minimumOrderQuantity)) {
            throw new ApiError(400, `Minimum order quantity for ${product.name} is ${product.minimumOrderQuantity}.`);
        }
        if (product.totalAllowedQuantity && Number(product.totalAllowedQuantity) > 0 && totalForProduct > Number(product.totalAllowedQuantity)) {
            throw new ApiError(400, `Maximum allowed quantity per order for ${product.name} is ${product.totalAllowedQuantity}.`);
        }

        if (product.stock === 'out_of_stock') throw new ApiError(400, `${product.name} is out of stock.`);

        // Always trust server-side product pricing; never trust client-sent item.price.
        const { price: listPrice, variantKey, hasVariantAxes } = resolveVariantSelection(product, item.variant);
        // A live campaign lowers the price actually charged (and the commission base).
        const campaign = liveDiscounts.get(String(product._id));
        const itemPrice = campaign ? discountedPrice(listPrice, campaign) : listPrice;

        // Robust variant stock check
        const variantStockValue = getVariantStock(product, variantKey);

        // If variant stock is explicitly defined (even 0), we respect it.
        // Otherwise, we fallback to main stockQuantity.
        if (hasVariantAxes && variantKey && variantStockValue !== null && !isNaN(variantStockValue)) {
            if (variantStockValue < quantity) {
                throw new ApiError(400, `Only ${variantStockValue} units available for selected variant of ${product.name}.`);
            }
        } else {
            // Fallback to main stock check
            if ((product.stockQuantity || 0) < quantity) {
                throw new ApiError(400, `Only ${product.stockQuantity || 0} units of ${product.name} available.`);
            }
        }

        const itemSubtotal = itemPrice * item.quantity;
        subtotal += itemSubtotal;

        const variantImage =
            variantKey
                ? String((product?.variants?.imageMap?.get?.(variantKey) ?? product?.variants?.imageMap?.[variantKey]) || '').trim()
                : '';
        const enriched = {
            productId: product._id,
            vendorId: product.vendorId._id,
            name: product.name,
            image: variantImage || product.image,
            price: itemPrice,
            quantity: item.quantity,
            variant: item.variant,
            variantKey: variantKey || undefined,
            taxRate: productTaxRate(product, storeSettings.tax),
            ...(campaign ? { campaignId: campaign._id, listPrice } : {}),
        };
        enrichedItems.push(enriched);

        // Group by vendor
        const vid = product.vendorId._id.toString();
        if (!vendorMap[vid]) {
            vendorMap[vid] = {
                vendorId: product.vendorId._id,
                vendorName: product.vendorId.storeName,
                commissionRate: Number(product.vendorId.commissionRate ?? storeSettings.general?.defaultCommissionRate ?? 10),
                vendor: product.vendorId,
                shippingItems: [],
                items: [],
                subtotal: 0,
            };
        }
        vendorMap[vid].shippingItems.push({ product, quantity });
        vendorMap[vid].items.push(enriched);
        vendorMap[vid].subtotal += itemSubtotal;
    }

    const minimumOrderValue = Number(storeSettings.orders.minimumOrderValue || 0);
    if (minimumOrderValue > 0 && subtotal < minimumOrderValue) {
        throw new ApiError(400, `Minimum order value is Rs.${minimumOrderValue}. Add Rs.${Math.ceil(minimumOrderValue - subtotal)} more to place this order.`);
    }

    // 2. Validate coupon
    let couponDiscount = 0;
    let appliedCoupon = null;
    if (couponCode) {
        const coupon = await Coupon.findOne({ code: couponCode.toUpperCase(), isActive: true });
        if (!coupon) throw new ApiError(400, 'Invalid coupon code.');
        if (coupon.startsAt && coupon.startsAt > Date.now()) throw new ApiError(400, 'Coupon is not active yet.');
        if (coupon.expiresAt && coupon.expiresAt < Date.now()) throw new ApiError(400, 'Coupon has expired.');
        if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) throw new ApiError(400, 'Coupon usage limit reached.');
        if (coupon.perUserLimit && userId) {
            const userUsage = (coupon.usedBy || []).find((u) => String(u.userId) === String(userId));
            if (userUsage && userUsage.count >= coupon.perUserLimit) {
                throw new ApiError(400, 'You have reached the usage limit for this coupon.');
            }
        }
        if (subtotal < coupon.minOrderValue) throw new ApiError(400, `Minimum order value for this coupon is Rs.${coupon.minOrderValue}.`);

        if (coupon.type === 'percentage') {
            couponDiscount = (subtotal * coupon.value) / 100;
            if (coupon.maxDiscount) couponDiscount = Math.min(couponDiscount, coupon.maxDiscount);
        } else if (coupon.type === 'fixed') {
            couponDiscount = coupon.value;
        }
        couponDiscount = parseFloat(Math.max(0, Math.min(couponDiscount, subtotal)).toFixed(2));
        appliedCoupon = coupon;
    }

    // 3. Calculate shipping
    const shippingQuote = await quoteShipping({
        groups: Object.values(vendorMap).map((v) => ({
            vendorId: v.vendorId,
            vendor: v.vendor,
            subtotal: v.subtotal,
            items: v.shippingItems,
        })),
        address: shippingAddress,
        method: String(shippingOption || 'standard'),
        paymentMethod: normalizedPaymentMethod,
        couponType: appliedCoupon?.type || null,
    });
    if (!shippingQuote.deliverable) {
        throw new ApiError(400, shippingQuote.undeliverable[0] || 'Some items cannot be delivered to this address.');
    }
    if (normalizedPaymentMethod === 'cod' && !shippingQuote.codAllowed) {
        throw new ApiError(400, shippingQuote.codReasons[0] || 'Cash on delivery is not available for this order.');
    }
    const { totalShipping: shipping, byVendor: shippingDetails } = shippingQuote;
    const codCharge = shippingQuote.codCharge;

    // 4. GST line by line at each product's own rate (Admin → Settings → Tax decides
    // inclusive vs added on top). Inclusive prices already contain it, so it is not added again.
    const lineTax = computeLineTax(enrichedItems, { couponDiscount, taxSettings: storeSettings.tax });
    const tax = lineTax.total;
    const taxAdded = storeSettings.tax.taxCalculationMethod === 'inclusive' ? 0 : tax;
    const total = parseFloat((subtotal - couponDiscount + shipping + codCharge + taxAdded).toFixed(2));

    // Spend wallet balance first; a wallet that covers everything means nothing to pay online.
    let walletUsed = 0;
    if (useWallet && userId) {
        walletUsed = Math.min(await getWalletBalance(userId), total);
        walletUsed = Math.max(0, Math.floor(walletUsed * 100) / 100);
        // Razorpay can't charge under ₹1: leave at least that much to pay online.
        const left = total - walletUsed;
        if (left > 0 && left < 1) walletUsed = Math.max(0, Math.floor((total - 1) * 100) / 100);
    }
    const paidByWallet = walletUsed > 0 && walletUsed >= total;
    const orderPaymentMethod = paidByWallet ? 'wallet' : normalizedPaymentMethod;
    const awaitsOnlinePayment = !paidByWallet && ONLINE_METHODS.includes(normalizedPaymentMethod);

    // 5. Build vendor item groups
    const vendorItems = Object.values(vendorMap).map((v) => ({
        vendorId: v.vendorId,
        vendorName: v.vendorName,
        items: v.items,
        subtotal: v.subtotal,
        shipping: Number(shippingDetails[String(v.vendorId)]?.amount || 0),
        shippingMethod: shippingDetails[String(v.vendorId)]?.method || 'standard',
        shippingZone: shippingDetails[String(v.vendorId)]?.zone || undefined,
        codCharge: normalizedPaymentMethod === 'cod' ? Number(shippingDetails[String(v.vendorId)]?.codCharge || 0) : 0,
        estimatedDeliveryFrom: shippingDetails[String(v.vendorId)]?.eta?.from || undefined,
        estimatedDeliveryTo: shippingDetails[String(v.vendorId)]?.eta?.to || undefined,
        tax: lineTax.byVendor[String(v.vendorId)] || 0,
        discount: 0,
        status: 'pending',
    }));

    // 5. EMI is financed in full through Razorpay (Bajaj / TVS): the whole total is paid up front.
    if (normalizedPaymentMethod === 'emi') {
        const allowedProviders = ['bajaj', 'tvs'];
        const provider = String(emiDetails?.provider || req.body?.provider || '').toLowerCase().trim();
        if (!allowedProviders.includes(provider)) {
            throw new ApiError(400, `Invalid EMI provider: "${provider}". Allowed: ${allowedProviders.join(', ')}`);
        }
    }

    // 6-9. Transactional order creation to avoid partial writes.
    let order = null;
    let idempotentReplay = false;
    const stockAlerts = []; // products this order pushed into low stock / sold out

    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            stockAlerts.length = 0;

            if (idempotencyKey) {
                const existingOrder = await Order.findOne({ idempotencyScope, idempotencyKey, status: { $ne: 'cancelled' } })
                    .select('orderId total walletUsed paymentStatus trackingNumber razorpayOrderId downPaymentAmount paymentMethod emiDetails')
                    .session(session);
                if (existingOrder) {
                    order = existingOrder;
                    idempotentReplay = true;
                    return;
                }
            }

            const [createdOrder] = await Order.create([{
                orderId: generateOrderId(),
                userId,
                items: enrichedItems,
                vendorItems,
                shippingAddress,
                paymentMethod: orderPaymentMethod,
                // Pending until the gateway confirms; a wallet-only order is paid already.
                paymentStatus: paidByWallet ? 'paid' : 'pending',
                walletUsed,
                subtotal,
                shipping,
                tax,
                discount: couponDiscount,
                total,
                emiDetails: normalizedPaymentMethod === 'emi' ? emiDetails || undefined : undefined,
                couponCode: couponCode?.toUpperCase(),
                couponDiscount,
                trackingNumber: generateTrackingNumber(),
                shippingMethod: shippingQuote.method,
                codCharge,
                estimatedDeliveryFrom: shippingQuote.eta?.from || undefined,
                estimatedDelivery: shippingQuote.eta?.to || new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
                idempotencyKey: idempotencyKey || undefined,
                idempotencyScope: idempotencyKey ? idempotencyScope : undefined,
                paymentExpiresAt: awaitsOnlinePayment
                    ? new Date(Date.now() + PAYMENT_WINDOW_MS)
                    : undefined,
                statusHistory: [{
                    scope: 'order',
                    to: 'pending',
                    actorRole: userId ? 'user' : 'guest',
                    actorId: userId || undefined,
                    note: paidByWallet
                        ? `Order placed, paid ₹${walletUsed} from wallet`
                        : awaitsOnlinePayment
                            ? `Order placed, waiting for payment${walletUsed > 0 ? ` (₹${walletUsed} from wallet)` : ''}`
                            : 'Order placed (cash on delivery)',
                    at: new Date(),
                }],
            }], { session });
            order = createdOrder;

            if (walletUsed > 0) {
                await debitWallet({
                    userId,
                    amount: walletUsed,
                    reason: `Paid for order ${createdOrder.orderId}`,
                    orderId: createdOrder._id,
                    orderNumber: createdOrder.orderId,
                    ref: `order:${createdOrder._id}`,
                    session,
                });
            }

            // 7. Deduct stock atomically to prevent oversell under concurrent checkout.
            for (const item of enrichedItems) {
                const product = productById.get(String(item.productId));
                if (!product) throw new ApiError(404, `Product context missing for ${item.name}.`);

                const qty = Number(item.quantity || 0);
                const actualStockKey = getActualStockKey(product, item.variantKey);
                const vStock = actualStockKey ? getVariantStock(product, item.variantKey) : null;
                const hasExplicitVariantStock = Boolean(actualStockKey && vStock !== null && !isNaN(vStock));
                const variantPath = hasExplicitVariantStock ? `variants.stockMap.${actualStockKey}` : null;

                const baseFilter = {
                    _id: item.productId,
                    stock: { $ne: 'out_of_stock' },
                    stockQuantity: { $gte: qty },
                };
                if (variantPath) {
                    baseFilter[variantPath] = { $gte: qty };
                }

                const updatePayload = { $inc: { stockQuantity: -qty } };
                if (variantPath) {
                    updatePayload.$inc[variantPath] = -qty;
                }

                const updatedProduct = await Product.findOneAndUpdate(
                    baseFilter,
                    updatePayload,
                    { new: true, session }
                ).select('name vendorId stock stockQuantity lowStockThreshold').lean();

                if (!updatedProduct) {
                    throw new ApiError(409, `Insufficient stock while processing ${item.name}. Please refresh and try again.`);
                }

                const nextStockState =
                    updatedProduct.stockQuantity <= 0
                        ? 'out_of_stock'
                        : (updatedProduct.stockQuantity <= updatedProduct.lowStockThreshold ? 'low_stock' : 'in_stock');

                if (updatedProduct.stock !== nextStockState) {
                    await Product.updateOne(
                        { _id: updatedProduct._id },
                        { $set: { stock: nextStockState } },
                        { session }
                    );
                    if (nextStockState !== 'in_stock') stockAlerts.push(updatedProduct);
                }
            }

            // 8. Record commissions
            const commissionDocs = Object.values(vendorMap).map((v) => ({
                orderId: order._id,
                vendorId: v.vendorId,
                vendorName: v.vendorName,
                subtotal: v.subtotal,
                commissionRate: v.commissionRate,
                commission: parseFloat(((v.subtotal * v.commissionRate) / 100).toFixed(2)),
                vendorEarnings: parseFloat((v.subtotal - (v.subtotal * v.commissionRate) / 100).toFixed(2)),
            }));
            await Commission.insertMany(commissionDocs, { session });

            // 9. Increment coupon usage inside transaction before creating external gateway order
            if (appliedCoupon) {
                const usageFilter = {
                    _id: appliedCoupon._id,
                    ...(appliedCoupon.usageLimit ? { usedCount: { $lt: appliedCoupon.usageLimit } } : {}),
                };
                const usageResult = await Coupon.updateOne(
                    usageFilter,
                    { $inc: { usedCount: 1 } },
                    { session }
                );
                if (appliedCoupon.usageLimit && !usageResult?.modifiedCount) {
                    throw new ApiError(409, 'Coupon usage limit reached.');
                }
                if (userId) {
                    // Re-check the per-user limit atomically: parallel orders could all pass the
                    // check above before any of them counted.
                    const perUserLimit = Number(appliedCoupon.perUserLimit || 0);
                    const updatedPerUser = await Coupon.updateOne(
                        {
                            _id: appliedCoupon._id,
                            usedBy: {
                                $elemMatch: { userId, ...(perUserLimit ? { count: { $lt: perUserLimit } } : {}) },
                            },
                        },
                        { $inc: { 'usedBy.$.count': 1 } },
                        { session }
                    );
                    if (!updatedPerUser?.modifiedCount) {
                        const pushed = await Coupon.updateOne(
                            { _id: appliedCoupon._id, 'usedBy.userId': { $ne: userId } },
                            { $push: { usedBy: { userId, count: 1 } } },
                            { session }
                        );
                        if (!pushed?.modifiedCount) {
                            throw new ApiError(400, 'You have reached the usage limit for this coupon.');
                        }
                    }
                }
            }
        });
    } catch (txErr) {
        // Two requests with the same idempotency key at once: the unique index stops the
        // second one, so return the order the first one created instead of an error.
        if (txErr?.code === 11000 && idempotencyKey) {
            const existingOrder = await Order.findOne({ idempotencyScope, idempotencyKey, status: { $ne: 'cancelled' } })
                .select('orderId total walletUsed paymentStatus trackingNumber razorpayOrderId downPaymentAmount paymentMethod emiDetails');
            if (!existingOrder) throw txErr;
            order = existingOrder;
            idempotentReplay = true;
        } else {
            throw txErr;
        }
    } finally {
        await session.endSession();
    }

    // Create Razorpay order outside DB transaction so retries never leak duplicate gateway orders
    if (!idempotentReplay && order && awaitsOnlinePayment) {
        const paymentAmount = parseFloat((total - walletUsed).toFixed(2));
        try {
            const razorpayOrder = await razorpayInstance.orders.create({
                amount: Math.round(paymentAmount * 100),
                currency: 'INR',
                receipt: order.orderId,
                notes: {
                    userId: String(userId),
                    orderId: String(order._id),
                    paymentType: normalizedPaymentMethod,
                    isEMI: String(normalizedPaymentMethod === 'emi'),
                },
            });
            order.razorpayOrderId = razorpayOrder.id;
            await Order.updateOne({ _id: order._id }, { $set: { razorpayOrderId: razorpayOrder.id } });
        } catch (gwErr) {
            await cancelOrderLifecycle(order._id, {
                role: 'system',
                reason: 'Payment gateway order initialization failed',
                notify: false,
                clearIdempotency: true,
            }).catch(() => {});
            throw new ApiError(502, 'Unable to initiate payment gateway. Your order was not charged.');
        }
    }

    if (!idempotentReplay && order) {
        clearResponseCache(['products']);
        alertLowStock(stockAlerts);
        // Online orders are announced once the payment is captured.
        if (!isAwaitingPayment(order)) announceNewOrder(order);
        emitOrderRealtime(order, { event: 'order_created' });
    }

    const responseStatus = idempotentReplay ? 200 : 201;
    const responseMessage = idempotentReplay
        ? 'Duplicate order request ignored. Returning existing order.'
        : 'Order placed successfully.';
    res.status(responseStatus).json(
        new ApiResponse(
            responseStatus,
            {
                orderId: order.orderId,
                total: order.total,
                walletUsed: order.walletUsed || 0,
                paymentStatus: order.paymentStatus,
                trackingNumber: order.trackingNumber,
                razorpayOrderId: order.razorpayOrderId || null,
                downPaymentAmount: order.downPaymentAmount || 0,
                paymentMethod: order.paymentMethod,
                emiDetails: order.emiDetails || null,
                ...(idempotentReplay ? { idempotentReplay: true } : {}),
            },
            responseMessage
        )
    );
});

// GET /api/user/orders
export const getUserOrders = asyncHandler(async (req, res) => {
    const { page = 1, limit = 10 } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 10));
    const skip = (numericPage - 1) * numericLimit;
    const filter = { userId: req.user.id, isDeleted: { $ne: true } };
    const orders = await Order.find(filter)
        .select('-deliveryOtpHash -deliveryOtpDebug -deliveryCode -vendorItems.deliveryOtpHash -vendorItems.deliveryOtpDebug -vendorItems.deliveryCode -vendorItems.sellerPickupOtpHash -vendorItems.sellerPickupCode')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(numericLimit)
        .lean();
    const total = numericPage === 1 && orders.length < numericLimit
        ? orders.length
        : await Order.countDocuments(filter);
    res.status(200).json(new ApiResponse(200, { orders, total, page: numericPage, pages: Math.ceil(total / numericLimit) }, 'Orders fetched.'));
});

// GET /api/user/orders/:id
export const getOrderDetail = asyncHandler(async (req, res) => {
    const order = await Order.findOne({ orderId: req.params.id, userId: req.user.id })
        .select('+deliveryCode +vendorItems.deliveryCode')
        .populate({
            path: 'deliveryBoyId',
            select: 'name phone avatar currentLocation status vehicleType vehicleNumber'
        })
        .populate({
            path: 'vendorItems.deliveryBoyId',
            select: 'name phone avatar currentLocation status vehicleType vehicleNumber'
        });

    if (!order) throw new ApiError(404, 'Order not found.');
    const data = order.toObject();
    const hasAnyShippedGroup = (data.vendorItems || []).some((vi) => vi?.status === 'shipped');
    // The handover code is only useful (and only shown) while the parcel is on its way.
    if (order.status !== 'shipped' && !hasAnyShippedGroup) {
        delete data.deliveryCode;
    }
    if (Array.isArray(data.vendorItems)) {
        data.vendorItems = data.vendorItems.map((vi) => {
            if (vi?.status !== 'shipped') {
                const { deliveryCode, ...rest } = vi;
                return rest;
            }
            return vi;
        });
    }
    res.status(200).json(new ApiResponse(200, data, 'Order detail fetched.'));
});

// PATCH /api/user/orders/:id/cancel
export const cancelOrder = asyncHandler(async (req, res) => {
    const order = await Order.findOne({ orderId: req.params.id, userId: req.user.id }).select('_id status createdAt items vendorItems');
    if (!order) throw new ApiError(404, 'Order not found.');
    if (!['pending', 'processing'].includes(order.status)) {
        throw new ApiError(400, 'Order cannot be cancelled once it has been handed to the delivery partner.');
    }
    const hasDispatchedPart = (order.vendorItems || []).some((vi) =>
        ['shipped', 'out_for_delivery', 'delivered', 'returned'].includes(String(vi?.status || ''))
    );
    if (hasDispatchedPart) {
        throw new ApiError(400, 'Part of this order has already been shipped or delivered and cannot be cancelled.');
    }

    const activeProductIds = [...new Set((order.items || []).map((i) => String(i.productId)).filter(Boolean))];
    if (activeProductIds.length > 0) {
        const nonCancelable = await Product.findOne({ _id: { $in: activeProductIds }, cancelable: false })
            .select('name')
            .lean();
        if (nonCancelable) {
            throw new ApiError(400, `${nonCancelable.name} is marked non-cancelable and cannot be cancelled.`);
        }
    }

    const windowHours = Number((await getSettings()).orders.cancellationTimeLimit || 0);
    if (windowHours > 0 && Date.now() - new Date(order.createdAt).getTime() > windowHours * 3600 * 1000) {
        throw new ApiError(400, `Orders can only be cancelled within ${windowHours} hours of placing them. Please contact support.`);
    }

    const updated = await cancelOrderLifecycle(order._id, {
        role: 'user',
        actorId: req.user.id,
        reason: req.body?.reason,
    });
    const refund = (updated.refunds || [])[updated.refunds.length - 1];
    const message = !refund
        ? 'Order cancelled successfully.'
        : refund.method === 'wallet' && refund.status === 'processed'
            ? `Order cancelled. Rs.${refund.amount} is back in your wallet.`
            : `Order cancelled. A refund of Rs.${refund.amount} has been ${refund.status === 'processed' ? 'started' : 'requested'}.`;
    res.status(200).json(new ApiResponse(200, { status: updated.status, paymentStatus: updated.paymentStatus, refund: refund || null }, message));
});

const normalizeReturnRequest = (requestDoc) => {
    const request = typeof requestDoc?.toObject === 'function' ? requestDoc.toObject() : { ...requestDoc };
    const orderOrderId = request?.orderId?.orderId || '';
    const orderRefId = request?.orderId?._id || request?.orderId || null;
    const rawCode = request?.pickupCode || request?.pickupOtpDebug;
    const pickupCode = request?.status === 'pickup_assigned' && rawCode
        ? String(rawCode)
        : undefined;
    delete request.pickupCode;
    delete request.pickupOtpDebug;
    delete request.pickupOtpHash;
    delete request.pickupOtpExpiry;
    delete request.pickupOtpSentAt;
    delete request.pickupOtpAttempts;
    return {
        ...request,
        id: String(request?._id || ''),
        orderId: orderOrderId || String(orderRefId || ''),
        orderRefId: orderRefId ? String(orderRefId) : null,
        requestDate: request?.createdAt,
        ...(pickupCode ? { pickupCode } : {}),
    };
};

// POST /api/user/returns/images — photos of the item, attached to the next return request.
export const uploadReturnImages = asyncHandler(async (req, res) => {
    const files = Array.isArray(req.files) ? req.files : [];
    if (!files.length) throw new ApiError(400, 'Add at least one photo of the item.');
    try {
        const urls = [];
        for (const file of files) {
            const { url } = await optimizeLocalFileToMediaAndCleanup(file.path, 'returns', { maxWidth: 1600, maxHeight: 1600 });
            urls.push(url);
        }
        res.status(201).json(new ApiResponse(201, { urls }, 'Photos uploaded.'));
    } catch (err) {
        await cleanupLocalFiles(files.map((f) => f.path));
        throw err;
    }
});

// POST /api/user/orders/:id/returns
export const createReturnRequest = asyncHandler(async (req, res) => {
    await ensureReturnIndexes();
    const order = await Order.findOne({ orderId: req.params.id, userId: req.user.id });
    if (!order) throw new ApiError(404, 'Order not found.');

    const requestedVendorId = String(req.body.vendorId || '').trim();
    const orderItems = Array.isArray(order.items) ? order.items : [];
    const orderVendorIds = [...new Set(orderItems.map((item) => String(item?.vendorId || '')).filter(Boolean))];

    let vendorId = requestedVendorId;
    if (!vendorId) {
        if (orderVendorIds.length > 1) {
            throw new ApiError(400, 'vendorId is required for multi-vendor orders.');
        }
        vendorId = orderVendorIds[0] || '';
    }
    if (!vendorId) {
        throw new ApiError(400, 'Unable to resolve vendor for return request.');
    }

    const vendorGroup = (order.vendorItems || []).find((g) => String(g.vendorId) === vendorId);
    const isVendorDelivered = vendorGroup?.status === 'delivered' || order.status === 'delivered';
    if (!isVendorDelivered) {
        throw new ApiError(400, 'Return can only be requested for delivered items.');
    }
    const returnWindowDays = Number((await getSettings()).orders.returnWindowDays ?? 7);
    // Older orders may lack a delivery timestamp; fall back to the last update so the window still closes.
    const deliveredAtRaw = vendorGroup?.deliveredAt || order.deliveredAt || order.updatedAt;
    const deliveredAt = deliveredAtRaw ? new Date(deliveredAtRaw) : null;
    if (deliveredAt && Date.now() > deliveredAt.getTime() + returnWindowDays * 24 * 60 * 60 * 1000) {
        const closed = new Date(deliveredAt.getTime() + returnWindowDays * 24 * 60 * 60 * 1000);
        throw new ApiError(400, `Returns for this order closed on ${closed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} (${returnWindowDays} days after delivery).`);
    }

    const vendorScopedItems = orderItems.filter((item) => String(item?.vendorId || '') === vendorId);
    if (vendorScopedItems.length === 0) {
        throw new ApiError(400, 'Selected vendor has no items in this order.');
    }

    const existingOpen = await ReturnRequest.findOne({
        orderId: order._id,
        userId: req.user.id,
        vendorId,
        status: { $in: ['pending', 'approved', 'pickup_assigned', 'picked_up', 'processing'] },
    });
    if (existingOpen) {
        throw new ApiError(409, 'An active return request already exists for this seller in the selected order.');
    }

    const priorCompleted = await ReturnRequest.find({
        orderId: order._id,
        userId: req.user.id,
        vendorId,
        status: 'completed',
    }).select('items').lean();

    if (priorCompleted.some((r) => !Array.isArray(r.items) || r.items.length === 0)) {
        throw new ApiError(409, 'All items from this seller have already been returned.');
    }

    const returnedQtyByKey = new Map();
    for (const r of priorCompleted) {
        for (const it of r.items || []) {
            const key = `${String(it.productId || '')}::${String(it.variantKey || '')}`;
            returnedQtyByKey.set(key, (returnedQtyByKey.get(key) || 0) + Number(it.quantity || 0));
            const fallbackKey = `${String(it.productId || '')}::*`;
            returnedQtyByKey.set(fallbackKey, (returnedQtyByKey.get(fallbackKey) || 0) + Number(it.quantity || 0));
        }
    }
    const alreadyReturnedFor = (orderItem) => {
        const exactKey = `${String(orderItem.productId || '')}::${String(orderItem.variantKey || '')}`;
        if (returnedQtyByKey.has(exactKey)) return returnedQtyByKey.get(exactKey);
        if (!orderItem.variantKey) return returnedQtyByKey.get(`${String(orderItem.productId || '')}::*`) || 0;
        return 0;
    };

    const requestedItems = Array.isArray(req.body.items) ? req.body.items : [];
    const storeSettings = await getSettings();
    const isTaxExclusive = storeSettings.tax?.taxCalculationMethod !== 'inclusive';
    const matchOrderLine = (it, inputItem) => {
        if (String(it?.productId || '') !== String(inputItem?.productId || '')) return false;
        if (inputItem?.variantKey && String(it?.variantKey || '') !== String(inputItem.variantKey)) return false;
        return true;
    };

    let normalizedItems = [];

    if (requestedItems.length > 0) {
        const aggregatedByLine = new Map();
        for (const inputItem of requestedItems) {
            const productId = String(inputItem?.productId || '');
            const orderItem = vendorScopedItems.find((it) => matchOrderLine(it, inputItem))
                || vendorScopedItems.find((it) => String(it?.productId || '') === productId);
            if (!orderItem) {
                throw new ApiError(400, `Product ${productId} is not valid for this return request.`);
            }

            const requestedQty = Number(inputItem?.quantity || 0);
            if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
                throw new ApiError(400, `Invalid quantity for ${orderItem.name || productId}.`);
            }

            const lineKey = `${String(orderItem.productId || '')}::${String(orderItem.variantKey || '')}`;
            const existing = aggregatedByLine.get(lineKey);
            const nextQty = (existing ? existing.quantity : 0) + requestedQty;
            const remainingQty = Math.max(0, Number(orderItem?.quantity || 0) - alreadyReturnedFor(orderItem));
            if (remainingQty <= 0) {
                throw new ApiError(409, `${orderItem.name || 'Item'} has already been returned.`);
            }
            if (nextQty > remainingQty) {
                throw new ApiError(400, `Invalid quantity for ${orderItem.name || productId}. Max returnable: ${remainingQty}.`);
            }

            const reason = String(inputItem?.reason || req.body.reason || '').trim();
            aggregatedByLine.set(lineKey, {
                productId: orderItem.productId,
                name: orderItem.name,
                quantity: nextQty,
                reason: existing?.reason || reason,
                ...(orderItem.variant !== undefined ? { variant: orderItem.variant } : {}),
                ...(orderItem.variantKey ? { variantKey: orderItem.variantKey } : {}),
            });
        }
        normalizedItems = [...aggregatedByLine.values()];
    } else {
        normalizedItems = vendorScopedItems
            .map((item) => {
                const remainingQty = Math.max(0, Number(item.quantity || 1) - alreadyReturnedFor(item));
                if (remainingQty <= 0) return null;
                return {
                    productId: item.productId,
                    name: item.name,
                    quantity: remainingQty,
                    reason: String(req.body.reason || '').trim(),
                    ...(item.variant !== undefined ? { variant: item.variant } : {}),
                    ...(item.variantKey ? { variantKey: item.variantKey } : {}),
                };
            })
            .filter(Boolean);
        if (normalizedItems.length === 0) {
            throw new ApiError(409, 'All items from this seller have already been returned.');
        }
    }

    const returnProductIds = [...new Set(normalizedItems.map((i) => String(i.productId)).filter(Boolean))];
    if (returnProductIds.length > 0) {
        const nonReturnable = await Product.findOne({ _id: { $in: returnProductIds }, returnable: false })
            .select('name')
            .lean();
        if (nonReturnable) {
            throw new ApiError(400, `${nonReturnable.name} is marked non-returnable.`);
        }
    }

    const orderSubtotal = Math.max(0, Number(order.subtotal || 0));
    const couponRatio = orderSubtotal > 0
        ? Math.max(0, 1 - Math.min(Number(order.discount || 0), orderSubtotal) / orderSubtotal)
        : 1;

    const rawRefundAmount = normalizedItems.reduce((sum, item) => {
        const orderItem = vendorScopedItems.find((it) => matchOrderLine(it, item))
            || vendorScopedItems.find((it) => String(it?.productId || '') === String(item.productId || ''));
        const unitPrice = Number(orderItem?.price || 0);
        const lineNet = unitPrice * Number(item.quantity || 0) * couponRatio;
        const taxRate = Number(orderItem?.taxRate ?? storeSettings.tax?.defaultTaxRate ?? 0);
        const lineTax = isTaxExclusive ? (lineNet * Math.max(0, taxRate)) / 100 : 0;
        return sum + lineNet + lineTax;
    }, 0);
    const refundAmount = Math.min(Number(order.total || rawRefundAmount), rawRefundAmount);

    let request;
    try {
        request = await ReturnRequest.create({
            orderId: order._id,
            userId: req.user.id,
            vendorId,
            items: normalizedItems,
            reason: String(req.body.reason || '').trim(),
            status: 'pending',
            refundAmount: Number(refundAmount.toFixed(2)),
            refundStatus: 'pending',
            images: req.body.images,
        });
    } catch (createErr) {
        if (createErr?.code === 11000) {
            throw new ApiError(409, 'A return request already exists for this seller in the selected order.');
        }
        throw createErr;
    }

    const admins = await Admin.find({ isActive: true }).select('_id').lean();
    await Promise.all(
        admins.map((admin) =>
            createNotification({
                recipientId: admin._id,
                recipientType: 'admin',
                title: 'New Return Request',
                message: `Order ${order.orderId} has a new return request awaiting review.`,
                type: 'order',
                data: {
                    returnRequestId: String(request._id),
                    orderId: String(order.orderId),
                    vendorId: String(vendorId),
                },
            })
        )
    );

    await createNotification({
        recipientId: vendorId,
        recipientType: 'vendor',
        title: 'New Return Request',
        message: `Order ${order.orderId} has a return request from customer.`,
        type: 'order',
        data: {
            returnRequestId: String(request._id),
            orderId: String(order.orderId),
        },
    });

    const populated = await ReturnRequest.findById(request._id)
        .populate('orderId', 'orderId total createdAt')
        .populate('vendorId', 'storeName email');

    emitReturnRealtime(populated, { event: 'return_created', order });
    emitOrderRealtime(order, { event: 'return_requested', vendorId });

    res.status(201).json(new ApiResponse(201, normalizeReturnRequest(populated), 'Return request submitted successfully.'));
});

// GET /api/user/returns
export const getUserReturnRequests = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, status, orderId } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const filter = { userId: req.user.id };
    if (status && status !== 'all') filter.status = status;
    if (orderId) {
        if (mongoose.isValidObjectId(orderId)) {
            filter.orderId = orderId;
        } else {
            const matchedOrder = await Order.findOne({ orderId: String(orderId).trim(), userId: req.user.id }).select('_id').lean();
            filter.orderId = matchedOrder ? matchedOrder._id : null;
        }
    }

    const [requests, total] = await Promise.all([
        ReturnRequest.find(filter)
            .select('+pickupCode +pickupOtpDebug')
            .populate('orderId', 'orderId total createdAt')
            .populate('vendorId', 'storeName email')
            .populate('deliveryBoyId', 'name phone avatar vehicleType vehicleNumber')
            .sort({ createdAt: -1 })
            .skip((numericPage - 1) * numericLimit)
            .limit(numericLimit),
        ReturnRequest.countDocuments(filter),
    ]);

    res.status(200).json(new ApiResponse(200, {
        returnRequests: requests.map(normalizeReturnRequest),
        pagination: {
            total,
            page: numericPage,
            limit: numericLimit,
            pages: Math.ceil(total / numericLimit),
        },
    }, 'Return requests fetched.'));
});

// GET /api/user/returns/:id
export const getUserReturnRequestById = asyncHandler(async (req, res) => {
    const request = await ReturnRequest.findOne({ _id: req.params.id, userId: req.user.id })
        .select('+pickupCode +pickupOtpDebug')
        .populate('orderId', 'orderId total createdAt')
        .populate('vendorId', 'storeName email')
        .populate('deliveryBoyId', 'name phone avatar vehicleType vehicleNumber');
    if (!request) throw new ApiError(404, 'Return request not found.');
    res.status(200).json(new ApiResponse(200, normalizeReturnRequest(request), 'Return request fetched.'));
});

/**
 * @desc    Rate the delivery partner for an order
 * @route   POST /api/user/orders/:id/rate-delivery
 * @access  Private (Customer)
 */
export const rateDeliveryBoy = asyncHandler(async (req, res) => {
    const numericRating = Number(req.body?.rating);
    const comment = String(req.body?.comment || '').trim().slice(0, 500);
    const orderId = req.params.id;

    if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5) {
        throw new ApiError(400, 'Rating must be between 1 and 5.');
    }

    const order = await Order.findOne({
        $or: [{ orderId: orderId }, { _id: mongoose.isValidObjectId(orderId) ? orderId : null }],
        userId: req.user.id
    });

    if (!order) throw new ApiError(404, 'Order not found.');
    if (order.status !== 'delivered') {
        throw new ApiError(400, 'Can only rate delivery for delivered orders.');
    }
    const assignedRiderId = order.deliveryBoyId
        || (order.vendorItems || []).find((vi) => vi.deliveryBoyId)?.deliveryBoyId;
    if (!assignedRiderId) {
        throw new ApiError(400, 'No delivery partner assigned to this order.');
    }
    if (order.deliveryRating?.rating) {
        throw new ApiError(400, 'You have already rated the delivery for this order.');
    }

    const boy = await DeliveryBoy.findById(assignedRiderId).select('_id');
    if (!boy) throw new ApiError(404, 'Delivery partner not found.');

    // Save the rating only if none exists yet (guards against double submits).
    const saved = await Order.updateOne(
        { _id: order._id, 'deliveryRating.rating': { $exists: false } },
        { $set: { deliveryRating: { rating: numericRating, comment, ratedAt: new Date() } } },
    );
    if (!saved.modifiedCount) {
        throw new ApiError(400, 'You have already rated the delivery for this order.');
    }

    // Average over the ratings this rider actually received (not their delivery count).
    const [stats] = await Order.aggregate([
        {
            $match: {
                'deliveryRating.rating': { $gte: 1 },
                $or: [{ deliveryBoyId: boy._id }, { 'vendorItems.deliveryBoyId': boy._id }],
            },
        },
        { $group: { _id: null, avg: { $avg: '$deliveryRating.rating' }, count: { $sum: 1 } } },
    ]);
    const rating = Number(Number(stats?.avg || numericRating).toFixed(2));
    await DeliveryBoy.updateOne({ _id: boy._id }, { $set: { rating, ratingCount: Number(stats?.count || 1) } });

    res.status(200).json(new ApiResponse(200, { rating }, 'Delivery partner rated successfully.'));
});
