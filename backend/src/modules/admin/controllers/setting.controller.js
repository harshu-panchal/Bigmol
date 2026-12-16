import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Banner from '../../../models/Banner.model.js';
import { adminView, getSettings, updateSettings as saveSettings } from '../../../services/settings.service.js';
import { clearResponseCache } from '../../../middlewares/responseCache.js';
import {
    optimizeLocalFileToMediaAndCleanup,
    cleanupLocalFiles,
    deleteStoredAsset,
} from '../../../services/upload.service.js';

const HERO_IMAGE_REF = /^(https?:\/\/\S+|\/api\/media\/[\w-]+)$/i;

const cleanupPreviousHeroAsset = async ({ url, publicId, nextUrl = '' }) => {
    const prevUrl = String(url || '').trim();
    const prevPublicId = String(publicId || '').trim();
    if (!prevUrl && !prevPublicId) return false;
    if (prevUrl && nextUrl && prevUrl === nextUrl) return false;
    if (prevUrl && (await Banner.exists({ image: prevUrl }))) return false;
    return deleteStoredAsset({ url: prevUrl, publicId: prevPublicId });
};

/** GET /api/admin/settings — every working setting, merged over defaults (secrets masked). */
export const getSettings_ = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, adminView(await getSettings()), 'Settings fetched successfully'));
});

/** PUT /api/admin/settings — { section: { field: value } }; merged into what is saved. */
export const updateSettings = asyncHandler(async (req, res) => {
    const patch = req.body;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new ApiError(400, 'Invalid settings data');

    const num = (v, min, max, label) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < min || n > max) throw new ApiError(400, `${label} must be between ${min} and ${max}.`);
        return n;
    };
    if (patch.tax?.defaultTaxRate !== undefined) patch.tax.defaultTaxRate = num(patch.tax.defaultTaxRate, 0, 50, 'GST rate');
    if (patch.tax?.taxCalculationMethod && !['inclusive', 'exclusive'].includes(patch.tax.taxCalculationMethod)) throw new ApiError(400, 'Invalid tax method.');
    if (patch.general?.defaultCommissionRate !== undefined) patch.general.defaultCommissionRate = num(patch.general.defaultCommissionRate, 0, 100, 'Commission');
    if (patch.orders?.minimumOrderValue !== undefined) patch.orders.minimumOrderValue = num(patch.orders.minimumOrderValue, 0, 1e7, 'Minimum order value');
    if (patch.orders?.cancellationTimeLimit !== undefined) patch.orders.cancellationTimeLimit = num(patch.orders.cancellationTimeLimit, 0, 720, 'Cancellation window');
    if (patch.shipping?.pricingMode !== undefined && !['live', 'seller'].includes(patch.shipping.pricingMode)) throw new ApiError(400, 'Invalid delivery pricing mode.');
    if (patch.shipping?.liveRateMarkup !== undefined) patch.shipping.liveRateMarkup = num(patch.shipping.liveRateMarkup, 0, 1e4, 'Amount added to courier price');
    if (patch.shipping?.defaultShippingRate !== undefined) patch.shipping.defaultShippingRate = num(patch.shipping.defaultShippingRate, 0, 1e5, 'Shipping rate');
    if (patch.shipping?.freeShippingThreshold !== undefined) patch.shipping.freeShippingThreshold = num(patch.shipping.freeShippingThreshold, 0, 1e7, 'Free shipping threshold');
    if (patch.shipping?.maxSellerShipping !== undefined) patch.shipping.maxSellerShipping = num(patch.shipping.maxSellerShipping, 0, 1e5, 'Maximum seller delivery charge');
    if (patch.shipping?.freeShippingAboveOrder !== undefined) patch.shipping.freeShippingAboveOrder = num(patch.shipping.freeShippingAboveOrder, 0, 1e7, 'Store-wide free delivery amount');
    if (patch.shipping?.codCharge !== undefined) patch.shipping.codCharge = num(patch.shipping.codCharge, 0, 1e4, 'Cash on delivery fee');
    if (patch.shipping?.defaultTransitDays !== undefined) {
        const min = num(patch.shipping.defaultTransitDays?.min, 0, 30, 'Fastest delivery days');
        const max = num(patch.shipping.defaultTransitDays?.max, 0, 30, 'Slowest delivery days');
        if (max < min) throw new ApiError(400, 'Slowest delivery days cannot be less than fastest.');
        patch.shipping.defaultTransitDays = { min, max };
    }
    if (patch.shipping?.campaigns !== undefined) {
        if (!Array.isArray(patch.shipping.campaigns) || patch.shipping.campaigns.length > 50) throw new ApiError(400, 'Campaigns must be a list (max 50).');
        const ids = (list) => [...new Set((Array.isArray(list) ? list : []).map(String).filter((id) => /^[a-fA-F0-9]{24}$/.test(id)))];
        const when = (v, label) => {
            if (!v) return null;
            const d = new Date(v);
            if (Number.isNaN(d.getTime())) throw new ApiError(400, `${label} is not a valid date.`);
            return d.toISOString();
        };
        patch.shipping.campaigns = patch.shipping.campaigns.map((c, i) => {
            const name = String(c?.name || '').trim().slice(0, 80);
            if (!name) throw new ApiError(400, `Campaign ${i + 1} needs a name.`);
            const startsAt = when(c.startsAt, `Campaign "${name}" start`);
            const endsAt = when(c.endsAt, `Campaign "${name}" end`);
            if (startsAt && endsAt && endsAt < startsAt) throw new ApiError(400, `Campaign "${name}" ends before it starts.`);
            return {
                id: String(c.id || `${Date.now().toString(36)}${i}`),
                name,
                startsAt,
                endsAt,
                categoryIds: ids(c.categoryIds),
                vendorIds: ids(c.vendorIds),
                isActive: c.isActive !== false,
            };
        });
    }
    if (patch.orders?.returnWindowDays !== undefined) patch.orders.returnWindowDays = num(patch.orders.returnWindowDays, 0, 90, 'Return window');
    if (patch.payouts?.minimumPayout !== undefined) patch.payouts.minimumPayout = num(patch.payouts.minimumPayout, 0, 1e6, 'Minimum payout');
    if (patch.payouts?.gstOnCommissionRate !== undefined) patch.payouts.gstOnCommissionRate = num(patch.payouts.gstOnCommissionRate, 0, 28, 'GST on commission');
    if (patch.payouts?.tcsRate !== undefined) patch.payouts.tcsRate = num(patch.payouts.tcsRate, 0, 5, 'TCS rate');
    if (patch.payouts?.tdsRate !== undefined) patch.payouts.tdsRate = num(patch.payouts.tdsRate, 0, 5, 'TDS rate');
    if (patch.products?.itemsPerPage !== undefined) patch.products.itemsPerPage = num(patch.products.itemsPerPage, 6, 100, 'Items per page');
    if (patch.products?.lowStockThreshold !== undefined) patch.products.lowStockThreshold = num(patch.products.lowStockThreshold, 0, 1e5, 'Low stock threshold');
    if (patch.email?.smtpPort !== undefined) patch.email.smtpPort = num(patch.email.smtpPort, 1, 65535, 'SMTP port');
    if (patch.payment) {
        const next = { ...(await getSettings()).payment, ...patch.payment };
        if (!next.onlineEnabled && !next.codEnabled && !next.emiEnabled) throw new ApiError(400, 'Keep at least one payment method switched on.');
    }

    const prevHomepage = (await getSettings()).homepage || {};
    if (patch.homepage?.heroImage !== undefined) {
        const nextHero = String(patch.homepage.heroImage || '').trim();
        if (nextHero && !HERO_IMAGE_REF.test(nextHero)) {
            throw new ApiError(400, 'Hero background image must be an uploaded image URL.');
        }
        patch.homepage.heroImage = nextHero;
        if (!nextHero) patch.homepage.heroImagePublicId = '';
    }

    clearResponseCache();
    const saved = await saveSettings(patch);
    if (patch.homepage?.heroImage !== undefined && prevHomepage.heroImage && prevHomepage.heroImage !== saved.homepage?.heroImage) {
        await cleanupPreviousHeroAsset({
            url: prevHomepage.heroImage,
            publicId: prevHomepage.heroImagePublicId,
            nextUrl: saved.homepage?.heroImage,
        });
    }
    res.status(200).json(new ApiResponse(200, adminView(saved), 'Settings updated successfully'));
});

