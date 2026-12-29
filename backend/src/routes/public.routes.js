import { Router } from 'express';
import mongoose from 'mongoose';
import asyncHandler from '../utils/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiError from '../utils/ApiError.js';
import Product from '../models/Product.model.js';
import Category from '../models/Category.model.js';
import Brand from '../models/Brand.model.js';
import Vendor from '../models/Vendor.model.js';
import Coupon from '../models/Coupon.model.js';
import Banner from '../models/Banner.model.js';
import Campaign from '../models/Campaign.model.js';
import { quoteShipping, PRODUCT_SHIPPING_FIELDS, VENDOR_SHIPPING_FIELDS } from '../services/vendorShipping.service.js';
import { INDIAN_STATES, lookupPincode } from '../services/pincode.service.js';
import { cacheResponse } from '../middlewares/responseCache.js';
import { getSettings, publicView, computeLineTax, productTaxRate } from '../services/settings.service.js';
import { DEFAULT_POLICIES } from '../constants/defaultPolicies.js';
import { notInHiddenCatalog } from '../services/catalogVisibility.service.js';
import {
    applyCampaignPricing,
    campaignsForProducts,
    discountedPrice,
    getCampaignPricingVersion,
    liveCampaigns,
} from '../services/campaignPricing.service.js';


const router = Router();
const listCache = cacheResponse({
    ttlSeconds: 30,
    maxEntries: 1000,
    tags: ['products'],
    transform: applyCampaignPricing,
    versionGetter: getCampaignPricingVersion,
});
const detailCache = cacheResponse({
    ttlSeconds: 60,
    maxEntries: 1000,
    tags: ['products', 'vendors', 'campaigns'],
    transform: applyCampaignPricing,
    versionGetter: getCampaignPricingVersion,
});
const catalogCache = cacheResponse({
    ttlSeconds: 300,
    maxEntries: 200,
    tags: ['catalog'],
});
const marketingCache = cacheResponse({
    ttlSeconds: 120,
    maxEntries: 300,
    tags: ['marketing', 'products'],
    transform: applyCampaignPricing,
    versionGetter: getCampaignPricingVersion,
});
const policyCache = cacheResponse({
    ttlSeconds: 120,
    maxEntries: 20,
    tags: ['policies'],
});
const PRODUCT_LIST_SELECT = '-faqs -relatedProducts -seoTitle -seoDescription -dimensions -weightGrams -shippingRules -hsnCode -warrantyPeriod -guaranteePeriod -__v';
const PRODUCT_LITE_SELECT = `${PRODUCT_LIST_SELECT} -description -tags`;

const APPROVED_VENDORS_TTL_MS = 15_000;
let approvedVendorCache = null;
let approvedVendorCachedAt = 0;
let approvedVendorInFlight = null;

// What customers may see and buy: active, not hidden by seller/admin, sold by an approved seller.
const approvedVendorIds = async () => {
    const now = Date.now();
    if (approvedVendorCache && now - approvedVendorCachedAt < APPROVED_VENDORS_TTL_MS) {
        return approvedVendorCache;
    }
    if (approvedVendorInFlight) return approvedVendorInFlight;
    approvedVendorInFlight = Vendor.find({ status: 'approved' })
        .select('_id')
        .lean()
        .then((rows) => {
            approvedVendorCache = rows.map((v) => v._id);
            approvedVendorCachedAt = Date.now();
            return approvedVendorCache;
        })
        .finally(() => {
            approvedVendorInFlight = null;
        });
    return approvedVendorInFlight;
};
// Listings also drop sold-out items when Admin → Settings → Products says "hide".
const visibleProducts = async (extra = {}, { listing = true } = {}) => {
    const hideSoldOut = listing && (await getSettings()).products.outOfStockBehavior === 'hide';
    return {
        isActive: true,
        isVisible: { $ne: false },
        vendorId: { $in: await approvedVendorIds() },
        ...(hideSoldOut ? { stock: { $ne: 'out_of_stock' } } : {}),
        // Switched-off categories and brands take their products with them.
        ...(await notInHiddenCatalog()),
        ...extra,
    };
};
const EXCLUSIVE_SALE_CAMPAIGN_TYPES = ['flash_sale', 'daily_deal', 'special_offer', 'festival'];

// Allowlist: anything not listed here (email, phone, address, documents,
// shipping settings, earnings...) never leaves the server on public routes.
const PUBLIC_VENDOR_SELECT = 'storeName storeLogo storeDescription rating reviewCount isVerified documentsVerifiedAt address.city';

