import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Review from '../../../models/Review.model.js';
import Product from '../../../models/Product.model.js';
import Order from '../../../models/Order.model.js';
import mongoose from 'mongoose';
import { createNotification } from '../../../services/notification.service.js';
import { getSettings } from '../../../services/settings.service.js';
import { syncProductAndVendorReviewStats } from '../../../services/reviewAggregate.service.js';

// GET /api/user/reviews/product/:productId
export const getProductReviews = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.productId)) throw new ApiError(400, 'Invalid product.');
    const { sort = 'newest', page = 1, limit = 10 } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.min(100, Math.max(1, Number(limit) || 10));
    const skip = (numericPage - 1) * numericLimit;

    const sortMap = {
        newest: { createdAt: -1 },
        oldest: { createdAt: 1 },
        'highest-rating': { rating: -1 },
        'lowest-rating': { rating: 1 },
        'most-helpful': { helpfulCount: -1 },
    };

    // Admin → Settings → Reviews: what shoppers see.
    const { features, reviews: reviewSettings } = await getSettings();
    if (!features.reviewsEnabled) {
        return res.status(200).json(new ApiResponse(200, { reviews: [], total: 0, page: 1, pages: 0, disabled: true }, 'Reviews are turned off.'));
    }
    const filter = { productId: req.params.productId, isApproved: true, isHidden: { $ne: true } };
    if (reviewSettings.displaySettings?.verifiedOnly) filter.isVerifiedPurchase = true;
    if (reviewSettings.displaySettings?.withPhotosOnly) filter['images.0'] = { $exists: true };

    const [reviews, total] = await Promise.all([
        Review.find(filter)
            .populate('userId', 'name avatar')
            .sort(sortMap[sort] || { createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Review.countDocuments(filter),
    ]);
    res.status(200).json(new ApiResponse(200, { reviews, total, page: numericPage, pages: Math.ceil(total / numericLimit) }, 'Reviews fetched.'));
});

const deliveredPurchaseFilter = (userId, productId, vendorId = null) => ({
    userId,
    'items.productId': productId,
    $or: [
        { status: 'delivered' },
        ...(vendorId
            ? [{ vendorItems: { $elemMatch: { vendorId, status: 'delivered' } } }]
            : [{ vendorItems: { $elemMatch: { status: 'delivered', 'items.productId': productId } } }]),
    ],
});

// POST /api/user/reviews
export const addReview = asyncHandler(async (req, res) => {
    const { productId, orderId, rating, images } = req.body;
    const title = String(req.body.title || '').trim().slice(0, 120);
    const comment = String(req.body.comment || '').trim();
    if (comment.length < 10) throw new ApiError(400, 'Please write at least 10 characters.');
    if (comment.length > 2000) throw new ApiError(400, 'Review is too long (max 2000 characters).');

    const { features, reviews: reviewSettings } = await getSettings();
    if (!features.reviewsEnabled) throw new ApiError(403, 'Reviews are turned off.');
    const rate = Number(rating);
    if (!Number.isInteger(rate) || rate < 1 || rate > 5) throw new ApiError(400, 'Rating must be between 1 and 5.');

    // Verify purchase
    if (!mongoose.isValidObjectId(productId)) throw new ApiError(400, 'Invalid product.');
    const product = await Product.findById(productId).select('vendorId name').lean();
    if (!product) throw new ApiError(404, 'Product not found.');
    const purchase = deliveredPurchaseFilter(req.user.id, productId, product.vendorId);
    const order = mongoose.isValidObjectId(orderId)
        ? await Order.findOne({ _id: orderId, ...purchase })
        : await Order.findOne(purchase).sort({ createdAt: -1 });
    if (!order && reviewSettings.purchaseRequired !== false) {
        throw new ApiError(403, 'You can only review products you have purchased and received.');
    }

    const existing = await Review.findOne({ productId, userId: req.user.id });
    if (existing) throw new ApiError(409, 'You have already reviewed this product.');

    const autoApprove = reviewSettings.moderationMode === 'auto';
    const review = await Review.create({
        productId,
        userId: req.user.id,
        orderId: order?._id,
        rating: rate,
        title,
        comment,
        images: Array.isArray(images) ? images.filter((u) => typeof u === 'string').slice(0, 5) : [],
        isVerifiedPurchase: Boolean(order),
        isApproved: autoApprove,
    });
    if (autoApprove) await syncProductAndVendorReviewStats(productId);

    if (product?.vendorId) {
        createNotification({
            recipientId: product.vendorId,
            recipientType: 'vendor',
            title: 'New product review',
            message: autoApprove
                ? `${rate}★ on ${product.name} (published).`
                : `${rate}★ on ${product.name}. It will show on your store once the marketplace approves it.`,
            type: 'system',
            data: { reviewId: String(review._id), productId: String(productId) },
        }).catch(() => {});
    }
    res.status(201).json(new ApiResponse(201, review, autoApprove ? 'Review published.' : 'Review submitted and pending approval.'));
});

// GET /api/user/reviews/eligibility/:productId
// Tells the product page whether this shopper may review, so the form is
// shown only when a submit would succeed.
export const getReviewEligibility = asyncHandler(async (req, res) => {
    const { productId } = req.params;
    if (!mongoose.isValidObjectId(productId)) throw new ApiError(400, 'Invalid product.');
    const { features, reviews: reviewSettings } = await getSettings();
    if (!features.reviewsEnabled) {
        return res.status(200).json(new ApiResponse(200, { canReview: false, reason: 'disabled' }, 'Reviews are turned off.'));
    }

    const existing = await Review.findOne({ productId, userId: req.user.id }).lean();
    if (existing) {
        const state = existing.isHidden ? 'hidden' : existing.isApproved ? 'published' : 'pending';
        return res.status(200).json(new ApiResponse(200, { canReview: false, reason: 'already_reviewed', state, review: existing }, 'Already reviewed.'));
    }

    const product = await Product.findById(productId).select('vendorId').lean();
    const order = await Order.findOne(deliveredPurchaseFilter(req.user.id, productId, product?.vendorId))
        .sort({ createdAt: -1 })
        .select('_id')
        .lean();
    if (!order && reviewSettings.purchaseRequired !== false) {
        return res.status(200).json(new ApiResponse(200, { canReview: false, reason: 'not_delivered' }, 'Purchase required.'));
    }
    res.status(200).json(new ApiResponse(200, { canReview: true, orderId: order?._id || null, verified: Boolean(order) }, 'Can review.'));
});

// POST /api/user/reviews/:id/helpful
export const voteHelpful = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid review ID.');
    const review = await Review.findByIdAndUpdate(req.params.id, { $inc: { helpfulCount: 1 } }, { new: true });
    if (!review) throw new ApiError(404, 'Review not found.');
    res.status(200).json(new ApiResponse(200, review, 'Vote recorded.'));
});
