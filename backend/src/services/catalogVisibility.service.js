import Category from '../models/Category.model.js';
import Brand from '../models/Brand.model.js';
import { onCacheInvalidation, publishCacheInvalidation } from '../utils/clusterBus.js';

const VISIBILITY_CACHE_TTL_MS = 15_000;
let cachedHiddenResult = null;
let cachedHiddenAt = 0;
let hiddenInFlight = null;

/**
 * Categories and brands an admin has switched off. A switched-off category also
 * hides everything under it, so a sub-category of a hidden parent is hidden too.
 * Products in any of these are not shown or sold.
 */
export const hiddenCatalogIds = async () => {
    const now = Date.now();
    if (cachedHiddenResult && now - cachedHiddenAt < VISIBILITY_CACHE_TTL_MS) {
        return cachedHiddenResult;
    }
    if (hiddenInFlight) return hiddenInFlight;

    hiddenInFlight = (async () => {
        const [categories, brands] = await Promise.all([
            Category.find().select('_id parentId isActive').lean(),
            Brand.find({ isActive: false }).select('_id').lean(),
        ]);

        const hidden = new Set(categories.filter((c) => c.isActive === false).map((c) => String(c._id)));
        let grew = hidden.size > 0;
        while (grew) {
            grew = false;
            for (const c of categories) {
                if (c.parentId && hidden.has(String(c.parentId)) && !hidden.has(String(c._id))) {
                    hidden.add(String(c._id));
                    grew = true;
                }
            }
        }

        const result = {
            categoryIds: categories.filter((c) => hidden.has(String(c._id))).map((c) => c._id),
            brandIds: brands.map((b) => b._id),
        };
        cachedHiddenResult = result;
        cachedHiddenAt = Date.now();
        return result;
    })().finally(() => {
        hiddenInFlight = null;
    });

    return hiddenInFlight;
};

const clearLocalCatalogVisibilityCache = () => {
    cachedHiddenResult = null;
    cachedHiddenAt = 0;
};

export const clearCatalogVisibilityCache = () => {
    clearLocalCatalogVisibilityCache();
    publishCacheInvalidation('catalogVisibility', null);
};

onCacheInvalidation('catalogVisibility', clearLocalCatalogVisibilityCache);

/** Mongo condition that leaves out products in hidden categories or brands. */
export const notInHiddenCatalog = async () => {
    const { categoryIds, brandIds } = await hiddenCatalogIds();
    const and = [];
    if (categoryIds.length) and.push({ categoryId: { $nin: categoryIds } });
    if (brandIds.length) and.push({ brandId: { $nin: brandIds } });
    return and.length ? { $and: and } : {};
};

/** True when this product's category or brand is switched off. */
export const isInHiddenCatalog = async (product) => {
    const { categoryIds, brandIds } = await hiddenCatalogIds();
    const cat = String(product?.categoryId?._id || product?.categoryId || '');
    const brand = String(product?.brandId?._id || product?.brandId || '');
    return categoryIds.some((id) => String(id) === cat) || (!!brand && brandIds.some((id) => String(id) === brand));
};
