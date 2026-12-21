import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const JWT_OPTIONS = {
    algorithm: 'HS256',
};

export const signAccessToken = (payload) =>
    jwt.sign({ ...payload, tokenType: 'access', iatMs: Date.now() }, process.env.JWT_SECRET, {
        ...JWT_OPTIONS,
        jwtid: crypto.randomUUID(),
        expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    });

export const signRefreshToken = (payload) =>
    jwt.sign({ ...payload, tokenType: 'refresh', iatMs: Date.now() }, process.env.JWT_REFRESH_SECRET, {
        ...JWT_OPTIONS,
        jwtid: crypto.randomUUID(),
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    });

export const verifyAccessToken = (token) => {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded?.tokenType && decoded.tokenType !== 'access') {
        throw new Error('Invalid token type.');
    }
    return decoded;
};

export const verifyRefreshToken = (token) => {
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });
    if (decoded?.tokenType && decoded.tokenType !== 'refresh') {
        throw new Error('Invalid token type.');
    }
    return decoded;
};
