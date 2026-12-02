/** Variant stock-key helpers shared by checkout and order lifecycle (restock). */

export const normalizeVariantPart = (value) => String(value || '').trim().toLowerCase();
export const normalizeAxisName = (value) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_');
export const createDynamicVariantKey = (selection = {}) =>
    Object.entries(selection || {})
        .map(([axis, value]) => [normalizeAxisName(axis), normalizeVariantPart(value)])
        .filter(([axis, value]) => axis && value)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([axis, value]) => `${axis}=${value}`)
        .join('|');

export const toVariantPriceEntries = (variantPrices) => {
    if (!variantPrices) return [];
    if (variantPrices instanceof Map) return Array.from(variantPrices.entries());
    if (typeof variantPrices === 'object') return Object.entries(variantPrices);
    return [];
};

export const toVariantStockEntries = (stockMap) => {
    if (!stockMap) return [];
    if (stockMap instanceof Map) return Array.from(stockMap.entries());
    if (typeof stockMap === 'object') return Object.entries(stockMap);
    return [];
};

export const resolveOrderItemVariantKey = (product, orderItem) => {
    const explicitKey = String(orderItem?.variantKey || '').trim();
    if (explicitKey) return explicitKey;

    const stockEntries = toVariantStockEntries(product?.variants?.stockMap).map(([k]) => String(k).trim());
    const priceEntries = toVariantPriceEntries(product?.variants?.prices).map(([k]) => String(k).trim());
    const existingKeys = [...new Set([...stockEntries, ...priceEntries])];
    if (!existingKeys.length) return null;

    const dynamicSelection = Object.entries(orderItem?.variant || {}).reduce((acc, [axis, value]) => {
        const axisKey = normalizeAxisName(axis);
        const selectedValue = String(value || '').trim();
        if (axisKey && selectedValue) acc[axisKey] = selectedValue;
        return acc;
    }, {});
    const dynamicKey = createDynamicVariantKey(dynamicSelection);
    if (dynamicKey) {
        const exactDynamic = existingKeys.find((key) => key === dynamicKey);
        if (exactDynamic) return exactDynamic;
        const normalizedDynamic = existingKeys.find(
            (key) => normalizeVariantPart(key) === normalizeVariantPart(dynamicKey)
        );
        if (normalizedDynamic) return normalizedDynamic;
    }

    const size = normalizeVariantPart(orderItem?.variant?.size);
    const color = normalizeVariantPart(orderItem?.variant?.color);
    if (!size && !color) return null;

    const candidates = [
        `${size}|${color}`,
        `${size}-${color}`,
        `${size}_${color}`,
        `${size}:${color}`,
        size && !color ? size : null,
        color && !size ? color : null,
    ].filter(Boolean);

    for (const candidate of candidates) {
        const exact = existingKeys.find((key) => key === candidate);
        if (exact) return exact;
        const normalized = existingKeys.find((key) => normalizeVariantPart(key) === normalizeVariantPart(candidate));
        if (normalized) return normalized;
    }
    return null;
};

/**
 * Safely resolves stock for a variant key, handling Map/Object and case-insensitivity.
 * Returns null if no variant stock is defined.
 */
export const getVariantStock = (product, variantKey) => {
    if (!product || !variantKey || !product?.variants?.stockMap) return null;
    const stockMap = product.variants.stockMap;
    const vKey = String(variantKey).trim();
    
    // 1. Try exact match (Map or Object)
    let stock = typeof stockMap.get === 'function' ? stockMap.get(vKey) : stockMap[vKey];
    if (stock !== undefined && stock !== null) return Number(stock);

    // 2. Try case-insensitive match
    const entries = toVariantStockEntries(stockMap);
    const normKey = normalizeVariantPart(vKey);
    const found = entries.find(([k]) => normalizeVariantPart(k) === normKey);
    
    if (found) return Number(found[1]);
    
    return null;
};

/**
 * Finds the actual key used in the stockMap that matches the given variantKey.
 * Useful for $inc updates to avoid creating new keys with different casing.
 */
export const getActualStockKey = (product, variantKey) => {
    if (!product || !variantKey || !product?.variants?.stockMap) return variantKey;
    const stockMap = product.variants.stockMap;
    const vKey = String(variantKey).trim();

    // Exact check
    const hasKey = typeof stockMap.has === 'function' ? stockMap.has(vKey) : (stockMap[vKey] !== undefined);
    if (hasKey) return vKey;

    // Normalized check
    const entries = toVariantStockEntries(stockMap);
    const normKey = normalizeVariantPart(vKey);
    const found = entries.find(([k]) => normalizeVariantPart(k) === normKey);
    
    return found ? String(found[0]).trim() : vKey;
};
