import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import { ApiError } from '../../../utils/ApiError.js';
import Policy from '../../../models/Policy.model.js';
import { DEFAULT_POLICIES } from '../../../constants/defaultPolicies.js';
import { clearResponseCache } from '../../../middlewares/responseCache.js';

const ALLOWED_POLICY_TYPES = new Set(['privacy-policy', 'refund-policy', 'terms-conditions']);

/**
 * @desc    Get policy by type
 * @route   GET /api/admin/policies/:type
 * @access  Private (Admin)
 */
export const getPolicy = asyncHandler(async (req, res) => {
    const { type } = req.params;
    if (!ALLOWED_POLICY_TYPES.has(type)) {
        throw new ApiError(400, 'Invalid policy type.');
    }

    let policy = await Policy.findOne({ type });

    // If not found or blank, return default content so admin editor starts pre-populated
    if (!policy) {
        policy = { type, content: DEFAULT_POLICIES[type] || '', isActive: true };
    } else if (!String(policy.content || '').trim()) {
        policy = { ...policy.toObject(), content: DEFAULT_POLICIES[type] || '' };
    }

    res.status(200).json(new ApiResponse(200, policy, 'Policy fetched.'));
});

/**
 * @desc    Create or update policy
 * @route   PUT /api/admin/policies/:type
 * @access  Private (Admin)
 */
export const updatePolicy = asyncHandler(async (req, res) => {
    const { type } = req.params;
    if (!ALLOWED_POLICY_TYPES.has(type)) {
        throw new ApiError(400, 'Invalid policy type.');
    }
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';

    if (!content) throw new ApiError(400, 'Content is required.');

    const policy = await Policy.findOneAndUpdate(
        { type },
        {
            content,
            lastUpdatedBy: req.user.id,
        },
        { new: true, upsert: true, runValidators: true }
    );

    clearResponseCache('policies');
    res.status(200).json(new ApiResponse(200, policy, 'Policy updated successfully.'));
});