export { getSettings_ as getSettings };

/** POST /api/admin/settings/hero-image — upload a new storefront hero background image and delete the previous one. */
export const uploadHeroImage = asyncHandler(async (req, res) => {
    if (!req.file?.path) {
        throw new ApiError(400, 'Image file is required');
    }

    const prevHomepage = (await getSettings()).homepage || {};
    let uploaded;
    try {
        uploaded = await optimizeLocalFileToMediaAndCleanup(req.file.path, 'banners', {
            maxWidth: 1600,
            maxHeight: 1000,
            quality: 82,
        });
    } catch (error) {
        await cleanupLocalFiles([req.file.path]);
        throw error;
    }

    clearResponseCache();
    const saved = await saveSettings({
        homepage: {
            heroImage: uploaded.url,
            heroImagePublicId: uploaded.publicId || '',
        },
    });

    const deletedPrevious = await cleanupPreviousHeroAsset({
        url: prevHomepage.heroImage,
        publicId: prevHomepage.heroImagePublicId,
        nextUrl: uploaded.url,
    });

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                heroImage: uploaded.url,
                deletedPrevious,
                settings: adminView(saved),
            },
            'Hero background image updated successfully',
        ),
    );
});

/** DELETE /api/admin/settings/hero-image — remove custom hero background image and revert to default. */
export const deleteHeroImage = asyncHandler(async (req, res) => {
    const prevHomepage = (await getSettings()).homepage || {};
    clearResponseCache();
    const saved = await saveSettings({
        homepage: {
            heroImage: '',
            heroImagePublicId: '',
        },
    });

    await cleanupPreviousHeroAsset({
        url: prevHomepage.heroImage,
        publicId: prevHomepage.heroImagePublicId,
    });

    return res.status(200).json(
        new ApiResponse(200, { settings: adminView(saved) }, 'Hero background image removed'),
    );
});

/** POST /api/admin/settings/test-email — sends a test message with the saved SMTP settings. */
export const sendTestEmail = asyncHandler(async (req, res) => {
    const { default: Admin } = await import('../../../models/Admin.model.js');
    const { sendEmail } = await import('../../../services/email.service.js');
    const admin = await Admin.findById(req.user.id).select('email').lean();
    const to = String(req.body?.to || admin?.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new ApiError(400, 'Enter a valid email address.');
    try {
        const sent = await sendEmail({ to, subject: 'Test email from your store', html: '<p>Your email settings work. 🎉</p>' });
        if (!sent) throw new Error('fill in the SMTP host, username and password first.');
    } catch (err) {
        throw new ApiError(400, `Email failed: ${err.message}`);
    }
    res.status(200).json(new ApiResponse(200, { to }, `Test email sent to ${to}.`));
});
