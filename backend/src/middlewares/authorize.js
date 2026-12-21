import ApiError from '../utils/ApiError.js';
import User from '../models/User.model.js';
import Vendor from '../models/Vendor.model.js';
import DeliveryBoy from '../models/DeliveryBoy.model.js';
import Admin from '../models/Admin.model.js';
import { onCacheInvalidation, publishCacheInvalidation } from '../utils/clusterBus.js';

/**
 * Role-based authorization middleware
 * Usage: authorize('admin'), authorize('vendor'), authorize('customer', 'admin')
 */
export const authorize = (...roles) =>
    (req, res, next) => {
        if (!req.user) {
            return next(new ApiError(401, 'Authentication required.'));
        }
        if (!roles.includes(req.user.role)) {
            return next(new ApiError(403, `Access denied. Required role: ${roles.join(' or ')}`));
        }
        next();
    };

export const isTokenIssuedBeforePasswordChange = (doc, decodedUser) => {
    if (!doc?.passwordChangedAt) return false;
    const changedAtMs = new Date(doc.passwordChangedAt).getTime();
    if (!Number.isFinite(changedAtMs)) return false;
    if (Number.isFinite(Number(decodedUser?.iatMs))) {
        return Number(decodedUser.iatMs) < changedAtMs;
    }
    if (!decodedUser?.iat) return false;
    const changedAtSec = Math.floor(changedAtMs / 1000);
    return Number(decodedUser.iat) < changedAtSec;
};

const ACCOUNT_STATUS_TTL_MS = 10_000;
const ACCOUNT_STATUS_MAX_ENTRIES = 25000;
const accountStatusCache = new Map();
const accountStatusInFlight = new Map();

const normalizeAccountRole = (role) => {
    const r = String(role || '').toLowerCase();
    return r === 'superadmin' ? 'admin' : r;
};

const clearLocalAccountStatusCache = (payload) => {
    if (!payload?.role || !payload?.id) return;
    accountStatusCache.delete(`${normalizeAccountRole(payload.role)}:${String(payload.id)}`);
};

export const invalidateAccountStatusCache = (role, id) => {
    if (!role || !id) return;
    const payload = { role: normalizeAccountRole(role), id: String(id) };
    clearLocalAccountStatusCache(payload);
    publishCacheInvalidation('accountStatus', payload);
};

onCacheInvalidation('accountStatus', clearLocalAccountStatusCache);

const loadAccountRecord = async (roleKey, id) => {
    const cacheKey = `${roleKey}:${id}`;
    const now = Date.now();
    const cached = accountStatusCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
        accountStatusCache.delete(cacheKey);
        accountStatusCache.set(cacheKey, cached);
        return cached.record;
    }
    if (cached) {
        accountStatusCache.delete(cacheKey);
    }

    if (accountStatusInFlight.has(cacheKey)) {
        return accountStatusInFlight.get(cacheKey);
    }

    let queryPromise;
    if (roleKey === 'customer') {
        queryPromise = User.findById(id).select('isActive passwordChangedAt').lean();
    } else if (roleKey === 'vendor') {
        queryPromise = Vendor.findById(id).select('status passwordChangedAt').lean();
    } else if (roleKey === 'delivery') {
        queryPromise = DeliveryBoy.findById(id).select('applicationStatus isActive passwordChangedAt').lean();
    } else if (roleKey === 'admin') {
        queryPromise = Admin.findById(id).select('isActive passwordChangedAt').lean();
    } else {
        return null;
    }

    const wrapped = queryPromise
        .then((record) => {
            if (record) {
                if (accountStatusCache.size >= ACCOUNT_STATUS_MAX_ENTRIES) {
                    const oldestKey = accountStatusCache.keys().next().value;
                    if (oldestKey !== undefined) accountStatusCache.delete(oldestKey);
                }
                accountStatusCache.set(cacheKey, {
                    record,
                    expiresAt: Date.now() + ACCOUNT_STATUS_TTL_MS,
                });
            }
            return record;
        })
        .finally(() => {
            accountStatusInFlight.delete(cacheKey);
        });

    accountStatusInFlight.set(cacheKey, wrapped);
    return wrapped;
};

/**
 * Enforce latest account state on every protected request (with short bounded TTL cache + explicit invalidation).
 * Prevents stale tokens from bypassing suspension/deactivation or password resets.
 */
export const enforceAccountStatus = async (req, res, next) => {
    try {
        if (!req.user?.id || !req.user?.role) {
            return next(new ApiError(401, 'Authentication required.'));
        }

        const roleKey = normalizeAccountRole(req.user.role);
        if (!['customer', 'vendor', 'delivery', 'admin'].includes(roleKey)) {
            return next(new ApiError(403, 'Access denied.'));
        }

        const record = await loadAccountRecord(roleKey, String(req.user.id));
        if (!record) return next(new ApiError(401, 'Account not found.'));

        if (roleKey === 'customer') {
            if (!record.isActive) return next(new ApiError(403, 'Account is deactivated. Contact support.'));
            if (isTokenIssuedBeforePasswordChange(record, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        if (roleKey === 'vendor') {
            if (record.status !== 'approved') {
                return next(new ApiError(403, `Vendor account is ${record.status}.`));
            }
            if (isTokenIssuedBeforePasswordChange(record, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        if (roleKey === 'delivery') {
            if (record.applicationStatus !== 'approved') {
                return next(new ApiError(403, `Delivery account is ${record.applicationStatus}.`));
            }
            if (!record.isActive) {
                return next(new ApiError(403, 'Account is deactivated. Contact admin.'));
            }
            if (isTokenIssuedBeforePasswordChange(record, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        if (roleKey === 'admin') {
            if (!record.isActive) return next(new ApiError(403, 'Admin account is deactivated.'));
            if (isTokenIssuedBeforePasswordChange(record, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        return next(new ApiError(403, 'Access denied.'));
    } catch (err) {
        return next(err);
    }
};
