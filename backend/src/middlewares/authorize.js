import ApiError from '../utils/ApiError.js';
import User from '../models/User.model.js';
import Vendor from '../models/Vendor.model.js';
import DeliveryBoy from '../models/DeliveryBoy.model.js';
import Admin from '../models/Admin.model.js';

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

const isTokenIssuedBeforePasswordChange = (doc, decodedUser) => {
    if (!doc?.passwordChangedAt || !decodedUser?.iat) return false;
    const changedAtSec = Math.floor(new Date(doc.passwordChangedAt).getTime() / 1000);
    return Number(decodedUser.iat) < changedAtSec;
};

/**
 * Enforce latest account state on every protected request.
 * Prevents stale tokens from bypassing suspension/deactivation or password resets.
 */
export const enforceAccountStatus = async (req, res, next) => {
    try {
        if (!req.user?.id || !req.user?.role) {
            return next(new ApiError(401, 'Authentication required.'));
        }

        const role = String(req.user.role).toLowerCase();

        if (role === 'customer') {
            const user = await User.findById(req.user.id).select('isActive isVerified passwordChangedAt').lean();
            if (!user) return next(new ApiError(401, 'Account not found.'));
            if (!user.isActive) return next(new ApiError(403, 'Account is deactivated. Contact support.'));
            if (!user.isVerified) return next(new ApiError(403, 'Please verify your email first.'));
            if (isTokenIssuedBeforePasswordChange(user, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        if (role === 'vendor') {
            const vendor = await Vendor.findById(req.user.id).select('status isVerified passwordChangedAt').lean();
            if (!vendor) return next(new ApiError(401, 'Account not found.'));
            if (!vendor.isVerified) return next(new ApiError(403, 'Please verify your email first.'));
            if (vendor.status !== 'approved') {
                return next(new ApiError(403, `Vendor account is ${vendor.status}.`));
            }
            if (isTokenIssuedBeforePasswordChange(vendor, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        if (role === 'delivery') {
            const deliveryBoy = await DeliveryBoy.findById(req.user.id).select('applicationStatus isActive passwordChangedAt').lean();
            if (!deliveryBoy) return next(new ApiError(401, 'Account not found.'));
            if (deliveryBoy.applicationStatus !== 'approved') {
                return next(new ApiError(403, `Delivery account is ${deliveryBoy.applicationStatus}.`));
            }
            if (!deliveryBoy.isActive) {
                return next(new ApiError(403, 'Account is deactivated. Contact admin.'));
            }
            if (isTokenIssuedBeforePasswordChange(deliveryBoy, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        if (role === 'admin' || role === 'superadmin') {
            const admin = await Admin.findById(req.user.id).select('isActive passwordChangedAt').lean();
            if (!admin) return next(new ApiError(401, 'Account not found.'));
            if (!admin.isActive) return next(new ApiError(403, 'Admin account is deactivated.'));
            if (isTokenIssuedBeforePasswordChange(admin, req.user)) {
                return next(new ApiError(401, 'Session expired due to password change. Please login again.'));
            }
            return next();
        }

        return next(new ApiError(403, 'Access denied.'));
    } catch (err) {
        return next(err);
    }
};
