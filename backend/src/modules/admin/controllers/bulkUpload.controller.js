import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import { bulkUploadProducts, bulkUploadCategories } from '../../../services/bulkUpload.service.js';

// POST /api/admin/products/bulk-upload  { dryRun, rows }
export const uploadProducts = asyncHandler(async (req, res) => {
    const { rows, dryRun } = req.body;
    res.status(200).json(new ApiResponse(200, await bulkUploadProducts({ rows, dryRun }), 'Upload checked.'));
});

// POST /api/admin/categories/bulk-upload  { dryRun, rows }
export const uploadCategories = asyncHandler(async (req, res) => {
    const { rows, dryRun } = req.body;
    res.status(200).json(new ApiResponse(200, await bulkUploadCategories({ rows, dryRun }), 'Upload checked.'));
});
