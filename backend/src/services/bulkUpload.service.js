/** Excel uploads: the browser reads the sheet and sends its rows; every row is checked here. */
import mongoose from 'mongoose';
import Product from '../models/Product.model.js';
import Category from '../models/Category.model.js';
import Brand from '../models/Brand.model.js';
import Vendor from '../models/Vendor.model.js';
import { getSettings } from './settings.service.js';
import { slugify } from '../utils/slugify.js';
import { clearResponseCache } from '../middlewares/responseCache.js';
import { createProductSchema, createCategorySchema } from '../modules/admin/validators/catalog.validator.js';
import { buildProductDoc } from '../modules/admin/controllers/catalog.controller.js';

// Field -> column heading, so problems name the column the person sees.
const COLUMN_NAMES = {
    name: 'Name', price: 'Selling price', originalPrice: 'MRP', stockQuantity: 'Stock quantity', unit: 'Unit',
    description: 'Description', taxRate: 'GST %', hsnCode: 'HSN code', minimumOrderQuantity: 'Minimum order quantity',
    totalAllowedQuantity: 'Maximum order quantity', lowStockThreshold: 'Low stock alert', weightGrams: 'Weight (grams)',
    tags: 'Tags', image: 'Image link',
};

const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
const key = (v) => text(v).toLowerCase().replace(/\s+/g, ' ');
const list = (v) => text(v).split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
// Links may contain commas themselves, so split only on spaces / new lines / a comma before the next link.
const links = (v) => text(v).split(/\s*,\s*(?=https?:\/\/)|\s+/i).map((s) => s.replace(/,$/, '')).filter(Boolean);
const isLink = (v) => /^https?:\/\/[^\s"'<>]+$/i.test(v);
// "₹1,299" and "18%" are numbers to a person; anything else unreadable is left for the validator to reject.
const number = (v) => {
    const cleaned = text(v).replace(/[₹,%\s]/g, '');
    if (!cleaned) return undefined;
    return Number.isFinite(Number(cleaned)) ? Number(cleaned) : cleaned;
};
// Excel drops the leading 0 of codes like 0402. HSN codes always have an even number of digits.
const hsn = (v) => {
    const code = text(v);
    return /^\d+$/.test(code) && code.length % 2 ? `0${code}` : code;
};
const DATE_VALUE = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
const dateProblems = (row) => Object.values(row).some((v) => typeof v === 'string' && DATE_VALUE.test(v))
    ? ['Excel turned a value into a date. Format that cell as Text and type it again.']
    : [];

const schemaProblems = (schema, value) => {
    const { error } = schema.validate(value, { abortEarly: false });
    return (error?.details || []).map((d) => d.message.replace(/^"([^"]+)"/, (_, f) => COLUMN_NAMES[f.split(/[.[]/)[0]] || f)
        .replace('an integer', 'a whole number'));
};

/** Finds a category by its name, or by its full path ("Clothing > Men") when the name is used more than once. */
const categoryIndex = (categories) => {
    const byId = new Map(categories.map((c) => [String(c._id), c]));
    const byName = new Map();
    const byPath = new Map();
    const pathOf = (c) => {
        const names = [];
        const seen = new Set();
        for (let at = c; at && !seen.has(String(at._id)); at = byId.get(String(at.parentId || ''))) {
            seen.add(String(at._id));
            names.unshift(key(at.name));
        }
        return names.join('>');
    };
    const add = (c) => {
        byId.set(String(c._id), c);
        byPath.set(pathOf(c), c);
        byName.set(key(c.name), [...(byName.get(key(c.name)) || []), c]);
    };
    categories.forEach(add);
    return {
        add,
        isTaken: (name, parent) => byPath.has([parent ? pathOf(parent) : null, key(name)].filter(Boolean).join('>')),
        find: (value) => {
            const exact = byPath.get(text(value).split(/[>›]/).map(key).join('>'));
            if (exact) return { match: exact, exact: true };
            const named = byName.get(key(value)) || [];
            return { match: named.length === 1 ? named[0] : null, ambiguous: named.length > 1 };
        },
    };
};

