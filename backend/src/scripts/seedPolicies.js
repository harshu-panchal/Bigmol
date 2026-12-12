/**
 * Idempotent seed script to populate Privacy Policy & Terms & Conditions content in MongoDB.
 * Also seeds Returns & Refunds if missing or empty (pass --all to overwrite refund-policy too).
 *
 * Run: node src/scripts/seedPolicies.js
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import Policy from '../models/Policy.model.js';
import { DEFAULT_POLICIES } from '../constants/defaultPolicies.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const overwriteAll = process.argv.includes('--all');
const ALWAYS_UPDATE_TYPES = ['privacy-policy', 'terms-conditions'];

async function seedPolicies() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI not set in backend/.env');
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB.');

  for (const [type, content] of Object.entries(DEFAULT_POLICIES)) {
    const existing = await Policy.findOne({ type }).lean();
    const shouldWrite =
      overwriteAll ||
      ALWAYS_UPDATE_TYPES.includes(type) ||
      !existing ||
      !String(existing.content || '').trim();

    if (!shouldWrite) {
      console.log(`Skipped "${type}" (already populated; pass --all to overwrite).`);
      continue;
    }

    await Policy.findOneAndUpdate(
      { type },
      { $set: { type, content, isActive: true } },
      { upsert: true, new: true, runValidators: true }
    );
    console.log(`Upserted "${type}" (${content.length} chars).`);
  }

  await mongoose.disconnect();
  console.log('Disconnected from MongoDB.');
}

seedPolicies().catch(async (err) => {
  console.error('Failed to seed policies:', err.message);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