const toPublicVendor = (vendor) => ({
    _id: vendor._id,
    storeName: vendor.storeName,
    storeLogo: vendor.storeLogo,
    storeDescription: vendor.storeDescription,
    rating: vendor.rating,
    reviewCount: vendor.reviewCount,
    // Older sellers confirmed their email; newer ones get the badge once an admin checks their PAN / GSTIN.
    isVerified: Boolean(vendor.isVerified || vendor.documentsVerifiedAt),
    city: vendor.address?.city,
});

const normalizeVariantPart = (value) => String(value || '').trim().toLowerCase();
const normalizeVariantKey = (key) => String(key || '').trim().toLowerCase();

const toVariantPriceEntries = (variantPrices) => {
    if (!variantPrices) return [];
    if (variantPrices instanceof Map) return Array.from(variantPrices.entries());
    if (typeof variantPrices === 'object') return Object.entries(variantPrices);
    return [];
};

const resolveVariantPrice = (product, selectedVariant) => {
    const basePrice = Number(product?.price);
    if (!Number.isFinite(basePrice) || basePrice < 0) return 0;

    const selectionEntries = Object.entries(selectedVariant || {})
        .map(([axis, value]) => [String(axis || '').trim(), String(value || '').trim()])
        .filter(([axis, value]) => axis && value);

    const dynamicKey = selectionEntries.length
        ? selectionEntries
            .map(([axis, value]) => `${normalizeVariantPart(axis)}=${normalizeVariantPart(value)}`)
            .sort()
            .join('|')
        : '';

    const size = normalizeVariantPart(selectedVariant?.size);
    const color = normalizeVariantPart(selectedVariant?.color);
    
    const priceEntries = toVariantPriceEntries(product?.variants?.prices);
    const targetEntries = priceEntries;

    if (!targetEntries.length || (!dynamicKey && !size && !color)) return basePrice;

    const candidateKeys = [
        dynamicKey || null,
        `${size}|${color}`,
        `${size}-${color}`,
        `${size}_${color}`,
        `${size}:${color}`,
        size && !color ? size : null,
        color && !size ? color : null,
    ].filter(Boolean);

    for (const candidate of candidateKeys) {
        if (!candidate) continue;
        const exact = targetEntries.find(([rawKey]) => String(rawKey).trim() === candidate);
        if (exact) {
            const price = Number(exact[1]);
            if (Number.isFinite(price) && price >= 0) return price;
        }

        const normalized = targetEntries.find(
            ([rawKey]) => normalizeVariantKey(rawKey) === normalizeVariantKey(candidate)
        );
        if (normalized) {
            const price = Number(normalized[1]);
            if (Number.isFinite(price) && price >= 0) return price;
        }
    }

    return basePrice;
};

const activeCampaignWindowQuery = (now = new Date()) => ({
    isActive: true,
    $and: [
        { $or: [{ startDate: null }, { startDate: { $exists: false } }, { startDate: { $lte: now } }] },
        { $or: [{ endDate: null }, { endDate: { $exists: false } }, { endDate: { $gte: now } }] }
    ]
});

const collectCampaignProductIds = (campaigns = []) => {
    const idSet = new Set();
    campaigns.forEach((campaign) => {
        const ids = Array.isArray(campaign?.productIds) ? campaign.productIds : [];
        ids.forEach((value) => {
            const normalized = String(value || '').trim();
            if (/^[a-fA-F0-9]{24}$/.test(normalized)) {
                idSet.add(normalized);
            }
        });
    });
    return [...idSet];
};

const getActiveSaleProductIds = async (type = null) => {
    if (!type) {
        return collectCampaignProductIds(await liveCampaigns());
    }
    const now = new Date();
    const query = {
        ...activeCampaignWindowQuery(now),
        type: String(type || '').trim(),
    };

    const campaigns = await Campaign.find(query)
        .select('productIds')
        .lean();

    return collectCampaignProductIds(campaigns);
};

