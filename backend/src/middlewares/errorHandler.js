import ApiError from '../utils/ApiError.js';
import { cleanupLocalFiles } from '../services/upload.service.js';

const collectUploadedPaths = (req) => {
    const paths = [];
    if (req?.file?.path) paths.push(req.file.path);
    if (Array.isArray(req?.files)) {
        for (const f of req.files) {
            if (f?.path) paths.push(f.path);
        }
    } else if (req?.files && typeof req.files === 'object') {
        for (const list of Object.values(req.files)) {
            if (Array.isArray(list)) {
                for (const f of list) {
                    if (f?.path) paths.push(f.path);
                }
            }
        }
    }
    return paths;
};

// Global error handler — must be last middleware in Express
const errorHandler = (err, req, res, next) => {
    const uploadedPaths = collectUploadedPaths(req);
    if (uploadedPaths.length > 0) {
        cleanupLocalFiles(uploadedPaths).catch(() => {});
    }

    let error = err;

    // Wrap non-ApiError instances
    if (!(error instanceof ApiError)) {
        let statusCode = error.statusCode || error.status || 500;
        let message = error.message || 'Internal Server Error';

        if (err.name === 'MulterError') {
            statusCode = 400;
            if (err.code === 'LIMIT_FILE_SIZE') message = 'Uploaded file is too large.';
        } else if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && statusCode === 400)) {
            statusCode = 400;
            message = 'Invalid JSON request payload.';
        }

        error = new ApiError(statusCode, message, error.errors || [], err.stack);
    }

    // Mongoose duplicate key error
    if (err.code === 11000) {
        const field = Object.keys(err.keyValue || {})[0] || 'record';
        error = new ApiError(409, `${field} already exists.`);
    }

    // Mongoose validation error
    if (err.name === 'ValidationError') {
        const errors = Object.values(err.errors || {}).map((e) => ({
            field: e.path,
            message: e.message,
        }));
        error = new ApiError(400, 'Validation failed', errors);
    }

    // Mongoose cast error (invalid ObjectId)
    if (err.name === 'CastError') {
        error = new ApiError(400, `Invalid ${err.path}: ${err.value}`);
    }

    const status = error.statusCode || 500;
    const isProduction = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
    if (status >= 500) {
        console.error('[error]', req.method, req.originalUrl, err?.stack || err?.message || err);
    }

    const response = {
        success: false,
        message: isProduction && status >= 500 ? 'Internal Server Error' : error.message,
        ...(error.errors?.length > 0 && { errors: error.errors }),
        ...(process.env.NODE_ENV === 'development' && { stack: error.stack }),
    };

    res.status(status).json(response);
};

export default errorHandler;
