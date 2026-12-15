import { getSettings } from '../../../services/settings.service.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Product from '../../../models/Product.model.js';
import Category from '../../../models/Category.model.js';
import Brand from '../../../models/Brand.model.js';
import Vendor from '../../../models/Vendor.model.js';
import { slugify } from '../../../utils/slugify.js';
import { clearResponseCache } from '../../../middlewares/responseCache.js';

const sanitizeFaqs = (faqs) => {
    if (!Array.isArray(faqs)) return [];
    return faqs
        .map((faq) => ({
            question: String(faq?.question || '').trim(),
            answer: String(faq?.answer || '').trim(),
        }))
        .filter((faq) => faq.question && faq.answer);
};

const normalizeVariantPart = (value) => String(value || '').trim().toLowerCase();

const uniqueAxisValues = (values = []) => {
    const seen = new Set();
    const out = [];
    for (const raw of values) {
        const value = String(raw || '').trim();
        if (!value) continue;
        const key = normalizeVariantPart(value);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(value);
    }
    return out;
};

const createVariantKey = (size = '', color = '') =>
    `${normalizeVariantPart(size)}|${normalizeVariantPart(color)}`;
const normalizeAxisName = (value) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_');
const createDynamicVariantKey = (selection = {}) =>
    Object.entries(selection || {})
        .map(([axis, value]) => [normalizeAxisName(axis), normalizeVariantPart(value)])
        .filter(([axis, value]) => axis && value)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([axis, value]) => `${axis}=${value}`)
        .join('|');

const toObjectEntries = (value) => {
    if (!value) return [];
    if (value instanceof Map) return Array.from(value.entries());
    if (typeof value === 'object') return Object.entries(value);
    return [];
};

