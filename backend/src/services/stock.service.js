import Product from '../models/Product.model.js';
import ApiError from '../utils/ApiError.js';

/**
 * Validate and deduct stock for order items
 * @param {Array} items - [{ productId, quantity }]
 * @returns {Array} enriched items with product data
 */
export const validateAndDeductStock = async (items) => {
    const enriched = [];

    for (const item of items) {
        const qty = Math.max(1, Number(item.quantity || 0));
        const product = await Product.findOneAndUpdate(
            { _id: item.productId, stock: { $ne: 'out_of_stock' }, stockQuantity: { $gte: qty } },
            { $inc: { stockQuantity: -qty } },
            { new: true }
        );
        if (!product) {
            const exists = await Product.findById(item.productId).select('name stockQuantity stock').lean();
            if (!exists) throw new ApiError(404, `Product not found: ${item.productId}`);
            throw new ApiError(400, `Only ${exists.stockQuantity || 0} units of ${exists.name} available.`);
        }

        const nextState = product.stockQuantity <= 0
            ? 'out_of_stock'
            : product.stockQuantity <= product.lowStockThreshold ? 'low_stock' : 'in_stock';
        if (product.stock !== nextState) {
            await Product.updateOne({ _id: product._id }, { $set: { stock: nextState } });
            product.stock = nextState;
        }

        enriched.push({ ...item, product });
    }

    return enriched;
};

/**
 * Restore stock when an order is cancelled
 */
export const restoreStock = async (items) => {
    for (const item of items) {
        const qty = Number(item.quantity || 0);
        if (qty <= 0) continue;
        const product = await Product.findByIdAndUpdate(
            item.productId,
            { $inc: { stockQuantity: qty } },
            { new: true }
        );
        if (!product) continue;
        const nextState = product.stockQuantity <= 0
            ? 'out_of_stock'
            : product.stockQuantity <= product.lowStockThreshold ? 'low_stock' : 'in_stock';
        if (product.stock !== nextState) {
            await Product.updateOne({ _id: product._id }, { $set: { stock: nextState } });
        }
    }
};
