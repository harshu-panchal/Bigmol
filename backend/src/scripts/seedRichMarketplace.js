/**
 * Idempotent marketplace enrichment seed:
 *  - Uploads WebP studio photography & emblems from ./seed-assets into MongoDB Media
 *  - Populates missing images across ALL root categories & subcategories (0 nulls)
 *  - Populates missing brand logos (Nike, H&M, Fossil + new labels)
 *  - Seeds 4 approved verified multi-store Vendors + 16 rich cross-department Products
 *  - Deactivates leftover test placeholder banner ("slae dsdlm") & draft campaign ("summer festiwal") cleanly
 *  - Creates 4 rich seasonal Campaign Events paired with promotional Banners + 3 Coupons
 *
 * Run: node src/scripts/seedRichMarketplace.js
 */
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import sharp from 'sharp';
import Media from '../models/Media.model.js';
import Category from '../models/Category.model.js';
import Brand from '../models/Brand.model.js';
import Vendor from '../models/Vendor.model.js';
import Product from '../models/Product.model.js';
import Banner from '../models/Banner.model.js';
import Campaign from '../models/Campaign.model.js';
import Coupon from '../models/Coupon.model.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
const ASSETS_DIR = path.join(__dirname, 'seed-assets');
const VENDOR_PASSWORD = process.env.SEED_VENDOR_PASSWORD || 'Vendor@123';
const SEED_TAG = 'rich-marketplace';

const slugify = (s) =>
    String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

async function upsertMediaFromAssets() {
    const urls = {};
    const files = fs.readdirSync(ASSETS_DIR).filter((f) => /\.(webp|png|jpe?g|avif)$/i.test(f));

    for (const file of files) {
        const full = path.join(ASSETS_DIR, file);
        const source = fs.readFileSync(full);
        const isWide = file.startsWith('event-');
        const maxSide = isWide ? 1280 : 800;
        const data = await sharp(source)
            .resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 88 })
            .toBuffer();

        const key = `rich-seed/${file.replace(/\.[^.]+$/, '.webp')}`;
        const doc = await Media.findOneAndUpdate(
            { key },
            { key, contentType: 'image/webp', size: data.length, sourceSize: source.length, data },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        urls[file] = `/api/media/${doc._id}`;
    }
    return urls;
}