// GET /api/products — list with filters
const listProducts = asyncHandler(async (req, res) => {
    const {
        page = 1,
        limit = 12,
        category,
        brand,
        vendor,
        search,
        q,
        sort = 'newest',
        flashSale,
        isNewArrival,
        minPrice,
        maxPrice,
        minRating
    } = req.query;
    const numericPage = Math.max(Number(page) || 1, 1);
    const numericLimit = Math.min(Math.max(Number(limit) || 12, 1), 100);
    const skip = (numericPage - 1) * numericLimit;
    const filter = await visibleProducts();

    if (category) {
        const categoryId = String(category);
        if (!mongoose.isValidObjectId(categoryId)) {
            return res.status(200).json(new ApiResponse(200, { products: [], total: 0, page: numericPage, pages: 0 }, 'Products fetched.'));
        }
        const childCategories = await Category.find({ parentId: categoryId }).select('_id').lean();
        const categoryIds = [categoryId, ...childCategories.map((cat) => String(cat._id))];
        filter.categoryId = { $in: categoryIds };
    }
    if (brand) {
        if (!mongoose.isValidObjectId(String(brand))) {
            return res.status(200).json(new ApiResponse(200, { products: [], total: 0, page: numericPage, pages: 0 }, 'Products fetched.'));
        }
        filter.brandId = brand;
    }
    if (vendor) {
        const vendorStr = String(vendor);
        if (!mongoose.isValidObjectId(vendorStr)) {
            return res.status(200).json(new ApiResponse(200, { products: [], total: 0, page: numericPage, pages: 0 }, 'Products fetched.'));
        }
        const approvedIds = await approvedVendorIds();
        if (!approvedIds.some((id) => String(id) === vendorStr)) {
            return res.status(200).json(new ApiResponse(200, { products: [], total: 0, page: numericPage, pages: 0 }, 'Products fetched.'));
        }
        filter.vendorId = vendor;
    }
    if (flashSale === 'true') {
        const flashSaleCampaignProductIds = (await getSettings()).features.flashSaleEnabled ? await getActiveSaleProductIds('flash_sale') : [];
        if (flashSaleCampaignProductIds.length) {
            filter.$or = [{ flashSale: true }, { _id: { $in: flashSaleCampaignProductIds } }];
        } else {
            filter.flashSale = true;
        }
    }
    if (isNewArrival === 'true') filter.isNewArrival = true;
    const minP = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : NaN;
    const maxP = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : NaN;
    if (Number.isFinite(minP) || Number.isFinite(maxP)) {
        filter.price = { ...(Number.isFinite(minP) && { $gte: minP }), ...(Number.isFinite(maxP) && { $lte: maxP }) };
    }
    const minR = minRating !== undefined && minRating !== '' ? Number(minRating) : NaN;
    if (Number.isFinite(minR)) filter.rating = { $gte: minR };
    const searchQuery = String(search || q || '').trim();
    if (searchQuery) filter.$text = { $search: searchQuery };

    const sortMap = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, 'price-asc': { price: 1 }, 'price-desc': { price: -1 }, popular: { reviewCount: -1 }, rating: { rating: -1 } };

    const selectFields = req.query.lite === '1' || req.query.lite === 'true'
        ? PRODUCT_LITE_SELECT
        : PRODUCT_LIST_SELECT;

    const [products, total] = await Promise.all([
        Product.find(filter)
            .select(selectFields)
            .populate('categoryId', 'name')
            .populate('brandId', 'name')
            .populate('vendorId', 'storeName')
            .sort(sortMap[sort] || { createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Product.countDocuments(filter),
    ]);

    res.status(200).json(new ApiResponse(200, { products, total, page: numericPage, pages: Math.ceil(total / numericLimit) }, 'Products fetched.'));
});

router.get('/products', listCache, listProducts);

// Flash Sale products
const getFlashSaleProducts = asyncHandler(async (req, res) => {
    const flashSaleProductIds = (await getSettings()).features.flashSaleEnabled ? await getActiveSaleProductIds('flash_sale') : [];
    if (!flashSaleProductIds.length) {
        return res.status(200).json(new ApiResponse(200, [], 'Flash sale products.'));
    }

    const products = await Product.find(await visibleProducts({ _id: { $in: flashSaleProductIds } }))
        .select(PRODUCT_LIST_SELECT)
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
    res.status(200).json(new ApiResponse(200, products, 'Flash sale products.'));
});
router.get('/flash-sale', marketingCache, getFlashSaleProducts);

// New Arrivals
const getNewArrivalsProducts = asyncHandler(async (req, res) => {
    const {
        page = 1,
        limit = 20,
        sort = 'newest',
        search,
        q,
        minPrice,
        maxPrice,
        minRating,
    } = req.query;

    const numericPage = Math.max(Number(page) || 1, 1);
    const numericLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const skip = (numericPage - 1) * numericLimit;

    const filter = await visibleProducts({ isNewArrival: true });
    const searchQuery = String(search || q || '').trim();
    if (searchQuery) filter.$text = { $search: searchQuery };
    const minP = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : NaN;
    const maxP = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : NaN;
    if (Number.isFinite(minP) || Number.isFinite(maxP)) {
        filter.price = {
            ...(Number.isFinite(minP) ? { $gte: minP } : {}),
            ...(Number.isFinite(maxP) ? { $lte: maxP } : {}),
        };
    }
    const minR = minRating !== undefined && minRating !== '' ? Number(minRating) : NaN;
    if (Number.isFinite(minR)) {
        filter.rating = { $gte: minR };
    }

    const sortMap = {
        newest: { createdAt: -1 },
        oldest: { createdAt: 1 },
        'price-asc': { price: 1 },
        'price-desc': { price: -1 },
        popular: { reviewCount: -1 },
        rating: { rating: -1 },
    };

    const [products, total] = await Promise.all([
        Product.find(filter)
            .select(PRODUCT_LIST_SELECT)
            .populate('categoryId', 'name')
            .populate('brandId', 'name')
            .populate('vendorId', 'storeName')
            .sort(sortMap[sort] || sortMap.newest)
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Product.countDocuments(filter),
    ]);

    res.status(200).json(new ApiResponse(200, {
        products,
        total,
        page: numericPage,
        pages: Math.ceil(total / numericLimit),
    }, 'New arrivals fetched.'));
});
router.get('/new-arrivals', listCache, getNewArrivalsProducts);

// Popular products
const getPopularProducts = asyncHandler(async (req, res) => {
    const filter = await visibleProducts();

    const products = await Product.find(filter)
        .select(PRODUCT_LIST_SELECT)
        .sort({ reviewCount: -1, rating: -1, createdAt: -1 })
        .limit(10)
        .lean();
    res.status(200).json(new ApiResponse(200, products, 'Popular products.'));
});
router.get('/popular', marketingCache, getPopularProducts);

// Similar products
const getSimilarProducts = asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Product not found.');
    const product = await Product.findById(req.params.id).select('_id categoryId').lean();
    if (!product) throw new ApiError(404, 'Product not found.');
    const similarFilter = await visibleProducts({ _id: { $ne: product._id }, categoryId: product.categoryId });
    const similar = await Product.find(similarFilter)
        .select(PRODUCT_LIST_SELECT)
        .sort({ createdAt: -1 })
        .limit(6)
        .lean();
    res.status(200).json(new ApiResponse(200, similar, 'Similar products.'));
});
router.get('/similar/:id', detailCache, getSimilarProducts);