const toNonNegativeNumber = (raw) => {
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const normalizeAttributes = (rawAttributes = []) => {
    const seen = new Set();
    const attributes = [];
    for (const raw of rawAttributes || []) {
        const name = String(raw?.name || '').trim();
        const axisKey = normalizeAxisName(name);
        if (!name || !axisKey || seen.has(axisKey)) continue;
        seen.add(axisKey);
        const values = uniqueAxisValues(raw?.values || []);
        if (!values.length) continue;
        attributes.push({ name, axisKey, values });
    }
    return attributes;
};

const buildCombinationsFromAttributes = (attributes = []) => {
    if (!attributes.length) return [];
    let combos = [{}];
    attributes.forEach((attr) => {
        const next = [];
        combos.forEach((selection) => {
            attr.values.forEach((value) => next.push({ ...selection, [attr.axisKey]: value }));
        });
        combos = next;
    });
    return combos;
};

const normalizeVariantsPayload = (rawVariants = {}, fallbackPrice) => {
    if (!rawVariants || typeof rawVariants !== 'object') {
        return { sizes: [], colors: [], prices: {}, stockMap: {}, imageMap: {}, defaultVariant: {} };
    }

    const sizes = uniqueAxisValues(rawVariants.sizes || []);
    const colors = uniqueAxisValues(rawVariants.colors || []);
    const attributes = normalizeAttributes(rawVariants.attributes || []);
    const hasSizeAxis = sizes.length > 0;
    const hasColorAxis = colors.length > 0;
    const hasDynamicAxes = attributes.length > 0;
    const hasAnyAxis = hasDynamicAxes || hasSizeAxis || hasColorAxis;

    if (!hasAnyAxis) {
        return { sizes: [], colors: [], attributes: [], prices: {}, stockMap: {}, imageMap: {}, defaultVariant: {}, defaultSelection: {} };
    }

    // Sizes/colours stay real axes when custom attributes are added too.
    const comboAxes = [...attributes];
    if (hasDynamicAxes) {
        if (hasColorAxis && !comboAxes.some((a) => a.axisKey === 'color')) comboAxes.unshift({ name: 'Color', axisKey: 'color', values: colors });
        if (hasSizeAxis && !comboAxes.some((a) => a.axisKey === 'size')) comboAxes.unshift({ name: 'Size', axisKey: 'size', values: sizes });
    }

    const combinations = [];
    if (hasDynamicAxes) {
        buildCombinationsFromAttributes(comboAxes).forEach((selection) => combinations.push({ selection }));
    } else if (hasSizeAxis && hasColorAxis) {
        sizes.forEach((size) => colors.forEach((color) => combinations.push({ selection: { size, color } })));
    } else if (hasSizeAxis) {
        sizes.forEach((size) => combinations.push({ selection: { size } }));
    } else {
        colors.forEach((color) => combinations.push({ selection: { color } }));
    }

    const pricesSource = Object.fromEntries(toObjectEntries(rawVariants.prices));
    const stockSource = Object.fromEntries(toObjectEntries(rawVariants.stockMap));
    const imageSource = Object.fromEntries(toObjectEntries(rawVariants.imageMap));
    const prices = {};
    const stockMap = {};
    const imageMap = {};

    combinations.forEach(({ selection }) => {
        const size = String(selection?.size || '');
        const color = String(selection?.color || '');
        const key = hasDynamicAxes
            ? createDynamicVariantKey(selection)
            : createVariantKey(size, color);

        // Retail Price
        const parsedPrice = toNonNegativeNumber(pricesSource[key]);
        if (parsedPrice !== null) {
            prices[key] = parsedPrice;
        } else {
            const fallback = toNonNegativeNumber(fallbackPrice);
            if (fallback !== null) prices[key] = fallback;
        }

        const parsedStock = toNonNegativeNumber(stockSource[key]);
        if (parsedStock !== null) stockMap[key] = parsedStock;

        const image = String(imageSource[key] || '').trim();
        if (image) imageMap[key] = image;
    });

    const defaultSize = String(rawVariants?.defaultVariant?.size || '').trim();
    const defaultColor = String(rawVariants?.defaultVariant?.color || '').trim();
    const normalizedDefaultSize = hasSizeAxis ? defaultSize : '';
    const normalizedDefaultColor = hasColorAxis ? defaultColor : '';
    const hasValidDefaultSize = !normalizedDefaultSize || sizes.some((s) => normalizeVariantPart(s) === normalizeVariantPart(normalizedDefaultSize));
    const hasValidDefaultColor = !normalizedDefaultColor || colors.some((c) => normalizeVariantPart(c) === normalizeVariantPart(normalizedDefaultColor));
    if (!hasValidDefaultSize || !hasValidDefaultColor) {
        throw new ApiError(400, 'Default variant must exist in provided sizes/colors.');
    }

    const defaultSelection = {};
    if (rawVariants?.defaultSelection && typeof rawVariants.defaultSelection === 'object') {
        Object.entries(rawVariants.defaultSelection).forEach(([axis, value]) => {
            const axisKey = normalizeAxisName(axis);
            const selectedValue = String(value || '').trim();
            if (!axisKey || !selectedValue) return;
            const axisMeta = attributes.find((attr) => attr.axisKey === axisKey);
            if (!axisMeta) return;
            const matched = axisMeta.values.find(
                (candidate) => normalizeVariantPart(candidate) === normalizeVariantPart(selectedValue)
            );
            if (matched) defaultSelection[axisKey] = matched;
        });
    }

    return {
        sizes,
        colors,
        attributes: attributes.map((attr) => ({ name: attr.name, values: attr.values })),
        prices,
        stockMap,
        imageMap,
        defaultVariant: {
            size: normalizedDefaultSize,
            color: normalizedDefaultColor,
        },
        defaultSelection: defaultSelection || {},
    };
};

const calculateVariantAggregateStock = (variants = {}) => {
    const entries = toObjectEntries(variants.stockMap);
    if (!entries.length) return null;
    return entries.reduce((sum, [, value]) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed >= 0 ? sum + parsed : sum;
    }, 0);
};

