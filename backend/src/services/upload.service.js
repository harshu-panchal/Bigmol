import cloudinary from '../config/cloudinary.js';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import Media from '../models/Media.model.js';

const FOLDER_IMAGE_PROFILES = {
    banners: { maxWidth: 1600, maxHeight: 1000, quality: 82 },
    campaigns: { maxWidth: 1600, maxHeight: 1000, quality: 82 },
    categories: { maxWidth: 640, maxHeight: 640, quality: 82 },
    brands: { maxWidth: 640, maxHeight: 640, quality: 82 },
    'users/avatars': { maxWidth: 512, maxHeight: 512, quality: 82 },
    'vendors/avatars': { maxWidth: 512, maxHeight: 512, quality: 82 },
    'vendors/logos': { maxWidth: 640, maxHeight: 640, quality: 82 },
    'vendors/banners': { maxWidth: 1600, maxHeight: 1000, quality: 82 },
};

const hasCloudinaryConfig = () => Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);

const resolveImageProfile = (folder = 'general', options = {}) => {
    const cleanFolder = String(folder || 'general').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const matchedKey = Object.keys(FOLDER_IMAGE_PROFILES).find(
        (key) => cleanFolder === key || cleanFolder.startsWith(`${key}/`)
    );
    const preset = FOLDER_IMAGE_PROFILES[matchedKey] || { maxWidth: 1200, maxHeight: 1200, quality: 82 };
    return {
        cleanFolder: cleanFolder || 'general',
        maxWidth: Number(options.maxWidth) || preset.maxWidth,
        maxHeight: Number(options.maxHeight) || preset.maxHeight,
        quality: Number(options.quality) || preset.quality,
    };
};

/**
 * Optimize a temporary uploaded image into a sized WebP asset stored in MongoDB Media,
 * then remove the temporary file. No external Cloudinary dependency required.
 * @returns {Promise<{url: string, publicId: string, width: number, height: number, size: number, contentType: string}>}
 */
export const optimizeLocalFileToMediaAndCleanup = async (
    localFilePath,
    folder = 'general',
    options = {}
) => {
    const { cleanFolder, maxWidth, maxHeight, quality } = resolveImageProfile(folder, options);
    try {
        const inputBuffer = await fs.readFile(localFilePath);
        const { data, info } = await sharp(inputBuffer, { limitInputPixels: 40_000_000 })
            .rotate()
            .resize({ width: maxWidth, height: maxHeight, fit: 'inside', withoutEnlargement: true })
            .webp({ quality, effort: 4 })
            .toBuffer({ resolveWithObject: true });

        const baseName = path
            .basename(localFilePath, path.extname(localFilePath))
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(0, 40) || 'img';
        const key = `${cleanFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${baseName}.webp`;

        const doc = await Media.create({
            key,
            contentType: 'image/webp',
            size: data.length,
            sourceSize: inputBuffer.length,
            data,
        });

        return {
            url: `/api/media/${doc._id}`,
            publicId: '',
            width: info.width,
            height: info.height,
            size: data.length,
            contentType: 'image/webp',
        };
    } finally {
        try {
            await fs.unlink(localFilePath);
        } catch {
            // Non-fatal: do not fail the request if temp cleanup fails.
        }
    }
};

/**
 * Upload a local image file to Cloudinary
 * @param {string} localFilePath - Temporary local file path from multer disk storage
 * @param {string} folder - Cloudinary folder (e.g. 'products', 'vendors/logos')
 * @param {string} [publicId] - Optional custom public ID
 * @returns {Promise<{url: string, publicId: string}>}
 */
export const uploadToCloudinary = async (localFilePath, folder, publicId) => {
    const uploadOptions = { folder, resource_type: 'image' };
    if (publicId) uploadOptions.public_id = publicId;

    const result = await cloudinary.uploader.upload(localFilePath, uploadOptions);
    return { url: result.secure_url, publicId: result.public_id };
};

/**
 * Upload a local file to Cloudinary with configurable resource type.
 * Useful for non-image assets like PDFs.
 * @param {string} localFilePath
 * @param {string} folder
 * @param {'image'|'raw'|'auto'} [resourceType='auto']
 * @param {string} [publicId]
 */