const getProductDetail = asyncHandler(async (req, res) => {
    if (!/^[a-fA-F0-9]{24}$/.test(String(req.params.id))) throw new ApiError(404, 'Product not found.');
    const product = await Product.findOne(await visibleProducts({ _id: req.params.id }, { listing: false }))
        .populate('categoryId', 'name')
        .populate('brandId', 'name')
        .populate('vendorId', 'storeName storeLogo rating')
        .lean();
    if (!product) throw new ApiError(404, 'Product not found.');
    res.status(200).json(new ApiResponse(200, product, 'Product detail.'));
});

// GET /api/products/:id
router.get('/products/:id', detailCache, getProductDetail);

// GET /api/categories/all (public)
router.get('/categories/all', catalogCache, asyncHandler(async (req, res) => {
    const categories = await Category.find({ isActive: true })
        .select('-__v')
        .sort({ order: 1, name: 1 })
        .lean();
    res.status(200).json(new ApiResponse(200, categories, 'Categories fetched.'));
}));

// GET /api/brands/all (public)
router.get('/brands/all', catalogCache, asyncHandler(async (req, res) => {
    const brands = await Brand.find({ isActive: true }).select('-__v').sort({ name: 1 }).lean();
    res.status(200).json(new ApiResponse(200, brands, 'Brands fetched.'));
}));

// GET /api/vendors/all (public)
router.get('/vendors/all', detailCache, asyncHandler(async (req, res) => {
    const { page = 1, limit = 50, search } = req.query;
    const numericPage = Math.max(parseInt(page, 10) || 1, 1);
    const numericLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const skip = (numericPage - 1) * numericLimit;
    // Public list only ever shows approved stores; admins use /admin/vendors.
    const filter = { status: 'approved' };

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
        const safeRegex = new RegExp(trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.storeName = safeRegex;
    }

    const [vendors, total] = await Promise.all([
        Vendor.find(filter)
            .select(PUBLIC_VENDOR_SELECT)
            .sort({ rating: -1, reviewCount: -1, createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Vendor.countDocuments(filter),
    ]);

    res.status(200).json(new ApiResponse(200, {
        vendors: vendors.map(toPublicVendor),
        total,
        page: numericPage,
        pages: Math.ceil(total / numericLimit)
    }, 'Vendors fetched.'));
}));

// GET /api/vendors/:id (public)
router.get('/vendors/:id', detailCache, asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Vendor not found.');
    const vendor = await Vendor.findOne({
        _id: req.params.id,
        status: 'approved',
    }).select(PUBLIC_VENDOR_SELECT).lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    res.status(200).json(new ApiResponse(200, toPublicVendor(vendor), 'Vendor detail fetched.'));
}));