/** Saves the docs, then asks the database which ones really landed. */
const save = async (Model, ready, errors) => {
    if (!ready.length) return 0;
    try {
        await Model.insertMany(ready.map((r) => r.doc), { ordered: false });
    } catch (err) {
        console.error(`[bulk upload] some ${Model.modelName} rows failed:`, err.message);
    }
    const saved = new Set((await Model.find({ _id: { $in: ready.map((r) => r.doc._id) } }).select('_id').lean()).map((d) => String(d._id)));
    ready.filter((r) => !saved.has(String(r.doc._id)))
        .forEach((r) => errors.push({ row: r.row, name: r.doc.name, problems: ['Could not be saved. Please try this row again.'] }));
    clearResponseCache();
    return saved.size;
};

const finish = async (Model, { rows, ready, errors, dryRun }) => {
    const created = dryRun ? 0 : await save(Model, ready, errors);
    errors.sort((a, b) => a.row - b.row);
    return { total: rows.length, ready: ready.length, created, errors };
};

/** vendorId set = a seller uploading their own products; otherwise each row names its seller. */
export const bulkUploadProducts = async ({ rows, dryRun, vendorId = null }) => {
    const [settings, categories, brands, vendors] = await Promise.all([
        getSettings(),
        Category.find({ isActive: { $ne: false } }).select('name parentId').lean(),
        Brand.find({ isActive: { $ne: false } }).select('name').lean(),
        vendorId ? [] : Vendor.find().select('storeName email').lean(),
    ]);
    const index = categoryIndex(categories);
    const brandIds = new Map(brands.map((b) => [key(b.name), String(b._id)]));

    const findSeller = (value) => {
        if (vendorId) return { id: String(vendorId) };
        if (!text(value)) return { problem: 'Seller is empty.' };
        const hits = vendors.filter((v) => key(v.storeName) === key(value) || key(v.email) === key(value));
        if (hits.length === 1) return { id: String(hits[0]._id) };
        return { problem: hits.length ? `More than one seller is called "${text(value)}". Use the seller's email.` : `Seller "${text(value)}" not found.` };
    };

    const sellers = rows.map((r) => findSeller(r.seller));
    const sameProduct = (seller, name) => `${seller}|${text(name).toLowerCase()}`;
    const existing = await Product.find({
        vendorId: { $in: [...new Set(sellers.map((s) => s.id).filter(Boolean))] },
        name: { $in: [...new Set(rows.map((r) => text(r.name)).filter(Boolean))] },
    }).collation({ locale: 'en', strength: 2 }).select('name vendorId').lean();
    const inStore = new Set(existing.map((p) => sameProduct(p.vendorId, p.name)));
    const inFile = new Set();

    const ready = [];
    const errors = [];
    rows.forEach((r, i) => {
        const problems = dateProblems(r);
        const seller = sellers[i];
        if (seller.problem) problems.push(seller.problem);

        const { match: category, ambiguous } = index.find(r.category);
        if (!text(r.category)) problems.push('Category is empty.');
        else if (ambiguous) problems.push(`More than one category is called "${text(r.category)}". Write the full path, like "Clothing > ${text(r.category)}".`);
        else if (!category) problems.push(`Category "${text(r.category)}" not found.`);

        const brandId = brandIds.get(key(r.brand));
        if (text(r.brand) && !brandId) problems.push(`Brand "${text(r.brand)}" not found. Add it first or leave it empty.`);

        const name = text(r.name);
        const price = number(r.price);
        const originalPrice = number(r.originalPrice);
        const taxRate = number(r.taxRate);
        const stockQuantity = number(r.stockQuantity);
        if (!name) problems.push('Name is empty.');
        if (price === undefined) problems.push('Selling price is empty.');
        if (stockQuantity === undefined) problems.push('Stock quantity is empty.');
        if (price !== undefined && originalPrice !== undefined && !(originalPrice > price)) problems.push('MRP must be higher than the selling price, or empty.');
        // A cell formatted as a percentage arrives as 0.18. The only real GST rate below 1 is 0.25.
        if (taxRate > 0 && taxRate < 1 && taxRate !== 0.25) problems.push('GST % must be a plain number like 18, not a percentage cell.');
        if (taxRate > 28) problems.push('GST % must be between 0 and 28.');

        const photos = [text(r.image), ...links(r.images)];
        if (photos.some((p) => p && !isLink(p))) problems.push('Image links must be web addresses starting with http:// or https://.');

        if (name && seller.id) {
            const same = sameProduct(seller.id, name);
            if (inStore.has(same)) problems.push('This seller already has a product with this name.');
            else if (inFile.has(same)) problems.push('The same product appears earlier in this file.');
            inFile.add(same);
        }

        const body = Object.fromEntries(Object.entries({
            name, price, originalPrice, stockQuantity, taxRate,
            vendorId: seller.id,
            categoryId: category ? String(category._id) : undefined,
            brandId,
            unit: text(r.unit) || undefined,
            description: text(r.description),
            image: photos[0],
            images: photos.slice(1),
            hsnCode: hsn(r.hsnCode),
            tags: list(r.tags),
            minimumOrderQuantity: number(r.minimumOrderQuantity),
            totalAllowedQuantity: number(r.totalAllowedQuantity),
            lowStockThreshold: number(r.lowStockThreshold),
            weightGrams: number(r.weightGrams),
            variants: { sizes: list(r.sizes), colors: list(r.colors) },
        }).filter(([, v]) => v !== undefined));

        // Empty required cells already have their own message above.
        problems.push(...schemaProblems(createProductSchema, body).filter((m) => !/is required$|not allowed to be empty$/.test(m)));

        if (problems.length) return errors.push({ row: r.row, name, problems: [...new Set(problems)] });
        const doc = buildProductDoc(body, settings);
        return ready.push({ row: r.row, doc: { ...doc, _id: new mongoose.Types.ObjectId(), slug: `${doc.slug}-${r.row}` } });
    });

    return finish(Product, { rows, ready, errors, dryRun });
};

