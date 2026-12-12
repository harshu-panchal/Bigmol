import crypto from 'crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I, easy to read out

/**
 * Generates a unique order ID: ORD-{timestamp}-{random8}.
 * The suffix comes from a secure random source so order IDs can't be guessed
 * (public tracking looks orders up by this ID).
 */
export const generateOrderId = () => {
    const bytes = crypto.randomBytes(8);
    let random = '';
    for (const b of bytes) random += ALPHABET[b % ALPHABET.length];
    return `ORD-${Date.now()}-${random}`;
};