// GET /api/vendors/:id/products (public)
router.get('/vendors/:id/products', listCache, asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Vendor not found.');
    const { page = 1, limit = 20, sort = 'newest' } = req.query;
    const numericPage = Math.max(parseInt(page, 10) || 1, 1);
    const numericLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const skip = (numericPage - 1) * numericLimit;

    const sortMap = {
        newest: { createdAt: -1 },
        oldest: { createdAt: 1 },
        'price-asc': { price: 1 },
        'price-desc': { price: -1 },
        popular: { reviewCount: -1 },
        rating: { rating: -1 },
    };

    const vendor = await Vendor.findOne({
        _id: req.params.id,
        status: 'approved',
    }).select('_id').lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const filter = await visibleProducts({ vendorId: req.params.id });
    const selectFields = req.query.lite === '1' || req.query.lite === 'true'
        ? PRODUCT_LITE_SELECT
        : PRODUCT_LIST_SELECT;

    const [products, total] = await Promise.all([
        Product.find(filter)
            .select(selectFields)
            .populate('categoryId', 'name')
            .populate('brandId', 'name')
            .populate('vendorId', 'storeName')
            .sort(sortMap[sort] || { createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Product.countDocuments(filter),
    ]);

    res.status(200).json(new ApiResponse(200, {
        products,
        total,
        page: numericPage,
        pages: Math.ceil(total / numericLimit)
    }, 'Vendor products fetched.'));
}));

// POST /api/coupons/validate
router.post('/coupons/validate', asyncHandler(async (req, res) => {
    if (!(await getSettings()).features.couponCodesEnabled) throw new ApiError(400, 'Coupon codes are not available right now.');
    const rawCode = String(req.body?.code || '').trim();
    const cartTotal = Number(req.body?.cartTotal);

    if (!rawCode) {
        throw new ApiError(400, 'Coupon code is required.');
    }
    if (!Number.isFinite(cartTotal) || cartTotal < 0) {
        throw new ApiError(400, 'Cart total must be a valid non-negative number.');
    }

    const coupon = await Coupon.findOne({ code: rawCode.toUpperCase(), isActive: true }).lean();
    if (!coupon) throw new ApiError(400, 'Invalid coupon code.');
    if (coupon.startsAt && coupon.startsAt > Date.now()) throw new ApiError(400, 'Coupon is not active yet.');
    if (coupon.expiresAt && coupon.expiresAt < Date.now()) throw new ApiError(400, 'Coupon has expired.');
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) throw new ApiError(400, 'Coupon usage limit reached.');
    if (cartTotal < coupon.minOrderValue) throw new ApiError(400, `Minimum order value for this coupon is Rs.${coupon.minOrderValue}.`);

    let discount = 0;
    if (coupon.type === 'percentage') {
        discount = (cartTotal * coupon.value) / 100;
        if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
    } else if (coupon.type === 'fixed') {
        discount = coupon.value;
    }
    discount = Math.round(Math.max(0, Math.min(discount, cartTotal)) * 100) / 100;

    res.status(200).json(new ApiResponse(200, { coupon: { code: coupon.code, type: coupon.type, value: coupon.value }, discount }, 'Coupon is valid.'));
}));

// GET /api/coupons/available
router.get('/coupons/available', marketingCache, asyncHandler(async (req, res) => {
    const now = new Date();
    const coupons = await Coupon.find({
        isActive: true,
        $and: [
            { $or: [{ startsAt: null }, { startsAt: { $exists: false } }, { startsAt: { $lte: now } }] },
            { $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gte: now } }] }
        ]
    })
        .select('code name type value minOrderValue maxDiscount expiresAt usageLimit usedCount')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean();

    res.status(200).json(new ApiResponse(200, coupons, 'Available coupons fetched.'));
}));

