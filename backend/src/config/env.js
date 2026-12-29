// Validates required environment variables at startup
const requiredEnvVars = [
    'MONGO_URI',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'FIREBASE_SERVICE_ACCOUNT',
];

const PLACEHOLDER_SECRET_PATTERNS = [
    /change[_-]?this/i,
    /placeholder/i,
    /your[_-]?(access|refresh)?[_-]?secret/i,
    /example/i,
    /replace[_-]?me/i,
];

const isPlaceholderSecret = (value) => {
    const text = String(value || '').trim();
    return !text || PLACEHOLDER_SECRET_PATTERNS.some((rx) => rx.test(text));
};

export const validateEnv = () => {
    const isProduction = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
    const missing = requiredEnvVars.filter((key) => !process.env[key]);
    if (missing.length > 0) {
        throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }

    if (process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET) {
        throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be distinct values.');
    }

    if (process.env.BANK_ENCRYPTION_KEY) {
        const rawKey = String(process.env.BANK_ENCRYPTION_KEY);
        if (!/^[0-9a-fA-F]{64}$/.test(rawKey)) {
            throw new Error('BANK_ENCRYPTION_KEY must be 64 hex characters (32 bytes).');
        }
    } else if (isProduction) {
        throw new Error('Missing required environment variables: BANK_ENCRYPTION_KEY');
    }

    if (isProduction) {
        if (String(process.env.JWT_SECRET).length < 32 || String(process.env.JWT_REFRESH_SECRET).length < 32) {
            throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be at least 32 characters in production.');
        }
        if (isPlaceholderSecret(process.env.JWT_SECRET) || isPlaceholderSecret(process.env.JWT_REFRESH_SECRET)) {
            throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must not use placeholder values in production.');
        }
        if (process.env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_WEBHOOK_SECRET) {
            throw new Error('RAZORPAY_WEBHOOK_SECRET is required when RAZORPAY_KEY_ID is configured in production.');
        }
    }

    console.log('Environment variables validated successfully');
};
