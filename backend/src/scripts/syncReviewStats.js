// Recalculates every product's and vendor's rating / reviewCount from real,
// approved reviews. Run after seeding or whenever the numbers look wrong:
//   node src/scripts/syncReviewStats.js
import 'dotenv/config';
import mongoose from 'mongoose';
import Product from '../models/Product.model.js';
import Vendor from '../models/Vendor.model.js';
import Review from '../models/Review.model.js';

const round2 = (n) => Number(Number(n || 0).toFixed(2));

const run = async () => {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);

    const visible = { isApproved: true, isHidden: { $ne: true } };
    const productStats = await Review.aggregate([
        { $match: visible },
        { $group: { _id: '$productId', reviewCount: { $sum: 1 }, rating: { $avg: '$rating' } } },
    ]);
    const statsById = new Map(productStats.map((s) => [String(s._id), s]));

    const products = await Product.find().select('_id vendorId').lean();
    const vendorTotals = new Map();
    for (const p of products) {
        const s = statsById.get(String(p._id));
        await Product.updateOne(
            { _id: p._id },
            { $set: { reviewCount: s?.reviewCount || 0, rating: round2(s?.rating) } }
        );
        if (s && p.vendorId) {
            const v = vendorTotals.get(String(p.vendorId)) || { count: 0, sum: 0 };
            v.count += s.reviewCount;
            v.sum += s.rating * s.reviewCount;
            vendorTotals.set(String(p.vendorId), v);
        }
    }

    const vendors = await Vendor.find().select('_id').lean();
    for (const v of vendors) {
        const t = vendorTotals.get(String(v._id));
        await Vendor.updateOne(
            { _id: v._id },
            { $set: { reviewCount: t?.count || 0, rating: t ? round2(t.sum / t.count) : 0 } }
        );
    }

    console.log(`Synced ${products.length} products and ${vendors.length} vendors from ${productStats.length} reviewed products.`);
    await mongoose.disconnect();
};

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
