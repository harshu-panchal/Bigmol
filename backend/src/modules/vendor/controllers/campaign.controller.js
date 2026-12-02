import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import Product from '../../../models/Product.model.js';
import Category from '../../../models/Category.model.js';
import { getSettings } from '../../../services/settings.service.js';

/** Build a map of categoryId -> parentCategoryId */
const buildCategoryParentMap = async () => {
    const cats = await Category.find().select('_id parentId name').lean();
    const map = new Map();
    for (const c of cats) {
        map.set(String(c._id), c.parentId ? String(c.parentId) : '');
    }
    return { cats, map };
};

/** Check if a category matches eligible category IDs (including subcategories) */
const isCategoryEligible = (catId, eligibleCategoryIds = [], parentMap) => {
    if (!eligibleCategoryIds.length) return true; // Empty means all categories
    const strId = String(catId || '');
    if (eligibleCategoryIds.includes(strId)) return true;
    const parentId = parentMap.get(strId);
    if (parentId && eligibleCategoryIds.includes(parentId)) return true;
    return false;
};

// GET /api/vendor/campaigns
export const getVendorCampaigns = asyncHandler(async (req, res) => {
    const vendorId = req.user.id;
    const vendor = await Vendor.findById(vendorId).lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const settings = await getSettings();
    const shippingCampaigns = settings?.shipping?.campaigns || [];
    const { cats, map: parentMap } = await buildCategoryParentMap();

    // Fetch this vendor's active products
    const vendorProducts = await Product.find({
        $or: [{ vendorId }, { vendor: vendorId }],
        isDeleted: { $ne: true },
    })
        .select('_id name price originalPrice images image categoryId isActive stock')
        .lean();

    const catNameMap = new Map(cats.map((c) => [String(c._id), c.name]));
    const vendorCampaigns = vendor.campaigns || [];

    const now = Date.now();

    const formattedCampaigns = shippingCampaigns.map((camp, idx) => {
        const campId = String(camp.id || camp._id || `shipping-camp-${idx}`);
        const eligibleCategoryIds = (camp.categoryIds || []).map(String);

        // Find which of this vendor's products belong to the eligible categories
        const eligibleProducts = vendorProducts
            .filter((p) => {
                const pCatId = String(p.categoryId?._id || p.categoryId || '');
                return isCategoryEligible(pCatId, eligibleCategoryIds, parentMap);
            })
            .map((p) => {
                const pCatId = String(p.categoryId?._id || p.categoryId || '');
                return {
                    id: String(p._id),
                    name: p.name,
                    price: p.price,
                    image: p.image || p.images?.[0] || '',
                    categoryName: catNameMap.get(pCatId) || '',
                    stock: p.stock ?? 0,
                    isActive: p.isActive !== false,
                };
            });

        // Check if vendor has joined
        const vendorRecord = vendorCampaigns.find(
            (vc) => String(vc.campaignId) === campId || String(vc.campaignName) === String(camp.name)
        );

        const joined = Boolean(vendorRecord && vendorRecord.joined !== false);
        const allEligibleProducts = vendorRecord ? Boolean(vendorRecord.allEligibleProducts !== false) : true;
        const selectedProductIds = (vendorRecord?.selectedProductIds || []).map(String);

        const startsAt = camp.startsAt ? new Date(camp.startsAt).toISOString() : null;
        const endsAt = camp.endsAt ? new Date(camp.endsAt).toISOString() : null;
        let status = 'Running';
        if (camp.isActive === false) status = 'Off';
        else if (camp.startsAt && new Date(camp.startsAt).getTime() > now) status = 'Scheduled';
        else if (camp.endsAt && new Date(camp.endsAt).getTime() < now) status = 'Ended';

        const categoryNames = eligibleCategoryIds.map((id) => catNameMap.get(id) || id);

        return {
            id: campId,
            name: camp.name || 'Special Campaign',
            status,
            startsAt,
            endsAt,
            isActive: camp.isActive !== false,
            type: 'free_delivery',
            categoryIds: eligibleCategoryIds,
            categoryNames,
            allCategories: eligibleCategoryIds.length === 0,
            joined,
            joinedAt: vendorRecord?.joinedAt || null,
            allEligibleProducts,
            selectedProductIds,
            eligibleProductsCount: eligibleProducts.length,
            eligibleProducts,
        };
    });

    res.status(200).json(
        new ApiResponse(200, {
            campaigns: formattedCampaigns,
            totalVendorProducts: vendorProducts.length,
        }, 'Vendor campaigns fetched successfully.')
    );
});

// POST /api/vendor/campaigns/:id/join
export const joinVendorCampaign = asyncHandler(async (req, res) => {
    const vendorId = req.user.id;
    const campaignId = String(req.params.id);
    const { allEligibleProducts = true, selectedProductIds = [] } = req.body;

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const settings = await getSettings();
    const shippingCampaigns = settings?.shipping?.campaigns || [];
    const campaign = shippingCampaigns.find(
        (c, idx) => String(c.id || c._id || `shipping-camp-${idx}`) === campaignId || String(c.name) === campaignId
    );

    if (!campaign) {
        throw new ApiError(404, 'Campaign not found or has been removed by admin.');
    }

    if (!vendor.campaigns) {
        vendor.campaigns = [];
    }

    const existingIndex = vendor.campaigns.findIndex(
        (c) => String(c.campaignId) === campaignId || String(c.campaignName) === String(campaign.name)
    );

    const record = {
        campaignId,
        campaignName: campaign.name || 'Campaign',
        joined: true,
        joinedAt: new Date(),
        allEligibleProducts: Boolean(allEligibleProducts),
        selectedProductIds: Array.isArray(selectedProductIds) ? selectedProductIds : [],
    };

    if (existingIndex >= 0) {
        vendor.campaigns[existingIndex] = record;
    } else {
        vendor.campaigns.push(record);
    }

    await vendor.save();

    res.status(200).json(
        new ApiResponse(200, record, `Successfully joined "${campaign.name}" campaign.`)
    );
});

// POST /api/vendor/campaigns/:id/leave
export const leaveVendorCampaign = asyncHandler(async (req, res) => {
    const vendorId = req.user.id;
    const campaignId = String(req.params.id);

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    if (vendor.campaigns) {
        const existing = vendor.campaigns.find(
            (c) => String(c.campaignId) === campaignId || String(c.campaignName) === campaignId
        );
        if (existing) {
            existing.joined = false;
            await vendor.save();
        }
    }

    res.status(200).json(
        new ApiResponse(200, { campaignId, joined: false }, 'Successfully opted out of campaign.')
    );
});
