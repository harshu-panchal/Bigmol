import multer from 'multer';
import crypto from 'crypto';
import ApiError from '../utils/ApiError.js';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const ALLOWED_IMAGE_MIME_TO_EXT = {
    'image/jpeg': ['.jpg', '.jpeg'],
    'image/png': ['.png'],
    'image/webp': ['.webp'],
    'image/gif': ['.gif'],
};
const ALLOWED_DOC_MIME_TO_EXT = {
    ...ALLOWED_IMAGE_MIME_TO_EXT,
    'application/pdf': ['.pdf'],
};
const ALLOWED_MIME_TYPES = Object.keys(ALLOWED_IMAGE_MIME_TO_EXT);
const ALLOWED_DOCUMENT_MIME_TYPES = Object.keys(ALLOWED_DOC_MIME_TO_EXT);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_DOCUMENT_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TMP_UPLOAD_DIR = path.resolve(__dirname, '../../uploads/tmp');
const DELIVERY_DOCS_DIR = path.resolve(__dirname, '../../uploads/delivery-docs');
const DELIVERY_AVATARS_DIR = path.resolve(__dirname, '../../uploads/delivery-avatars');
fs.mkdirSync(TMP_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DELIVERY_DOCS_DIR, { recursive: true });
fs.mkdirSync(DELIVERY_AVATARS_DIR, { recursive: true });

const safeExtensionForFile = (file, mimeMap) => {
    const allowedExts = mimeMap[file?.mimetype];
    if (!allowedExts) return null;
    const ext = path.extname(file?.originalname || '').toLowerCase();
    return allowedExts.includes(ext) ? ext : allowedExts[0];
};

const detectMagicSignature = (buf) => {
    if (!buf || buf.length < 4) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (
        buf.length >= 8 &&
        buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
        buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    ) return 'image/png';
    if (
        buf.length >= 4 &&
        buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38
    ) return 'image/gif';
    if (
        buf.length >= 12 &&
        buf.toString('ascii', 0, 4) === 'RIFF' &&
        buf.toString('ascii', 8, 12) === 'WEBP'
    ) return 'image/webp';
    if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
    return null;
};

const collectRequestFiles = (req) => {
    const out = [];
    if (req.file) out.push(req.file);
    if (Array.isArray(req.files)) out.push(...req.files);
    else if (req.files && typeof req.files === 'object') {
        for (const list of Object.values(req.files)) {
            if (Array.isArray(list)) out.push(...list);
        }
    }
    return out;
};

const unlinkPathsBestEffort = async (paths = []) => {
    await Promise.allSettled(
        [...new Set(paths.filter(Boolean))].map((p) => fsPromises.unlink(p))
    );
};

const verifyUploadedFiles = (allowedDetectedTypes) => async (req, res, next) => {
    const files = collectRequestFiles(req);
    if (files.length === 0) return next();

    const filePaths = files.map((f) => f.path).filter(Boolean);
    res.on('finish', () => {
        if (res.statusCode >= 400 && filePaths.length > 0) {
            unlinkPathsBestEffort(filePaths).catch(() => {});
        }
    });

    try {
        for (const file of files) {
            if (!file?.path) continue;
            const handle = await fsPromises.open(file.path, 'r');
            try {
                const header = Buffer.alloc(16);
                const { bytesRead } = await handle.read(header, 0, 16, 0);
                const detected = detectMagicSignature(header.subarray(0, bytesRead));
                if (!detected || !allowedDetectedTypes.includes(detected)) {
                    await unlinkPathsBestEffort(filePaths);
                    return next(new ApiError(400, 'Uploaded file content does not match an allowed file format.'));
                }
            } finally {
                await handle.close();
            }
        }
        next();
    } catch (err) {
        await unlinkPathsBestEffort(filePaths);
        next(err);
    }
};

const makeDiskFilename = (prefixDefault, mimeMap, idPrefix = '') => (req, file, cb) => {
    const ext = safeExtensionForFile(file, mimeMap);
    if (!ext) {
        return cb(new ApiError(400, 'Invalid file extension or MIME type.'));
    }
    const safeBaseName = (file.originalname || prefixDefault)
        .replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9-_]/g, '_')
        .slice(0, 48);
    const rand = crypto.randomBytes(6).toString('hex');
    const prefix = idPrefix ? `${idPrefix(req)}-` : '';
    cb(null, `${prefix}${Date.now()}-${rand}-${safeBaseName}${ext}`);
};

const imageDiskStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, TMP_UPLOAD_DIR);
    },
    filename: makeDiskFilename('file', ALLOWED_IMAGE_MIME_TO_EXT),
});

const documentTmpStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, TMP_UPLOAD_DIR);
    },
    filename: makeDiskFilename('document', ALLOWED_DOC_MIME_TO_EXT),
});

const csvMemoryStorage = multer.memoryStorage();

const deliveryDocumentStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, DELIVERY_DOCS_DIR);
    },
    filename: makeDiskFilename('document', ALLOWED_DOC_MIME_TO_EXT),
});

const deliveryAvatarStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, DELIVERY_AVATARS_DIR);
    },
    filename: makeDiskFilename('avatar', ALLOWED_IMAGE_MIME_TO_EXT, (req) => req.user?.id || 'rider'),
});

const fileFilter = (req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype) && safeExtensionForFile(file, ALLOWED_IMAGE_MIME_TO_EXT)) {
        cb(null, true);
    } else {
        cb(new ApiError(400, 'Invalid file type. Only JPEG, PNG, WEBP, and GIF are allowed.'), false);
    }
};

const documentFileFilter = (req, file, cb) => {
    if (ALLOWED_DOCUMENT_MIME_TYPES.includes(file.mimetype) && safeExtensionForFile(file, ALLOWED_DOC_MIME_TO_EXT)) {
        cb(null, true);
    } else {
        cb(
            new ApiError(
                400,
                'Invalid file type. Only PDF, JPEG, PNG, WEBP, and GIF are allowed.'
            ),
            false
        );
    }
};

// Single image upload
export const uploadSingle = (fieldName) => [
    multer({ storage: imageDiskStorage, fileFilter, limits: { fileSize: MAX_FILE_SIZE } }).single(fieldName),
    verifyUploadedFiles(ALLOWED_MIME_TYPES),
];

// Multiple images upload (max 5)
export const uploadMultiple = (fieldName, maxCount = 5) => [
    multer({ storage: imageDiskStorage, fileFilter, limits: { fileSize: MAX_FILE_SIZE } }).array(fieldName, maxCount),
    verifyUploadedFiles(ALLOWED_MIME_TYPES),
];

// Single document upload (pdf or image)
export const uploadDocumentSingle = (fieldName) => [
    multer({
        storage: documentTmpStorage,
        fileFilter: documentFileFilter,
        limits: { fileSize: MAX_DOCUMENT_FILE_SIZE },
    }).single(fieldName),
    verifyUploadedFiles(ALLOWED_DOCUMENT_MIME_TYPES),
];

// Multiple named document uploads (used for delivery registration docs)
export const uploadDeliveryDocuments = (fields) => [
    multer({
        storage: deliveryDocumentStorage,
        fileFilter: documentFileFilter,
        limits: { fileSize: MAX_DOCUMENT_FILE_SIZE },
    }).fields(fields),
    verifyUploadedFiles(ALLOWED_DOCUMENT_MIME_TYPES),
];

export const uploadDeliveryAvatar = [
    multer({
        storage: deliveryAvatarStorage,
        fileFilter,
        limits: { fileSize: 2 * 1024 * 1024 } // 2MB for avatar
    }).single('avatar'),
    verifyUploadedFiles(ALLOWED_MIME_TYPES),
];

// CSV upload for bulk operations
export const uploadCSV = multer({
    storage: csvMemoryStorage,
    fileFilter: (req, file, cb) => {
        if ((file.mimetype === 'text/csv' || file.mimetype === 'application/csv' || file.originalname.toLowerCase().endsWith('.csv')) && !file.originalname.toLowerCase().endsWith('.exe')) {
            cb(null, true);
        } else {
            cb(new ApiError(400, 'Only CSV files are allowed for bulk upload.'), false);
        }
    },
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB for CSV
}).single('file');