async function resolveExistingProductMedia() {
    const existing = await Media.find({ key: /^products\// }).select('_id key').lean();
    const map = {};
    for (const m of existing) {
        map[m.key] = `/api/media/${m._id}`;
    }
    return map;
}

async function upsertVendor(data) {
    let vendor = await Vendor.findOne({ email: data.email.toLowerCase() });
    if (vendor) {
        Object.assign(vendor, data);
    } else {
        vendor = new Vendor({ ...data, password: VENDOR_PASSWORD });
    }
    await vendor.save();
    return vendor;
}

async function main() {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI not set in backend/.env');
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB.');

    const assetUrl = await upsertMediaFromAssets();
    const existingProdMedia = await resolveExistingProductMedia();
    const img = (file) => assetUrl[file];
    const prodImg = (key) => existingProdMedia[key] || img('prod-backpack.webp');

    console.log(`Upserted ${Object.keys(assetUrl).length} studio WebP assets into Media collection.`);

    // 1. Fill missing Category & Subcategory images across all 41 categories
    const CATEGORY_IMAGES = {
        // Root departments
        electronics: img('cat-electronics.webp'),
        'e2e-test-electronics': img('prod-headphones.webp'),
        'home-kitchen': img('cat-home-kitchen.webp'),
        'beauty-personal-care': img('cat-beauty.webp'),
        grocery: img('cat-grocery.webp'),
        'ethnic-wear': img('cat-ethnic.webp'),
        // Clothing children
        'clothing-men': prodImg('products/shirt.png'),
        'clothing-women': prodImg('products/summer dress.png'),
        'clothing-kids': prodImg('products/white t shirt.png'),
        // Shoes children
        'shoes-sneakers': prodImg('products/sneakers.png'),
        'shoes-formal-shoes': prodImg('products/leather boots.png'),
        'shoes-sandals': prodImg('products/heals.png'),
        // Bags children
        'bags-handbags': prodImg('products/leather bag.png'),
        'bags-backpacks': img('prod-backpack.webp'),
        'bags-wallets': img('prod-wallet.webp'),
        // Jewellery children
        'jewellery-necklaces': prodImg('products/neckless.png'),
        'jewellery-rings': prodImg('products/neckless.png'),
        'jewellery-earrings': prodImg('products/neckless.png'),
        // Accessories children
        'accessories-watches': prodImg('products/stylish watch.png'),
        'accessories-sunglasses': prodImg('products/sunglass.png'),
        'accessories-belts': prodImg('products/belt.png'),
        // Athletics children
        'athletics-sportswear': prodImg('products/track pants.png'),
        'athletics-fitness-equipment': img('prod-fitness.webp'),
        // Electronics children
        'electronics-mobiles': img('prod-smartphone.webp'),
        'electronics-laptops': img('prod-keyboard.webp'),
        'electronics-audio': img('prod-headphones.webp'),
        // Home & Kitchen children
        'home-kitchen-cookware': img('prod-cookware.webp'),
        'home-kitchen-home-decor': img('prod-lamp.webp'),
        'home-kitchen-storage': img('prod-canisters.webp'),
        // Beauty & Personal Care children
        'beauty-personal-care-skincare': img('prod-serum.webp'),
        'beauty-personal-care-haircare': img('prod-hairoil.webp'),
        'beauty-personal-care-makeup': img('prod-cream.webp'),
        // Grocery children
        'grocery-staples': img('prod-honey.webp'),
        'grocery-snacks': img('prod-honey.webp'),
        'grocery-beverages': img('prod-coffee.webp'),
    };

    const categories = await Category.find({}).lean();
    let catUpdated = 0;
    for (const c of categories) {
        const mapped = CATEGORY_IMAGES[c.slug];
        const needsUpdate = mapped && (!c.image || /cloudinary\.com/i.test(String(c.image)) || c.slug === 'e2e-test-electronics');
        if (needsUpdate) {
            const extraOrder = c.slug === 'e2e-test-electronics' ? { order: 99 } : {};
            await Category.updateOne({ _id: c._id }, { $set: { image: mapped, ...extraOrder } });
            catUpdated++;
        }
    }
    const catBySlug = Object.fromEntries((await Category.find({}).lean()).map((c) => [c.slug, c]));
    console.log(`Updated category images: ${catUpdated} (categories with null images remaining: ${(await Category.countDocuments({ $or: [{ image: null }, { image: '' }, { image: { $exists: false } }] }))}).`);

    // 2. Brand logos & new studio brands
    const BRAND_DEFS = [
        { name: 'Nike', slug: 'nike', logo: img('brand-nike.webp') },
        { name: 'H&M', slug: 'handm', logo: img('brand-hm.webp') },
        { name: 'Fossil', slug: 'fossil', logo: img('brand-fossil.webp') },
        { name: 'Pulsecraft', slug: 'pulsecraft', logo: img('logo-pulsecraft.webp'), description: 'Acoustic and desktop hardware essentials' },
        { name: 'Kora Living', slug: 'kora-living', logo: img('logo-koraliving.webp'), description: 'Cast-iron cookware, ceramic tableware & lighting' },
        { name: 'Botanica Pantry', slug: 'botanica-pantry', logo: img('logo-botanica.webp'), description: 'Small-batch skincare rituals & raw harvest pantry' },
    ];
    const brandBySlug = {};
    for (const b of BRAND_DEFS) {
        const existing = await Brand.findOne({ slug: b.slug });
        if (existing) {
            existing.logo = b.logo;
            existing.isActive = true;
            if (b.description && !existing.description) existing.description = b.description;
            await existing.save();
            brandBySlug[b.slug] = existing;
        } else {
            brandBySlug[b.slug] = await Brand.create({ ...b, isActive: true });
        }
    }

    // 3. Seed 4 rich verified multi-store Vendors (expanding marketplace from 1 store -> 5 stores)
    const VENDORS = [
        {
            name: 'Pulsecraft Audio & Tech',
            email: 'pulsecraft@bigmol.in',
            phone: '+919820010001',
            storeName: 'Pulsecraft Audio & Tech',
            storeLogo: img('logo-pulsecraft.webp'),
            storeDescription: 'Studio wireless acoustics, anodized desk peripherals & everyday mobile carry from Indiranagar, Bengaluru.',
            status: 'approved',
            commissionRate: 10,
            rating: 4.8,
            reviewCount: 164,
            isVerified: true,
            address: { street: '100ft Road Indiranagar', city: 'Bengaluru', state: 'KA', zipCode: '560038', country: 'India' },
        },
        {
            name: 'Kora Living Studio',
            email: 'koraliving@bigmol.in',
            phone: '+919820010002',
            storeName: 'Kora Living',
            storeLogo: img('logo-koraliving.webp'),
            storeDescription: 'Heirloom enameled cast-iron cookware, cordless brass lamps & hand-glazed stoneware homewares.',
            status: 'approved',
            commissionRate: 12,
            rating: 4.9,
            reviewCount: 212,
            isVerified: true,
            address: { street: 'C-Scheme Ashok Marg', city: 'Jaipur', state: 'RJ', zipCode: '302001', country: 'India' },
        },
        {
            name: 'Botanica & Pantry',
            email: 'botanica@bigmol.in',
            phone: '+919820010003',
            storeName: 'Botanica & Pantry',
            storeLogo: img('logo-botanica.webp'),
            storeDescription: 'Cold-pressed botanical skincare serums, natural hair elixirs, raw forest honey & single-origin estate roasts.',
            status: 'approved',
            commissionRate: 11,
            rating: 4.7,
            reviewCount: 118,
            isVerified: true,
            address: { street: 'Pali Hill Bandra West', city: 'Mumbai', state: 'MH', zipCode: '400050', country: 'India' },
        },
        {
            name: 'Urban Threads Studio',
            email: 'urbanthreads@bigmol.in',
            phone: '+919820010004',
            storeName: 'Urban Threads Studio',
            storeLogo: img('logo-urbanthreads.webp'),
            storeDescription: 'Waxed-canvas commuter bags, full-grain leather small goods, outerwear & home strength gear.',
            status: 'approved',
            commissionRate: 10,
            rating: 4.6,
            reviewCount: 96,
            isVerified: true,
            address: { street: 'Khan Market', city: 'New Delhi', state: 'DL', zipCode: '110003', country: 'India' },
        },
    ];

    const vendorByEmail = {};
    for (const v of VENDORS) {
        vendorByEmail[v.email] = await upsertVendor(v);
    }
    const fashionHub = await Vendor.findOne({ email: 'fashionhub@example.com' });
    console.log(`Vendors active/approved: ${await Vendor.countDocuments({ status: 'approved' })}`);

    // 4. Seed 16 rich Products across all departments and stores
    const PRODUCTS = [
        // Pulsecraft Audio & Tech (Electronics)
        {
            name: 'Pulsecraft Studio ANC Headphones',
            description: 'Active noise-canceling over-ear headphones in brushed space-grey aluminum with 45-hour USB-C battery life and memory foam earpads.',
            price: 3500,
            originalPrice: 4499,
            image: img('prod-headphones.webp'),
            catSlug: 'electronics',
            brandSlug: 'pulsecraft',
            vendorEmail: 'pulsecraft@bigmol.in',
            stockQuantity: 42,
            flashSale: true,
            isFeatured: true,
            rating: 4.8,
            reviewCount: 74,
            variants: { colors: ['Titanium Grey', 'Warm Silver'], defaultVariant: { color: 'Titanium Grey' } },
        },
        {
            name: 'Pulsecraft Tactile 75% Wireless Keyboard',
            description: 'CNC aluminum wireless mechanical desk keyboard with gasket mount acoustics, PBT keycaps, and multi-device Bluetooth 5.3.',
            price: 3000,
            originalPrice: 3699,
            image: img('prod-keyboard.webp'),
            catSlug: 'electronics',
            brandSlug: 'pulsecraft',
            vendorEmail: 'pulsecraft@bigmol.in',
            stockQuantity: 28,
            isNewArrival: true,
            isFeatured: true,
            rating: 4.9,
            reviewCount: 51,
        },
        {
            name: 'Chrono Active Steel Smartwatch',
            description: 'Anodized stainless-steel case with AMOLED Sapphire glass, multi-band GPS, 10-day standby, and fluoroelastomer strap.',
            price: 4300,
            originalPrice: 5499,
            image: img('prod-smartwatch.webp'),
            catSlug: 'electronics',
            brandSlug: 'fossil',
            vendorEmail: 'pulsecraft@bigmol.in',
            stockQuantity: 19,
            flashSale: true,
            rating: 4.7,
            reviewCount: 63,
        },
        {
            name: 'Machined Aluminum Phone Desk Stand',
            description: 'Solid beads-blasted aluminum mobile riser with weighted base and precision cable pass-through for ergonomic desk setups.',
            price: 490,
            originalPrice: 699,
            image: img('prod-smartphone.webp'),
            catSlug: 'electronics',
            brandSlug: 'pulsecraft',
            vendorEmail: 'pulsecraft@bigmol.in',
            stockQuantity: 85,
            isNewArrival: true,
            rating: 4.6,
            reviewCount: 39,
        },

        // Kora Living (Home & Kitchen)
        {
            name: 'Kora Matte Gooseneck Pour Kettle',
            description: 'Precision variable-temperature 0.9L pour-over electric kettle in matte obsidian steel with solid walnut handle and brass collar.',
            price: 2800,
            originalPrice: 3499,
            image: img('prod-kettle.webp'),
            catSlug: 'home-kitchen',
            brandSlug: 'kora-living',
            vendorEmail: 'koraliving@bigmol.in',
            stockQuantity: 34,
            isFeatured: true,
            isNewArrival: true,
            rating: 4.9,
            reviewCount: 88,
        },
        {
            name: 'Kora Sage Cast-Iron Dutch Oven 4.5L',
            description: 'Heavy heirloom enameled cast-iron casserole pot in sage finish with solid brass lid knob — oven & induction safe.',
            price: 3900,
            originalPrice: 4999,
            image: img('prod-cookware.webp'),
            catSlug: 'home-kitchen',
            brandSlug: 'kora-living',
            vendorEmail: 'koraliving@bigmol.in',
            stockQuantity: 16,
            flashSale: true,
            isFeatured: true,
            rating: 4.9,
            reviewCount: 112,
        },
        {
            name: 'Nordic Brushed Brass Mushroom Lamp',
            description: 'Cordless USB-C rechargeable opal glass & brushed brass table lamp with 3 warm dimmable glow stages (up to 36 hrs battery).',
            price: 1900,
            originalPrice: 2499,
            image: img('prod-lamp.webp'),
            catSlug: 'home-kitchen',
            brandSlug: 'kora-living',
            vendorEmail: 'koraliving@bigmol.in',
            stockQuantity: 25,
            isNewArrival: true,
            rating: 4.8,
            reviewCount: 44,
        },
        {
            name: 'Acacia & Stoneware Canister Set (3 Pc)',
            description: 'Airtight speckled matte stoneware pantry jars with silicone-sealed acacia wood lids for coffee, tea leaves & grains.',
            price: 1200,
            originalPrice: 1499,
            image: img('prod-canisters.webp'),
            catSlug: 'home-kitchen',
            brandSlug: 'kora-living',
            vendorEmail: 'koraliving@bigmol.in',
            stockQuantity: 54,
            rating: 4.7,
            reviewCount: 62,
        },

        // Botanica & Pantry (Beauty & Grocery)
        {
            name: 'Botanica 15% Vitamin-C Glow Serum',
            description: 'Cold-processed kakadu plum, ferulic acid & niacinamide brightening serum housed in UV-protective amber glass dropper.',
            price: 650,
            originalPrice: 850,
            image: img('prod-serum.webp'),
            catSlug: 'beauty-personal-care',
            brandSlug: 'botanica-pantry',
            vendorEmail: 'botanica@bigmol.in',
            stockQuantity: 72,
            isFeatured: true,
            isNewArrival: true,
            rating: 4.8,
            reviewCount: 95,
        },
        {
            name: 'Whipped Ceramide & Rosehip Night Cream',
            description: 'Restorative barrier-repair botanical moisturizer enriched with vegan squalane and cold-pressed Himalayan rosehip oil.',
            price: 550,
            originalPrice: 750,
            image: img('prod-cream.webp'),
            catSlug: 'beauty-personal-care',
            brandSlug: 'botanica-pantry',
            vendorEmail: 'botanica@bigmol.in',
            stockQuantity: 64,
            flashSale: true,
            rating: 4.7,
            reviewCount: 58,
        },
        {
            name: 'Infused Rosemary & Bhringraj Hair Elixir',
            description: 'Lightweight non-greasy scalp and root strengthening oil blended with wild rosemary leaf, argan & cold-pressed jojoba.',
            price: 450,
            originalPrice: 599,
            image: img('prod-hairoil.webp'),
            catSlug: 'beauty-personal-care',
            brandSlug: 'botanica-pantry',
            vendorEmail: 'botanica@bigmol.in',
            stockQuantity: 90,
            rating: 4.8,
            reviewCount: 73,
        },
        {
            name: 'Raw Himalayan Wildflower Honey (500g)',
            description: 'Unheated, unfiltered raw mountain multi-floral honey harvested ethically in Uttarakhand, packed with natural pollen.',
            price: 450,
            originalPrice: 550,
            image: img('prod-honey.webp'),
            catSlug: 'grocery',
            brandSlug: 'botanica-pantry',
            vendorEmail: 'botanica@bigmol.in',
            stockQuantity: 110,
            isNewArrival: true,
            rating: 4.9,
            reviewCount: 129,
        },
        {
            name: 'Chikmagalur Single-Origin Roast (340g)',
            description: '100% shade-grown Arabica medium roast with tasting notes of toasted hazelnut, dark cocoa and blood orange caramel.',
            price: 400,
            originalPrice: 499,
            image: img('prod-coffee.webp'),
            catSlug: 'grocery',
            brandSlug: 'botanica-pantry',
            vendorEmail: 'botanica@bigmol.in',
            stockQuantity: 76,
            isFeatured: true,
            rating: 4.8,
            reviewCount: 84,
        },

        // Urban Threads Studio (Bags, Accessories, Athletics + Denim Jacket window piece)
        {
            name: 'Urban Waxed-Canvas Commuter Backpack',
            description: 'Water-resistant 18L commuter pack with padded 16-inch laptop sleeve, vegetable-tanned bridle leather straps & brass hardware.',
            price: 2200,
            originalPrice: 2899,
            image: img('prod-backpack.webp'),
            catSlug: 'bags',
            brandSlug: 'fossil',
            vendorEmail: 'urbanthreads@bigmol.in',
            stockQuantity: 31,
            isFeatured: true,
            isNewArrival: true,
            rating: 4.8,
            reviewCount: 47,
        },
        {
            name: 'Cognac Full-Grain Saddle Card Wallet',
            description: 'Slim RFID-shielded bifold cardholder crafted from vegetable-tanned full-grain buffalo leather with waxed linen stitching.',
            price: 490,
            originalPrice: 699,
            image: img('prod-wallet.webp'),
            catSlug: 'bags',
            brandSlug: 'fossil',
            vendorEmail: 'urbanthreads@bigmol.in',
            stockQuantity: 66,
            rating: 4.7,
            reviewCount: 54,
        },
        {
            name: 'Cast-Iron Kettlebell (8kg) & Cork Yoga Block',
            description: 'Home strength essentials duo pairing a powder-coated matte slate 8kg kettlebell with a high-density natural cork posture block.',
            price: 1700,
            originalPrice: 2199,
            image: img('prod-fitness.webp'),
            catSlug: 'athletics',
            brandSlug: 'nike',
            vendorEmail: 'urbanthreads@bigmol.in',
            stockQuantity: 24,
            flashSale: true,
            rating: 4.8,
            reviewCount: 38,
        },
        {
            name: 'Sherpa-Collar Indigo Selvedge Jacket',
            description: 'Structured 13oz cotton twill & indigo denim trucker jacket lined with cozy cream shearling collar for brisk winter commutes.',
            price: 2500,
            originalPrice: 3299,
            image: prodImg('products/denim jacket.png'),
            catSlug: 'clothing',
            brandSlug: 'levis',
            vendorEmail: 'urbanthreads@bigmol.in',
            stockQuantity: 20,
            isFeatured: true,
            rating: 4.8,
            reviewCount: 62,
            variants: { sizes: ['S', 'M', 'L', 'XL'], defaultVariant: { size: 'M' } },
        },
    ];

    const createdProductsBySlug = {};
    for (const p of PRODUCTS) {
        const slug = slugify(p.name);
        const category = catBySlug[p.catSlug];
        const vendor = vendorByEmail[p.vendorEmail] || fashionHub;
        const brand = brandBySlug[p.brandSlug];
        if (!category || !vendor) {
            console.warn('Skipping product missing cat/vendor:', p.name, p.catSlug, p.vendorEmail);
            continue;
        }
        const doc = await Product.findOneAndUpdate(
            { slug },
            {
                name: p.name,
                slug,
                description: p.description,
                price: p.price,
                originalPrice: p.originalPrice,
                unit: 'Piece',
                image: p.image,
                images: [p.image],
                categoryId: category._id,
                brandId: brand?._id,
                vendorId: vendor._id,
                stock: p.stockQuantity < 15 ? 'low_stock' : 'in_stock',
                stockQuantity: p.stockQuantity,
                flashSale: !!p.flashSale,
                isNewArrival: !!p.isNewArrival,
                isFeatured: !!p.isFeatured,
                isActive: true,
                isVisible: true,
                rating: p.rating || 4.7,
                reviewCount: p.reviewCount || 20,
                ...(p.variants ? { variants: p.variants } : {}),
                tags: [SEED_TAG],
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        createdProductsBySlug[slug] = doc;
    }
    console.log(`Seeded/updated ${Object.keys(createdProductsBySlug).length} rich cross-department products.`);

    // Collect fashion product IDs already in DB for seasonal Winter Layering event too
    const fashionProducts = await Product.find({
        isActive: true,
        slug: { $in: [slugify('Sherpa-Collar Indigo Selvedge Jacket'), 'cropped-denim-jacket', 'cable-knit-pullover', 'slim-fit-office-blazer', 'chelsea-leather-boots', 'cashmere-blend-muffler', 'cashmere-blend-muffler-12'] },
    }).select('_id').lean();
    const extraClothing = await Product.find({ isActive: true, name: /jacket|sweater|blazer|scarf|muffler|boot|jean/i })
        .limit(8)
        .select('_id')
        .lean();
    const winterIds = [...new Set([...fashionProducts, ...extraClothing].map((p) => p._id))];

    const techIds = [
        'pulsecraft-studio-anc-headphones',
        'pulsecraft-tactile-75-wireless-keyboard',
        'chrono-active-steel-smartwatch',
        'machined-aluminum-phone-desk-stand',
    ]
        .map((s) => createdProductsBySlug[s]?._id)
        .filter(Boolean);

    const homeIds = [
        'kora-matte-gooseneck-pour-kettle',
        'kora-sage-cast-iron-dutch-oven-4-5l',
        'nordic-brushed-brass-mushroom-lamp',
        'acacia-stoneware-canister-set-3-pc',
    ]
        .map((s) => createdProductsBySlug[s]?._id)
        .filter(Boolean);

    const botanicaIds = [
        'botanica-15-vitamin-c-glow-serum',
        'whipped-ceramide-rosehip-night-cream',
        'infused-rosemary-bhringraj-hair-elixir',
        'raw-himalayan-wildflower-honey-500g',
        'chikmagalur-single-origin-roast-340g',
    ]
        .map((s) => createdProductsBySlug[s]?._id)
        .filter(Boolean);

    // 5. Cleanly deactivate test placeholder banner ("slae dsdlm") & draft campaign ("s")
    await Banner.updateMany(
        { $or: [{ title: /slae/i }, { subtitle: /vodsnl/i }] },
        { $set: { isActive: false } }
    );
    await Campaign.updateMany(
        { slug: 's', name: /festiwal/i },
        { $set: { isActive: false, status: 'completed' } }
    );

    const now = new Date();
    const daysFromNow = (d) => new Date(now.getTime() + d * 86400_000);

    // 6. Seed 4 Rich Seasonal Events (Campaigns + paired promotional Banners)
    const EVENTS = [
        {
            name: 'Winter Layering & Outerwear',
            slug: 'winter-layering-edit',
            type: 'festival',
            discountType: 'percentage',
            discountValue: 18,
            endDate: daysFromNow(21),
            productIds: winterIds,
            bannerTitle: 'Winter Layering & Outerwear',
            bannerSubtitle: 'Coats, selvedge denim, knitwear, scarves & boots curated across verified stores',
            image: img('event-winter-edit.webp'),
            order: 1,
        },
        {
            name: 'Studio Audio & Desk Setup Fest',
            slug: 'audio-desk-acoustics',
            type: 'flash_sale',
            discountType: 'percentage',
            discountValue: 20,
            endDate: daysFromNow(14),
            productIds: techIds,
            bannerTitle: 'Studio Audio & Desk Fest',
            bannerSubtitle: 'Flash event: save 20% on ANC headphones, 75% mechanical boards & precision desk gear',
            image: img('event-tech-acoustics.webp'),
            order: 2,
        },
        {
            name: 'Modern Home & Kitchen Upgrade',
            slug: 'home-sanctuary-edit',
            type: 'daily_deal',
            discountType: 'percentage',
            discountValue: 15,
            endDate: daysFromNow(25),
            productIds: homeIds,
            bannerTitle: 'Kitchen & Lighting Studio',
            bannerSubtitle: '15% off heirloom cast-iron cookware, gooseneck kettles & cordless brass lamps',
            image: img('event-home-sanctuary.webp'),
            order: 3,
        },
        {
            name: 'Botanica Skincare & Pantry Rituals',
            slug: 'clean-botanica-rituals',
            type: 'special_offer',
            discountType: 'percentage',
            discountValue: 22,
            endDate: daysFromNow(30),
            productIds: botanicaIds,
            bannerTitle: 'Botanica & Pantry Rituals',
            bannerSubtitle: 'Up to 22% off Vitamin-C serums, botanical creams, raw honey & single-origin roasts',
            image: img('event-botanica-glow.webp'),
            order: 4,
        },
    ];

    for (const ev of EVENTS) {
        const route = `/sale/${ev.slug}`;
        await Campaign.findOneAndUpdate(
            { slug: ev.slug },
            {
                name: ev.name,
                slug: ev.slug,
                description: ev.bannerSubtitle,
                type: ev.type,
                status: 'active',
                isActive: true,
                discountType: ev.discountType,
                discountValue: ev.discountValue,
                startDate: daysFromNow(-1),
                endDate: ev.endDate,
                productIds: ev.productIds,
                route,
                autoCreateBanner: false,
                bannerConfig: {
                    title: ev.bannerTitle,
                    subtitle: ev.bannerSubtitle,
                    image: ev.image,
                    customImage: true,
                },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        await Banner.findOneAndUpdate(
            { link: route },
            {
                title: ev.bannerTitle,
                subtitle: ev.bannerSubtitle,
                description: ev.bannerSubtitle,
                image: ev.image,
                link: route,
                type: 'promotional',
                order: ev.order,
                isActive: true,
                startDate: daysFromNow(-1),
                endDate: ev.endDate,
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
    }
    console.log(`Seeded ${EVENTS.length} active seasonal events + promotional banners.`);

    // 7. Seed 3 Customer Coupons alongside existing TEST6896
    const COUPONS = [
        {
            code: 'BIGMOL15',
            name: 'Marketplace Welcome — 15% Off',
            type: 'percentage',
            value: 15,
            minOrderValue: 999,
            maxDiscount: 600,
            usageLimit: 500,
            isActive: true,
            startsAt: daysFromNow(-2),
            expiresAt: daysFromNow(30),
        },
        {
            code: 'HOMEFIRST',
            name: '₹250 Off Home, Kitchen & Tech',
            type: 'fixed',
            value: 250,
            minOrderValue: 1499,
            maxDiscount: 250,
            usageLimit: 500,
            isActive: true,
            startsAt: daysFromNow(-2),
            expiresAt: daysFromNow(30),
        },
        {
            code: 'FREESHIP',
            name: 'Free Multi-Store Express Delivery',
            type: 'freeship',
            value: 0,
            minOrderValue: 499,
            usageLimit: 1000,
            isActive: true,
            startsAt: daysFromNow(-2),
            expiresAt: daysFromNow(30),
        },
    ];
    for (const c of COUPONS) {
        await Coupon.findOneAndUpdate({ code: c.code }, c, { upsert: true, new: true, setDefaultsOnInsert: true });
    }
    console.log(`Seeded ${COUPONS.length} customer coupons.`);

    await mongoose.disconnect();
    console.log('Done seeding rich marketplace.');
}

main().catch((err) => {
    console.error('Seed error:', err);
    process.exitCode = 1;
});