const sanitizeCategoryPayload = (payload = {}) => {
    const allowed = ['name', 'description', 'image', 'icon', 'parentId', 'order', 'isActive'];
    const sanitized = {};
    for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(payload, key)) {
            sanitized[key] = payload[key];
        }
    }
    if (Object.prototype.hasOwnProperty.call(sanitized, 'parentId')) {
        sanitized.parentId = sanitized.parentId || null;
    }
    return sanitized;
};

const escapeName = (v) => escapeRegex(v); // escapeRegex is defined further down

// Same name under the same parent is a real duplicate; under different parents
// ("Men" in Clothing and in Shoes) it's fine, so the slug gets the parent's name.
const categorySlugFor = async ({ name, parentId = null, selfId = null }) => {
    const nameRx = new RegExp(`^${escapeName(String(name).trim())}$`, 'i');
    const twin = await Category.findOne({ name: nameRx, parentId: parentId || null, ...(selfId ? { _id: { $ne: selfId } } : {}) }).select('_id').lean();
    if (twin) throw new ApiError(409, `A category named "${name}" already exists here.`);
    const base = slugify(name);
    const taken = async (slug) => Category.exists({ slug, ...(selfId ? { _id: { $ne: selfId } } : {}) });
    if (!(await taken(base))) return base;
    const parent = parentId ? await Category.findById(parentId).select('slug name').lean() : null;
    const withParent = parent ? `${parent.slug || slugify(parent.name)}-${base}` : base;
    if (!(await taken(withParent))) return withParent;
    return `${withParent}-${Date.now().toString(36)}`;
};

const assertValidCategoryParent = async ({ categoryId = null, parentId }) => {
    if (!parentId) return;

    if (categoryId && String(categoryId) === String(parentId)) {
        throw new ApiError(400, 'Category cannot be parent of itself.');
    }

    const parent = await Category.findById(parentId).select('_id parentId');
    if (!parent) {
        throw new ApiError(400, 'Selected parent category does not exist.');
    }

    // Prevent cycles when changing parent during edit.
    if (categoryId) {
        let cursor = parent;
        while (cursor?.parentId) {
            if (String(cursor.parentId) === String(categoryId)) {
                throw new ApiError(400, 'Invalid parent category hierarchy.');
            }
            cursor = await Category.findById(cursor.parentId).select('_id parentId');
        }
    }
};

const sanitizeBrandPayload = (payload = {}) => {
    const allowed = ['name', 'logo', 'description', 'website', 'isActive'];
    const sanitized = {};
    for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(payload, key)) {
            sanitized[key] = payload[key];
        }
    }
    return sanitized;
};

// GET /api/admin/products
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isId = (v) => /^[a-f\d]{24}$/i.test(String(v || ''));

// A category and every category under it (any depth).
const withSubcategories = async (categoryId) => {
    const all = await Category.find().select('_id parentId').lean();
    const ids = new Set([String(categoryId)]);
    let grew = true;
    while (grew) {
        grew = false;
        for (const c of all) {
            if (c.parentId && ids.has(String(c.parentId)) && !ids.has(String(c._id))) {
                ids.add(String(c._id));
                grew = true;
            }
        }
    }
    return [...ids];
};

const PRODUCT_SORTS = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    name: { name: 1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    stock_asc: { stockQuantity: 1 },
};

