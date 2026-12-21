import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Expand libuv's worker pool before crypto/DNS work begins so concurrent native bcrypt calls scale across cores.
if (!process.env.UV_THREADPOOL_SIZE) {
    process.env.UV_THREADPOOL_SIZE = '16';
}

// Always backend/.env, whichever folder the app is started from.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
