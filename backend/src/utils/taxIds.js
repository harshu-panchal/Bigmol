import ApiError from './ApiError.js';
import { encryptField, decryptField } from './fieldCrypto.js';

// PAN: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
// GSTIN: 2-digit state code + PAN + entity number + 'Z' + check character.
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const clean = (v) => String(v || '').replace(/\s+/g, '').toUpperCase();

/**
 * Check a seller's PAN (required) and GSTIN (optional). A GSTIN must contain
 * the same PAN (characters 3–12). Returns the cleaned values or throws a clear error.
 */
export const validateTaxIds = ({ pan, gstin } = {}, { panRequired = true } = {}) => {
    const p = clean(pan);
    const g = clean(gstin);
    if (!p && panRequired) throw new ApiError(400, 'Enter your PAN (10 characters, e.g. ABCDE1234F).');
    if (p && !PAN_RE.test(p)) throw new ApiError(400, 'That PAN doesn’t look right. It is 10 characters, e.g. ABCDE1234F.');
    if (g && !GSTIN_RE.test(g)) throw new ApiError(400, 'That GSTIN doesn’t look right. It is 15 characters, e.g. 27ABCDE1234F1Z5.');
    if (g && p && g.slice(2, 12) !== p) throw new ApiError(400, 'The GSTIN doesn’t match the PAN (characters 3–12 of a GSTIN are the PAN).');
    return { pan: p, gstin: g };
};

export const maskPan = (pan) => (pan ? `${pan.slice(0, 2)}••••••${pan.slice(-2)}` : '');

/** Store-ready values: PAN encrypted, GSTIN as is (it is printed on invoices anyway). */
export const taxIdsForStorage = ({ pan, gstin }) => ({
    'documents.pan': pan ? encryptField(pan) : '',
    'documents.gst': gstin || '',
});

/** Plain values from a vendor record (for admins). */
export const readTaxIds = (vendor) => ({
    pan: decryptField(vendor?.documents?.pan) || '',
    gstin: vendor?.documents?.gst || '',
});

/** 'missing' | 'unverified' | 'verified' */
export const documentsStatus = (vendor) => {
    const { pan } = readTaxIds(vendor);
    if (!pan) return 'missing';
    return vendor?.documentsVerifiedAt ? 'verified' : 'unverified';
};