// GET /api/admin/products
// ?page&limit&search&vendorId&categoryId(+sub-categories)&brandId&status(stock)&visibility(active|hidden|all)&sort
export const getAllProducts = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search, vendorId, categoryId, brandId, status, sort = 'newest' } = req.query;
    // includeInactive=true is the older way to ask for everything.
    const visibility = req.query.visibility || (String(req.query.includeInactive) === 'true' ? 'all' : 'active');
    const numericPage = Math.max(Number.parseInt(page, 10) || 1, 1);
    const numericLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 500);
    const skip = (numericPage - 1) * numericLimit;

    const base = {};
    if (isId(vendorId)) base.vendorId = vendorId;
    if (isId(brandId)) base.brandId = brandId;
    else if (brandId === 'none') base.brandId = { $in: [null] }; // matches null and missing
    if (isId(categoryId)) base.categoryId = { $in: await withSubcategories(categoryId) };
    if (['in_stock', 'low_stock', 'out_of_stock'].includes(status)) base.stock = status;

    const term = String(search || '').trim().slice(0, 100);
    if (term) {
        const rx = new RegExp(escapeRegex(term), 'i');
        const [vendorIds, brandIds] = await Promise.all([
            Vendor.find({ storeName: rx }).distinct('_id'),
            Brand.find({ name: rx }).distinct('_id'),
        ]);
        base.$or = [
            { name: rx },
            { tags: rx },
            { vendorId: { $in: vendorIds } },
            { brandId: { $in: brandIds } },
            ...(isId(term) ? [{ _id: term }] : []),
        ];
    }

    // Hidden = hidden by the admin (isActive) or switched off by the seller (isVisible).
    const SHOWN = { isActive: { $ne: false }, isVisible: { $ne: false } };
    const HIDDEN = { $or: [{ isActive: false }, { isVisible: false }] };
    const withVisibility = (cond) => (base.$or ? { $and: [base, cond] } : { ...base, ...cond });
    const filter = visibility === 'hidden' ? withVisibility(HIDDEN) : visibility === 'all' ? { ...base } : withVisibility(SHOWN);

    const [products, total, activeCount, hiddenCount] = await Promise.all([
        Product.find(filter)
            .select('-faqs -relatedProducts -__v')
            .populate('vendorId', 'storeName status')
            .populate('categoryId', 'name')
            .populate('brandId', 'name')
            .sort({ ...(PRODUCT_SORTS[sort] || PRODUCT_SORTS.newest), _id: -1 })
            .skip(skip)
            .limit(numericLimit)
            .lean(),
        Product.countDocuments(filter),
        Product.countDocuments(withVisibility(SHOWN)),
        Product.countDocuments(withVisibility(HIDDEN)),
    ]);
    res.status(200).json(new ApiResponse(200, {
        products,
        total,
        page: numericPage,
        pages: Math.ceil(total / numericLimit),
        counts: { active: activeCount, hidden: hiddenCount },
    }, 'Products fetched.'));
});

// GET /api/admin/products/:id
export const getProductById = asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id)
        .populate('vendorId', 'storeName')
        .populate('categoryId', 'name')
        .populate('brandId', 'name')
        .lean();

    if (!product) throw new ApiError(404, 'Product not found.');
    res.status(200).json(new ApiResponse(200, product, 'Product fetched.'));
});

// POST /api/admin/products
export const createProduct = asyncHandler(async (req, res) => {
    const { name, stockQuantity = 0, stock, ...rest } = req.body;
    const slug = slugify(name) + '-' + Date.now();
    const normalizedVariants = normalizeVariantsPayload(rest.variants, rest.price);

    const numericStockQuantity = Number(stockQuantity) || 0;
    const variantAggregateStock = calculateVariantAggregateStock(normalizedVariants);
    const finalStockQuantity = Number.isFinite(variantAggregateStock)
        ? variantAggregateStock
        : numericStockQuantity;
    const storeSettings = await getSettings();
    if (rest.lowStockThreshold === undefined) rest.lowStockThreshold = storeSettings.products.lowStockThreshold;
    if (rest.taxRate === undefined) rest.taxRate = storeSettings.tax.defaultTaxRate;
    // Status always follows quantity and threshold; a manual value would go stale.
    const normalizedStock = (finalStockQuantity <= 0
        ? 'out_of_stock'
        : finalStockQuantity <= rest.lowStockThreshold
            ? 'low_stock'
            : 'in_stock');

    const product = await Product.create({
        name,
        slug,
        stock: normalizedStock,
        stockQuantity: finalStockQuantity,
        ...rest,
        variants: normalizedVariants,
        faqs: sanitizeFaqs(rest.faqs),
    });
    clearResponseCache();
    res.status(201).json(new ApiResponse(201, product, 'Product created.'));
});



