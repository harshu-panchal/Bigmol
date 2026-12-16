import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// Always backend/.env, whichever folder the app is started from.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
