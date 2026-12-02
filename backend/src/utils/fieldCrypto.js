import crypto from 'crypto';

// AES-256-GCM for sensitive fields at rest (bank account number, UPI ID).
// Stored as "enc:v1:<iv>:<tag>:<data>" (base64). Values without the prefix are
// legacy plaintext and are returned as-is; they get encrypted on the next save.
const PREFIX = 'enc:v1:';

const getKey = () => {
    const raw = process.env.BANK_ENCRYPTION_KEY;
    if (!raw) throw new Error('BANK_ENCRYPTION_KEY is not set.');
    const key = Buffer.from(raw, 'hex');
    if (key.length !== 32) throw new Error('BANK_ENCRYPTION_KEY must be 64 hex characters (32 bytes).');
    return key;
};

export const encryptField = (value) => {
    if (value === undefined || value === null || value === '') return value;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
    const data = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
    return `${PREFIX}${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
};

export const decryptField = (value) => {
    if (typeof value !== 'string' || !value.startsWith(PREFIX)) return value;
    try {
        const parts = value.slice(PREFIX.length).split(':');
        if (parts.length !== 3) return '';
        const [iv, tag, data] = parts.map((p) => Buffer.from(p, 'base64'));
        if (iv.length !== 12 || tag.length !== 16) return '';
        const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch (err) {
        console.warn('[fieldCrypto] Failed to decrypt field value:', err?.message || 'corrupt ciphertext');
        return '';
    }
};

// Plain bank details for code that needs the real values (payout, last-4 masks).
export const readBankDetails = (vendor) => {
    const bank = vendor?.bankDetails || {};
    return {
        accountName: bank.accountName || '',
        bankName: bank.bankName || '',
        ifscCode: bank.ifscCode || '',
        accountNumber: decryptField(bank.accountNumber) || '',
        upiId: decryptField(vendor?.upiId) || '',
    };
};

// Payouts wait this long after bank / UPI details change.
export const BANK_CHANGE_HOLD_HOURS = 24;

export const payoutsHeldUntil = (vendor) => {
    const at = vendor?.bankDetailsUpdatedAt ? new Date(vendor.bankDetailsUpdatedAt) : null;
    if (!at) return null;
    const until = new Date(at.getTime() + BANK_CHANGE_HOLD_HOURS * 3600 * 1000);
    return until > new Date() ? until : null;
};

const maskUpi = (upi) => {
    const [user, host] = String(upi).split('@');
    if (!host) return '';
    return `${user.slice(0, 2)}${'•'.repeat(Math.max(user.length - 2, 2))}@${host}`;
};

// What the seller (and the payout screens) can see: never the full account number.
export const bankSummary = (vendor) => {
    const bank = readBankDetails(vendor);
    return {
        ready: Boolean(bank.accountNumber && bank.ifscCode && bank.accountName),
        accountName: bank.accountName,
        bankName: bank.bankName,
        ifscCode: bank.ifscCode,
        accountLast4: bank.accountNumber ? bank.accountNumber.slice(-4) : '',
        upiId: bank.upiId ? maskUpi(bank.upiId) : '',
        hasUpi: Boolean(bank.upiId),
        updatedAt: vendor?.bankDetailsUpdatedAt || null,
        payoutsHeldUntil: payoutsHeldUntil(vendor),
    };
};

export const BANK_SELECT ='+bankDetails.accountNumber +bankDetails.ifscCode +bankDetails.accountName +bankDetails.bankName +upiId bankDetailsUpdatedAt';