// PUT /api/admin/products/:id
export const updateProduct = asyncHandler(async (req, res) => {
    const payload = { ...req.body };
    delete payload.stock; // worked out below from quantity + threshold
    if (payload.name) {
        // Only a real rename gets a new slug; saving the same name keeps the old one.
        const current = await Product.findById(req.params.id).select('name').lean();
        if (current && current.name !== payload.name) payload.slug = slugify(payload.name) + '-' + Date.now();
    }

    if (payload.stockQuantity !== undefined) {
        const numericStockQuantity = Number(payload.stockQuantity) || 0;
        payload.stockQuantity = numericStockQuantity;
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'faqs')) {
        payload.faqs = sanitizeFaqs(payload.faqs);
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'variants')) {
        const fallbackPrice =
            Object.prototype.hasOwnProperty.call(payload, 'price')
                ? payload.price
                : (await Product.findById(req.params.id).select('price').lean())?.price;
        payload.variants = normalizeVariantsPayload(payload.variants, fallbackPrice);
        const variantAggregateStock = calculateVariantAggregateStock(payload.variants);
        if (Number.isFinite(variantAggregateStock)) {
            payload.stockQuantity = variantAggregateStock;
        }
    }

    const product = await Product.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
    if (!product) throw new ApiError(404, 'Product not found.');
    const qty = Number(product.stockQuantity || 0);
    const status = qty <= 0 ? 'out_of_stock' : qty <= Number(product.lowStockThreshold ?? 10) ? 'low_stock' : 'in_stock';
    if (product.stock !== status) {
        product.stock = status;
        await product.save();
    }
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, product, 'Product updated.'));
});

// DELETE /api/admin/products/:id
export const deleteProduct = asyncHandler(async (req, res) => {
    const product = await Product.findByIdAndUpdate(
        req.params.id,
        { isActive: false },
        { new: true, runValidators: true }
    );
    if (!product) throw new ApiError(404, 'Product not found.');
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, null, 'Product hidden from the store.'));
});

// GET /api/admin/products/tax-pricing-rules
// Indian GST slabs offered in the admin; any 0–28 value is still accepted.
export const GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28];

// GET /api/admin/products/tax-summary — GST rates in use, per category.
export const getTaxSummary = asyncHandler(async (req, res) => {
    const [settings, categories, rows] = await Promise.all([
        getSettings(),
        Category.find().select('name parentId isActive order').lean(),
        Product.aggregate([{ $group: { _id: { categoryId: '$categoryId', taxRate: '$taxRate' }, n: { $sum: 1 } } }]),
    ]);
    const byCategory = {};
    for (const r of rows) {
        const id = String(r._id.categoryId || '');
        byCategory[id] ||= {};
        const rate = r._id.taxRate ?? null;
        byCategory[id][rate === null ? 'default' : String(rate)] = r.n;
    }
    res.status(200).json(new ApiResponse(200, {
        defaultTaxRate: Number(settings.tax.defaultTaxRate) || 0,
        taxCalculationMethod: settings.tax.taxCalculationMethod,
        slabs: GST_SLABS,
        categories: categories.map((c) => ({
            id: String(c._id),
            name: c.name,
            parentId: c.parentId ? String(c.parentId) : null,
            isActive: c.isActive !== false,
            order: c.order ?? 0,
            rates: byCategory[String(c._id)] || {},
        })),
    }, 'Tax summary fetched.'));
});