export const bulkUploadCategories = async ({ rows, dryRun }) => {
    const categories = await Category.find().select('name slug parentId order').lean();
    const index = categoryIndex(categories);
    const slugs = new Set(categories.map((c) => c.slug));
    const lastOrder = new Map();
    categories.forEach((c) => {
        const parent = String(c.parentId || '');
        lastOrder.set(parent, Math.max(lastOrder.get(parent) || 0, Number(c.order) || 0));
    });

    const ready = [];
    const errors = [];
    const addRow = (r, parent) => {
        const name = text(r.name);
        const problems = dateProblems(r);
        const active = key(r.active);
        if (!name) problems.push('Name is empty.');
        if (/[>›]/.test(name)) problems.push('Name cannot contain ">". Put the parent in the Parent category column.');
        if (!['', 'yes', 'no', 'true', 'false'].includes(active)) problems.push('Show in store must be Yes or No.');
        if (text(r.image) && !isLink(text(r.image))) problems.push('Image link must be a web address starting with http:// or https://.');
        if (name && index.isTaken(name, parent)) problems.push(`"${name}" already exists here.`);

        const body = { name, description: text(r.description), image: text(r.image), isActive: !['no', 'false'].includes(active) };
        if (!problems.length) problems.push(...schemaProblems(createCategorySchema, body));
        if (problems.length) return errors.push({ row: r.row, name, problems });

        const _id = new mongoose.Types.ObjectId();
        const base = slugify(name) || 'category';
        const slug = [base, parent ? `${parent.slug}-${base}` : base, `${base}-${_id}`].find((s) => !slugs.has(s));
        slugs.add(slug);
        const parentKey = String(parent?._id || '');
        lastOrder.set(parentKey, (lastOrder.get(parentKey) || 0) + 1);
        const doc = { ...body, _id, slug, parentId: parent?._id || null, order: lastOrder.get(parentKey) };
        index.add(doc);
        return ready.push({ row: r.row, doc });
    };

    // A parent may be a row of this same file, in any order: keep going until nothing more resolves.
    const pending = new Set(rows);
    let waiting = rows;
    let before;
    do {
        before = waiting.length;
        waiting = waiting.filter((r) => {
            const { match, exact, ambiguous } = text(r.parent) ? index.find(r.parent) : { exact: true };
            // Another row with the parent's name is still to come: it may make the name unclear, so don't guess yet.
            if (!exact && [...pending].some((p) => p !== r && key(p.name) === key(r.parent))) return true;
            if (!exact && !match && !ambiguous) return true;
            pending.delete(r);
            if (ambiguous) errors.push({ row: r.row, name: text(r.name), problems: [`More than one category is called "${text(r.parent)}". Write the full path, like "Clothing > ${text(r.parent)}".`] });
            else addRow(r, match || null);
            return false;
        });
    } while (waiting.length && waiting.length < before);
    waiting.forEach((r) => errors.push({ row: r.row, name: text(r.name), problems: [`Parent category "${text(r.parent)}" not found, or its own row has a problem.`] }));

    return finish(Category, { rows, ready, errors, dryRun });
};
