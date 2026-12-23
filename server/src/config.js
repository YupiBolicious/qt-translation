import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

function toInt(value, fallback) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const config = {
  port: toInt(process.env.PORT, 3001),
  databaseUrl: process.env.DATABASE_URL || '',
  testDatabaseUrl: process.env.TEST_DATABASE_URL || '',
  storageDir: path.resolve(serverRoot, process.env.STORAGE_DIR || './storage'),
  maxUploadMb: toInt(process.env.MAX_UPLOAD_MB, 10),
  pageSize: 25,
  libreTranslateUrl: (process.env.LIBRETRANSLATE_URL || '').replace(/\/+$/, ''),
  libreTranslateApiKey: process.env.LIBRETRANSLATE_API_KEY || '',
  libreTranslateTimeoutMs: toInt(process.env.LIBRETRANSLATE_TIMEOUT_MS, 15000),
};

export function getMaxUploadBytes() {
  return config.maxUploadMb * 1024 * 1024;
}