// PUT /api/admin/products/tax-rate { categoryId, taxRate, includeSubcategories = true }
// Sets the GST rate on every product in a category in one go.
export const setCategoryTaxRate = asyncHandler(async (req, res) => {
    const { categoryId, includeSubcategories = true } = req.body || {};
    const taxRate = Number(req.body?.taxRate);
    if (!isId(categoryId)) throw new ApiError(400, 'Choose a category.');
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 28) throw new ApiError(400, 'GST rate must be between 0 and 28%.');
    if (!(await Category.exists({ _id: categoryId }))) throw new ApiError(404, 'Category not found.');
    const ids = includeSubcategories ? await withSubcategories(categoryId) : [String(categoryId)];
    const result = await Product.updateMany({ categoryId: { $in: ids } }, { $set: { taxRate } });
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, { matched: result.matchedCount, updated: result.modifiedCount, taxRate }, `GST set to ${taxRate}% on ${result.matchedCount} products.`));
});

// GET /api/admin/categories
// GET /api/admin/categories — every category, with how many products sit directly in each.
export const getAllCategories = asyncHandler(async (req, res) => {
    const [categories, counts] = await Promise.all([
        Category.find().sort({ order: 1, name: 1 }).lean(),
        Product.aggregate([{ $group: { _id: '$categoryId', n: { $sum: 1 } } }]),
    ]);
    const countBy = new Map(counts.map((c) => [String(c._id), c.n]));
    res.status(200).json(new ApiResponse(200, categories.map((c) => ({ ...c, productCount: countBy.get(String(c._id)) || 0 })), 'Categories fetched.'));
});

// POST /api/admin/categories
export const createCategory = asyncHandler(async (req, res) => {
    const payload = sanitizeCategoryPayload(req.body);
    const { name, ...rest } = payload;
    await assertValidCategoryParent({ parentId: rest.parentId });
    const slug = await categorySlugFor({ name, parentId: rest.parentId });
    // New categories go to the end of their parent's list (reorder on the Category Order page).
    if (rest.order === undefined || rest.order === null || rest.order === '') {
        const last = await Category.findOne({ parentId: rest.parentId || null }).sort({ order: -1 }).select('order').lean();
        rest.order = (Number(last?.order) || 0) + 1;
    }
    const category = await Category.create({ name, slug, ...rest });
    clearResponseCache();
    res.status(201).json(new ApiResponse(201, category, 'Category created.'));
});

// PUT /api/admin/categories/:id
export const updateCategory = asyncHandler(async (req, res) => {
    const existingCategory = await Category.findById(req.params.id);
    if (!existingCategory) throw new ApiError(404, 'Category not found.');

    const payload = sanitizeCategoryPayload(req.body);
    await assertValidCategoryParent({
        categoryId: existingCategory._id,
        parentId: payload.parentId,
    });

    if (payload.name || Object.prototype.hasOwnProperty.call(payload, 'parentId')) {
        payload.slug = await categorySlugFor({
            name: payload.name || existingCategory.name,
            parentId: Object.prototype.hasOwnProperty.call(payload, 'parentId') ? payload.parentId : existingCategory.parentId,
            selfId: existingCategory._id,
        });
    }

    const category = await Category.findByIdAndUpdate(req.params.id, payload, {
        new: true,
        runValidators: true,
    });
    if (!category) throw new ApiError(404, 'Category not found.');
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, category, 'Category updated.'));
});

// DELETE /api/admin/categories/:id
export const deleteCategory = asyncHandler(async (req, res) => {
    const category = await Category.findById(req.params.id).select('_id');
    if (!category) {
        throw new ApiError(404, 'Category not found.');
    }

    const [subcategoriesCount, productsCount] = await Promise.all([
        Category.countDocuments({ parentId: req.params.id }),
        Product.countDocuments({ categoryId: req.params.id }),
    ]);

    if (subcategoriesCount > 0) {
        throw new ApiError(409, `This category has ${subcategoriesCount} sub-categor${subcategoriesCount === 1 ? 'y' : 'ies'}. Delete or move them first, or hide the category instead.`);
    }
    if (productsCount > 0) {
        throw new ApiError(409, `This category has ${productsCount} product${productsCount === 1 ? '' : 's'}. Move them to another category first, or hide the category instead.`);
    }

    await Category.findByIdAndDelete(req.params.id);
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, null, 'Category deleted.'));
});