// POST /api/shipping/estimate — cart & checkout. { items, shippingAddress, shippingOption, paymentMethod, couponType }
router.post('/shipping/estimate', asyncHandler(async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
    const productIds = items
        .map((item) => String(item?.productId || '').trim())
        .filter((id) => /^[a-fA-F0-9]{24}$/.test(id));
    if (!productIds.length) {
        return res.status(200).json(new ApiResponse(200, { shipping: 0, byVendor: {}, details: {}, deliverable: true, methods: ['standard'] }, 'Shipping estimate calculated.'));
    }

    const products = await Product.find(await visibleProducts({ _id: { $in: productIds } }, { listing: false }))
        .populate('vendorId', VENDOR_SHIPPING_FIELDS)
        .select(`_id name vendorId price taxRate variants.prices ${PRODUCT_SHIPPING_FIELDS}`)
        .lean();
    const productMap = new Map(products.map((p) => [String(p._id), p]));

    const storeSettings = await getSettings();
    const groups = {};
    const taxLines = [];
    const liveDiscounts = await campaignsForProducts(products.map((p) => String(p._id)));
    for (const item of items) {
        const product = productMap.get(String(item?.productId || ''));
        if (!product?.vendorId) continue;
        const vendorId = String(product.vendorId._id);
        const quantity = Math.max(1, Number(item?.quantity) || 1);
        // Same price checkout will charge: campaign discount included.
        const price = Math.max(0, Number(discountedPrice(resolveVariantPrice(product, item?.variant), liveDiscounts.get(String(product._id))) || 0));
        groups[vendorId] ||= { vendorId, vendor: product.vendorId, subtotal: 0, items: [] };
        groups[vendorId].subtotal += price * quantity;
        groups[vendorId].items.push({ product, quantity });
        taxLines.push({ price, quantity, taxRate: productTaxRate(product, storeSettings.tax), vendorId });
    }
    // GST preview at each product's own rate; the order recalculates it on the server.
    const tax = computeLineTax(taxLines, { couponDiscount: Math.max(0, Number(req.body?.couponDiscount) || 0), taxSettings: storeSettings.tax });

    const quote = await quoteShipping({
        groups: Object.values(groups),
        address: req.body?.shippingAddress || {},
        method: String(req.body?.shippingOption || 'standard'),
        paymentMethod: String(req.body?.paymentMethod || ''),
        couponType: req.body?.couponType || null,
    });

    res.status(200).json(new ApiResponse(200, {
        shipping: quote.totalShipping,
        byVendor: quote.shippingByVendor, // { vendorId: amount } (older clients)
        details: quote.byVendor,
        deliverable: quote.deliverable,
        undeliverable: quote.undeliverable,
        methods: quote.methods,
        codAllowed: quote.codAllowed,
        codReasons: quote.codReasons,
        codCharge: quote.codCharge,
        codChargeIfCod: quote.codChargeIfCod,
        eta: quote.eta,
        tax: tax.total,
        taxInclusive: storeSettings.tax.taxCalculationMethod === 'inclusive',
    }, 'Shipping estimate calculated.'));
}));

// GET /api/shipping/check?productId=&pincode=&quantity= — product page "Check delivery".
// Without a PIN it returns the seller's general terms (price from, free above, typical dates).
router.get('/shipping/check', asyncHandler(async (req, res) => {
    const productId = String(req.query.productId || '');
    if (!/^[a-fA-F0-9]{24}$/.test(productId)) throw new ApiError(400, 'Invalid product.');
    const rawPin = String(req.query.pincode || '').trim();
    const pincode = rawPin.replace(/\D/g, '');
    if (rawPin && !/^[1-9]\d{5}$/.test(pincode)) throw new ApiError(400, 'Enter a valid 6-digit PIN code.');

    const product = await Product.findOne(await visibleProducts({ _id: productId }, { listing: false }))
        .populate('vendorId', VENDOR_SHIPPING_FIELDS)
        .select(`_id name vendorId price ${PRODUCT_SHIPPING_FIELDS}`)
        .lean();
    if (!product?.vendorId) throw new ApiError(404, 'Product not found.');
    const quantity = Math.min(100, Math.max(1, Number(req.query.quantity) || 1));
    const liveDiscounts = await campaignsForProducts([String(product._id)]);
    const effectivePrice = Math.max(
        0,
        Number(discountedPrice(Number(product.price || 0), liveDiscounts.get(String(product._id))) || 0)
    );

    const quote = await quoteShipping({
        groups: [{ vendorId: product.vendorId._id, vendor: product.vendorId, subtotal: effectivePrice * quantity, items: [{ product, quantity }] }],
        address: pincode ? { zipCode: pincode } : {},
        method: String(req.query.method || 'standard'),
    });
    const v = Object.values(quote.byVendor)[0];
    res.status(200).json(new ApiResponse(200, {
        pincode: pincode || null,
        deliverable: v.deliverable,
        reason: v.reason,
        amount: v.amount,
        freeReason: v.freeReason,
        freeThreshold: v.freeThreshold,
        methods: v.methods,
        eta: v.eta,
        codAllowed: v.codAllowed,
        codCharge: v.codCharge,
        zone: v.zone,
    }, 'Delivery checked.'));
}));

