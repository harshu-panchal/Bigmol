/**
 * Shared password hashing & verification backed by native C++ `bcrypt` (libuv threadpool)
 * so password logins and signups never block the Node.js event loop.
 */
import bcrypt from 'bcrypt';

const DEFAULT_BCRYPT_ROUNDS = 10;

export const getBcryptRounds = () => {
    const configured = Number(process.env.BCRYPT_ROUNDS);
    if (!Number.isFinite(configured)) return DEFAULT_BCRYPT_ROUNDS;
    return Math.min(14, Math.max(10, Math.round(configured)));
};

export const hashPassword = async (plainPassword) =>
    bcrypt.hash(String(plainPassword), getBcryptRounds());

export const verifyPassword = async (candidatePassword, passwordHash) => {
    if (!candidatePassword || !passwordHash) return false;
    return bcrypt.compare(String(candidatePassword), passwordHash);
};

/**
 * Attach uniform password-hashing pre-save hook and `comparePassword` instance method
 * to an auth Mongoose schema.
 */
export const attachPasswordAuth = (schema) => {
    schema.pre('save', async function hashModifiedPassword(next) {
        if (!this.isModified('password') || !this.password) return next();
        this.password = await hashPassword(this.password);
        if (!this.isNew && !this.isModified('passwordChangedAt')) {
            this.passwordChangedAt = new Date();
        }
        next();
    });

    schema.methods.comparePassword = async function comparePassword(candidatePassword) {
        return verifyPassword(candidatePassword, this.password);
    };
};