// PATCH /api/admin/categories/reorder
export const reorderCategories = asyncHandler(async (req, res) => {
    const uniqueIds = Array.from(new Set(req.body.categoryIds.map((id) => String(id))));

    const rootCategories = await Category.find({
        _id: { $in: uniqueIds },
        parentId: null,
    }).select('_id');

    if (rootCategories.length !== uniqueIds.length) {
        throw new ApiError(400, 'Only root categories can be reordered.');
    }

    const bulkUpdates = uniqueIds.map((id, index) => ({
        updateOne: {
            filter: { _id: id },
            update: { $set: { order: index + 1 } },
        },
    }));

    if (bulkUpdates.length > 0) {
        await Category.bulkWrite(bulkUpdates);
    }

    const categories = await Category.find().sort({ order: 1, name: 1 });
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, categories, 'Category order updated.'));
});

// GET /api/admin/brands
// GET /api/admin/brands — every brand, with how many products use it, plus
// how many products have no brand at all.
export const getAllBrands = asyncHandler(async (req, res) => {
    const [brands, counts] = await Promise.all([
        Brand.find().sort({ name: 1 }).lean(),
        Product.aggregate([{ $group: { _id: '$brandId', n: { $sum: 1 } } }]),
    ]);
    const countBy = new Map(counts.map((c) => [String(c._id), c.n]));
    const unbranded = counts.filter((c) => !c._id).reduce((sum, c) => sum + c.n, 0);
    const body = new ApiResponse(200, brands.map((b) => ({ ...b, productCount: countBy.get(String(b._id)) || 0 })), 'Brands fetched.');
    body.meta = { unbrandedProducts: unbranded }; // the list itself stays an array for existing callers
    res.status(200).json(body);
});

// POST /api/admin/brands
export const createBrand = asyncHandler(async (req, res) => {
    const payload = sanitizeBrandPayload(req.body);
    const { name, ...rest } = payload;
    const slug = slugify(name);
    if (await Brand.exists({ slug })) throw new ApiError(409, `A brand named "${name}" already exists.`);
    const brand = await Brand.create({ name, slug, ...rest });
    clearResponseCache();
    res.status(201).json(new ApiResponse(201, brand, 'Brand created.'));
});

// PUT /api/admin/brands/:id
export const updateBrand = asyncHandler(async (req, res) => {
    const payload = sanitizeBrandPayload(req.body);
    if (payload.name) {
        payload.slug = slugify(payload.name);
        if (await Brand.exists({ slug: payload.slug, _id: { $ne: req.params.id } })) {
            throw new ApiError(409, `A brand named "${payload.name}" already exists.`);
        }
    }

    const brand = await Brand.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
    if (!brand) throw new ApiError(404, 'Brand not found.');
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, brand, 'Brand updated.'));
});

// DELETE /api/admin/brands/:id
export const deleteBrand = asyncHandler(async (req, res) => {
    const brand = await Brand.findById(req.params.id).select('_id');
    if (!brand) throw new ApiError(404, 'Brand not found.');

    const linkedProductsCount = await Product.countDocuments({ brandId: req.params.id });
    if (linkedProductsCount > 0) {
        throw new ApiError(409, `This brand is used by ${linkedProductsCount} product${linkedProductsCount === 1 ? '' : 's'}. Change their brand first, or make the brand inactive instead.`);
    }

    await Brand.findByIdAndDelete(req.params.id);
    clearResponseCache();
    res.status(200).json(new ApiResponse(200, null, 'Brand deleted.'));
});