// GET /api/pincode/:pin — state / metro / remote-area for a PIN (address forms auto-fill the state).
router.get('/pincode/:pin', asyncHandler(async (req, res) => {
    const info = lookupPincode(req.params.pin);
    if (!info) throw new ApiError(400, 'Enter a valid 6-digit PIN code.');
    res.status(200).json(new ApiResponse(200, info, 'PIN code looked up.'));
}));

// GET /api/states — Indian states and union territories for address forms.
router.get('/states', (req, res) => {
    res.status(200).json(new ApiResponse(200, INDIAN_STATES, 'States.'));
});

// GET /api/banners
router.get('/banners', marketingCache, asyncHandler(async (req, res) => {
    const { type } = req.query;
    const now = new Date();
    const filter = {
        isActive: true,
        $and: [
            { $or: [{ startDate: null }, { startDate: { $exists: false } }, { startDate: { $lte: now } }] },
            { $or: [{ endDate: null }, { endDate: { $exists: false } }, { endDate: { $gte: now } }] }
        ]
    };
    if (type) filter.type = type;
    const banners = await Banner.find(filter).sort({ order: 1 }).lean();
    res.status(200).json(new ApiResponse(200, banners, 'Banners fetched.'));
}));

// GET /api/campaigns
router.get('/campaigns', marketingCache, asyncHandler(async (req, res) => {
    const { type, limit = 20 } = req.query;
    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const now = new Date();

    const query = {
        isActive: true,
        $and: [
            { $or: [{ startDate: null }, { startDate: { $exists: false } }, { startDate: { $lte: now } }] },
            { $or: [{ endDate: null }, { endDate: { $exists: false } }, { endDate: { $gte: now } }] }
        ]
    };
    if (type) query.type = type;

    const campaigns = await Campaign.find(query)
        .select('name slug type route discountType discountValue startDate endDate bannerConfig')
        .sort({ createdAt: -1 })
        .limit(parsedLimit)
        .lean();

    res.status(200).json(new ApiResponse(200, campaigns, 'Campaigns fetched.'));
}));

// GET /api/campaigns/:slug
router.get('/campaigns/:slug', detailCache, asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (!slug) throw new ApiError(400, 'Campaign slug is required.');

    const campaign = await Campaign.findOne({ slug, isActive: true }).lean();
    if (!campaign) throw new ApiError(404, 'Campaign not found.');

    const now = new Date();
    if (campaign.startDate && campaign.startDate > now) {
        throw new ApiError(404, 'Campaign is not active yet.');
    }
    if (campaign.endDate && campaign.endDate < now) {
        throw new ApiError(404, 'Campaign has ended.');
    }

    let productIds = Array.isArray(campaign.productIds)
        ? campaign.productIds
            .map((value) => String(value || '').trim())
            .filter((value) => value && /^[a-fA-F0-9]{24}$/.test(value))
        : [];
    if (EXCLUSIVE_SALE_CAMPAIGN_TYPES.includes(String(campaign.type || '').trim())) {
        const activeSaleProductIds = await getActiveSaleProductIds();
        if (activeSaleProductIds.length) {
            const activeSaleSet = new Set(activeSaleProductIds);
            productIds = productIds.filter((id) => activeSaleSet.has(id));
        }
    }

    const products = await Product.find(await visibleProducts({ _id: { $in: productIds } }))
        .select(PRODUCT_LIST_SELECT)
        .populate('categoryId', 'name')
        .populate('brandId', 'name')
        .populate('vendorId', 'storeName')
        .sort({ createdAt: -1 })
        .lean();

    const payload = {
        ...campaign,
        id: String(campaign._id),
        products,
    };

    res.status(200).json(new ApiResponse(200, payload, 'Campaign fetched.'));
}));