export const uploadFileToCloudinary = async (
    localFilePath,
    folder,
    resourceType = 'auto',
    publicId
) => {
    const uploadOptions = { folder, resource_type: resourceType };
    if (publicId) uploadOptions.public_id = publicId;
    const result = await cloudinary.uploader.upload(localFilePath, uploadOptions);
    return { url: result.secure_url, publicId: result.public_id };
};

/**
 * Upload local file to Cloudinary and remove the local temp file.
 * Local file deletion happens only after successful Cloudinary upload.
 */
export const uploadLocalFileToCloudinaryAndCleanup = async (localFilePath, folder, publicId) => {
    const uploaded = await uploadToCloudinary(localFilePath, folder, publicId);
    try {
        await fs.unlink(localFilePath);
    } catch {
        // Non-fatal: do not fail the request if temp cleanup fails.
    }
    return uploaded;
};

/**
 * Upload local file to Cloudinary with configurable resource type and cleanup temp file.
 */
export const uploadLocalFileToCloudinaryAndCleanupWithType = async (
    localFilePath,
    folder,
    resourceType = 'auto',
    publicId
) => {
    const uploaded = await uploadFileToCloudinary(
        localFilePath,
        folder,
        resourceType,
        publicId
    );
    try {
        await fs.unlink(localFilePath);
    } catch {
        // Non-fatal: do not fail the request if temp cleanup fails.
    }
    return uploaded;
};

/**
 * Delete a file from Cloudinary by public ID (no-op if Cloudinary is not configured)
 */
export const deleteFromCloudinary = async (publicId) => {
    if (!publicId || !hasCloudinaryConfig()) return null;
    return cloudinary.uploader.destroy(publicId);
};

/**
 * Best-effort local file cleanup helper.
 */
export const cleanupLocalFile = async (localFilePath) => {
    if (!localFilePath) return false;
    try {
        await fs.unlink(localFilePath);
        return true;
    } catch {
        return false;
    }
};

/**
 * Best-effort cleanup for multiple local files.
 */
export const cleanupLocalFiles = async (paths = []) => {
    const uniquePaths = [...new Set((paths || []).filter(Boolean))];
    await Promise.allSettled(uniquePaths.map((filePath) => cleanupLocalFile(filePath)));
};

/**
 * Extracts a Cloudinary public_id from a res.cloudinary.com delivery URL.
 */
export const extractCloudinaryPublicId = (url) => {
    const raw = String(url || '').trim();
    if (!/^https?:\/\/res\.cloudinary\.com\//i.test(raw)) return '';
    const marker = '/upload/';
    const idx = raw.indexOf(marker);
    if (idx < 0) return '';
    let rest = raw.slice(idx + marker.length).split(/[?#]/)[0];
    const versionMatch = rest.match(/(?:^|\/)v\d+\/(.+)$/);
    if (versionMatch) {
        rest = versionMatch[1];
    } else {
        const parts = rest.split('/').filter(Boolean);
        while (parts.length > 1 && /^[a-z]{1,3}_[^/]+(?:,[a-z]{1,3}_[^/]+)*$/i.test(parts[0])) {
            parts.shift();
        }
        rest = parts.join('/');
    }
    return rest.replace(/\.[^/.]+$/, '');
};

/**
 * Best-effort deletion for a previously stored asset (Cloudinary or MongoDB Media).
 * Leaves local bundled assets (/assets/...) untouched.
 */
export const deleteStoredAsset = async ({ url = '', publicId = '' } = {}) => {
    const rawUrl = String(url || '').trim();
    const explicitId = String(publicId || '').trim();
    if (!rawUrl && !explicitId) return false;

    const mediaMatch = rawUrl.match(/^\/api\/media\/([a-fA-F0-9]{24})(?:[/?#]|$)/i);
    if (mediaMatch && mongoose.isValidObjectId(mediaMatch[1])) {
        try {
            await Media.findByIdAndDelete(mediaMatch[1]);
            return true;
        } catch {
            return false;
        }
    }

    if (explicitId) {
        if (!hasCloudinaryConfig()) return false;
        try {
            await deleteFromCloudinary(explicitId);
            return true;
        } catch {
            return false;
        }
    }

    const parsedPublicId = extractCloudinaryPublicId(rawUrl);
    if (!parsedPublicId || !hasCloudinaryConfig()) return false;
    try {
        await deleteFromCloudinary(parsedPublicId);
        return true;
    } catch {
        return false;
    }
};
