import crypto from 'crypto';

const DEFAULT_DOC_TOKEN_TTL_MS = 10 * 60 * 1000;

const getDocSigningKey = () => {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET must be set before signing or verifying delivery document URLs.');
    }
    return crypto.createHmac('sha256', secret).update('delivery-doc-v1').digest();
};

export const buildDeliveryDocToken = (relativePath, ttlMs = DEFAULT_DOC_TOKEN_TTL_MS) => {
    const exp = Date.now() + ttlMs;
    const payload = `${relativePath}|${exp}`;
    const signature = crypto
        .createHmac('sha256', getDocSigningKey())
        .update(payload)
        .digest('hex');
    return `${exp}.${signature}`;
};

export const isValidDeliveryDocToken = (relativePath, rawToken) => {
    if (!rawToken) return false;
    const [expRaw, providedSignature] = String(rawToken).split('.');
    const exp = Number(expRaw);
    if (!Number.isFinite(exp) || exp <= Date.now() || !providedSignature) return false;

    const payload = `${relativePath}|${exp}`;
    let expectedSignature;
    try {
        expectedSignature = crypto
            .createHmac('sha256', getDocSigningKey())
            .update(payload)
            .digest('hex');
    } catch {
        return false;
    }

    if (providedSignature.length !== expectedSignature.length) return false;
    return crypto.timingSafeEqual(Buffer.from(providedSignature), Buffer.from(expectedSignature));
};