// GET /api/orders/track/:id (public order tracking)
// Not cached: customers watch this for live courier updates.
// Rider phone, vehicleNumber, live GPS coordinates, and manual courier phone are redacted on public tracking.
router.get('/orders/track/:id', asyncHandler(async (req, res) => {
    const { default: Order } = await import('../models/Order.model.js');
    const order = await Order.findOne({ orderId: req.params.id, isDeleted: { $ne: true } })
        .select([
            'orderId status trackingNumber estimatedDelivery deliveredAt createdAt updatedAt cancelledAt deliveryBoyId',
            'vendorItems.vendorName vendorItems.status vendorItems.deliveryMethod vendorItems.deliveryBoyId',
            'vendorItems.manualDelivery.deliveryBoyName vendorItems.manualDelivery.estimatedDelivery',
            'vendorItems.shipment.courierName vendorItems.shipment.awb',
            'vendorItems.shipment.status vendorItems.shipment.currentStatus vendorItems.shipment.currentLocation',
            'vendorItems.shipment.estimatedDelivery vendorItems.shipment.trackingUrl vendorItems.shipment.events',
        ].join(' '))
        .populate('deliveryBoyId', 'name avatar vehicleType')
        .populate('vendorItems.deliveryBoyId', 'name avatar vehicleType')
        .lean();
    if (!order) throw new ApiError(404, 'Order not found.');
    res.status(200).json(new ApiResponse(200, order, 'Order tracking info.'));
}));


// Storefront settings from Admin → Settings (no secrets). Not HTTP-cached so changes show at once.
router.get('/store-settings', asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, publicView(await getSettings()), 'Store settings.'));
}));

// Store policies written in Admin → Policies (plain text).
router.get('/policies/:type', policyCache, asyncHandler(async (req, res) => {
    const types = ['privacy-policy', 'refund-policy', 'terms-conditions'];
    if (!types.includes(req.params.type)) throw new ApiError(404, 'Policy not found.');
    const { default: Policy } = await import('../models/Policy.model.js');
    const policy = await Policy.findOne({ type: req.params.type, isActive: { $ne: false } }).select('type content updatedAt').lean();
    const hasContent = Boolean(String(policy?.content || '').trim());
    const resolved = hasContent
        ? policy
        : {
              type: req.params.type,
              content: DEFAULT_POLICIES[req.params.type] || '',
              updatedAt: policy?.updatedAt || null,
          };
    res.status(200).json(new ApiResponse(200, resolved, 'Policy fetched.'));
}));

const SITEMAP_TTL_MS = 5 * 60 * 1000;
let sitemapCache = { xml: '', cachedAt: 0 };

const escapeXml = (str) =>
    String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

// GET /api/sitemap.xml (proxied as /sitemap.xml by Nginx)
router.get('/sitemap.xml', asyncHandler(async (req, res) => {
    const now = Date.now();
    if (sitemapCache.xml && now - sitemapCache.cachedAt < SITEMAP_TTL_MS) {
        res.setHeader('Cache-Control', 'public, max-age=300');
        return res.status(200).type('application/xml').send(sitemapCache.xml);
    }

    const firstClientOrigin = String(process.env.CLIENT_URL || '').split(',')[0].trim();
    const baseUrl = (firstClientOrigin || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const [categories, vendors, products] = await Promise.all([
        Category.find({ isActive: true }).select('_id updatedAt').lean(),
        Vendor.find({ status: 'approved' }).select('_id updatedAt').lean(),
        Product.find(await visibleProducts()).select('_id updatedAt').sort({ updatedAt: -1 }).limit(5000).lean(),
    ]);

    const staticPaths = [
        '/',
        '/shop',
        '/categories',
        '/daily-deals',
        '/new-arrivals',
        '/offers',
        '/privacy-policy',
        '/terms-conditions',
        '/refund-policy',
    ];

    const urlNode = (loc, lastmod, priority = '0.7') => {
        const modTag = lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : '';
        return `<url><loc>${escapeXml(`${baseUrl}${loc}`)}</loc>${modTag}<priority>${priority}</priority></url>`;
    };

    const entries = [
        ...staticPaths.map((p) => urlNode(p, null, p === '/' ? '1.0' : '0.8')),
        ...categories.map((c) => urlNode(`/category/${c._id}`, c.updatedAt, '0.7')),
        ...vendors.map((v) => urlNode(`/seller/${v._id}`, v.updatedAt, '0.7')),
        ...products.map((p) => urlNode(`/product/${p._id}`, p.updatedAt, '0.6')),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>`;
    sitemapCache = { xml, cachedAt: now };

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).type('application/xml').send(xml);
}));

export default router;
