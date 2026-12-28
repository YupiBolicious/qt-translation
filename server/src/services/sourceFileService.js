import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { AppError } from '../utils/AppError.js';
import { parseTsXml, assertSafeXml } from '../utils/parser.js';
import { createSourceFileWithEntries, deleteSourceFile as deleteSourceFileRow } from '../db/sc-queries.js';
import { getLanguageByLocaleCode, getSourceFileById,
  findScFileByVersionAndName, findVersionByFirmwareAndName,
  findFirmwareByName, createFirmware
 } from '../db/list-queries.js';

const TS_EXTENSION = '.ts';

export function getSourcesDir() {
  return path.join(config.storageDir, 'sources');
}

export function getArchivesDir() {
  return path.join(config.storageDir, 'archives');
}

export async function ensureStorageDirs() {
  await fs.mkdir(getSourcesDir(), { recursive: true });
  await fs.mkdir(getArchivesDir(), { recursive: true });
}

function slugifyCode(value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'firmware';
}

async function getOrCreateFirmwareByName(name) {
  const trimmedName = String(name || '').trim();
  if (!trimmedName) {
    throw new AppError(400, 'Application/Firmware name is required.');
  }
  if (trimmedName.length > 50) {
    throw new AppError(400, 'Firmware name is too long (max 50 characters).');
  }

  const existing = await findFirmwareByName(trimmedName);
  if (existing) return existing;

  const baseCode = slugifyCode(trimmedName).slice(0, 50);
  let candidate = baseCode;
  for (let i = 0; i < 20; i += 1) {
    try {
      return await createFirmware({ name: trimmedName, code: candidate });
    } catch (err) {
      // Unique conflict on code: retry with suffix.
      if (err?.code === '23505') {
        const suffix = `-${crypto.randomBytes(2).toString('hex')}`;
        candidate = `${baseCode.slice(0, Math.max(1, 50 - suffix.length))}${suffix}`;
        continue;
      }
      throw err;
    }
  }

  throw new AppError(500, 'Failed to create firmware name.');
}

export function validateUploadMeta({ originalFilename, size, firmwareName, version }) {
  if (!firmwareName || typeof firmwareName !== 'string' || !firmwareName.trim()) {
    throw new AppError(400, 'Application/Firmware name is required.');
  }
  const trimmedName = firmwareName.trim();
  if (trimmedName.length > 50) {
    throw new AppError(400, 'Firmware name is too long (max 50 characters).');
  }
  if (!version || typeof version !== 'string' || !version.trim()) {
    throw new AppError(400, 'Version is required.');
  }
  const trimmedVersion = version.trim();
  if (trimmedVersion.length > 100) {
    throw new AppError(400, 'Version is too long (max 100 characters).');
  }
  if (!originalFilename || typeof originalFilename !== 'string') {
    throw new AppError(400, 'A .ts file is required.');
  }
  if (path.extname(originalFilename).toLowerCase() !== TS_EXTENSION) {
    throw new AppError(400, 'Only .ts files are allowed.');
  }
  if (!size || size <= 0) {
    throw new AppError(400, 'The uploaded file is empty.');
  }
  const maxBytes = config.maxUploadMb * 1024 * 1024;
  if (size > maxBytes) {
    throw new AppError(400, `File is too large. Maximum size is ${config.maxUploadMb} MB.`);
  }
  return { firmwareName: trimmedName, version: trimmedVersion, originalFilename };
}

export async function importSourceFile({ file, firmwareName, version }) {
  if (!file) {
    throw new AppError(400, 'A .ts file is required.');
  }

  const meta = validateUploadMeta({
    originalFilename: file.originalname,
    size: file.size,
    firmwareName,
    version,
  });

  const firmware = await getOrCreateFirmwareByName(meta.firmwareName);

  // Read buffer (multer memory storage gives us buffer)
  const xmlString = file.buffer.toString('utf8');

  // Server-side validation: well-formed XML, root TS, XXE/entity safety.
  assertSafeXml(xmlString);
  const parsed = parseTsXml(xmlString);

  // Source language must match a row in languages.
  const language = await getLanguageByLocaleCode(parsed.sourceLanguage);
  if (!language) {
    throw new AppError(
      400,
      `Source language "${parsed.sourceLanguage}" is not registered in the languages table. Add the language before uploading this file.`
    );
  }

  // Pre-check duplicate filename in same version (friendly 409). The DB constraint is the final guard.
  const existingVersion = await findVersionByFirmwareAndName(firmware.id, meta.version);
  if (existingVersion) {
    const existing = await findScFileByVersionAndName(existingVersion.id, meta.originalFilename);
    if (existing) {
      throw new AppError(
        409,
        `A file named "${meta.originalFilename}" already exists in this version. Create a new version or delete the old upload.`
      );
    }
  }

  await ensureStorageDirs();
  const storedName = `${crypto.randomUUID()}.ts`;
  const storagePath = path.join(getSourcesDir(), storedName);
  const relativeStoragePath = path.relative(config.storageDir, storagePath).replaceAll('\\', '/');
  const checksum = crypto.createHash('sha256').update(file.buffer).digest('hex');

  await fs.writeFile(storagePath, file.buffer);

  try {
    const created = await createSourceFileWithEntries({
      firmwareId: firmware.id,
      version: meta.version,
      originalFilename: meta.originalFilename,
      storagePath: relativeStoragePath,
      sourceLanguageId: language.id,
      contextCount: parsed.contextCount,
      messageCount: parsed.messageCount,
      qtTsVersion: parsed.qtTsVersion,
      checksum,
      entries: parsed.entries,
    });

    return {
      id: created.id,
      fw_id: firmware.id,
      firmware_name: firmware.name,
      fwv_id: created.fwv_id ?? created.fw_id,
      version: meta.version,
      original_filename: created.original_filename,
      source_locale: parsed.sourceLanguage,
      source_language_name: language.label,
      context_count: parsed.contextCount,
      message_count: parsed.messageCount,
      qt_ts_version: parsed.qtTsVersion,
      checksum,
    };
  } catch (err) {
    // Roll back file on any failure.
    await safeDeleteDiskFile(storagePath);
    if (err?.code === 'DUPLICATE_FILENAME' || err?.code === '23505') {
      throw new AppError(
        409,
        `A file named "${meta.originalFilename}" already exists in this version. Create a new version or delete the old upload.`
      );
    }
    throw err;
  }
}

export async function safeDeleteDiskFile(absolutePath) {
  try {
    await fs.unlink(absolutePath);
  } catch (err) {
    if (err?.code === 'ENOENT') return;
    console.error(`[storage] Failed to delete file on disk: ${absolutePath}`, err);
  }
}

export function resolveStoragePath(relativeOrAbsolutePath) {
  if (!relativeOrAbsolutePath) return null;
  if (path.isAbsolute(relativeOrAbsolutePath)) return relativeOrAbsolutePath;
  return path.resolve(config.storageDir, relativeOrAbsolutePath);
}

export async function removeSourceFile(id) {
  const row = await getSourceFileById(Number(id));
  if (!row) {
    throw new AppError(404, 'Source file not found.');
  }

  // Delete DB row first (cascades entries). Then delete file on disk.
  const deleted = await deleteSourceFileRow(Number(id));
  if (!deleted) {
    throw new AppError(404, 'Source file not found.');
  }

  const absolutePath = resolveStoragePath(deleted.sc_path ?? deleted.storage_path);
  if (absolutePath) {
    try {
      await fs.unlink(absolutePath);
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        // Log a failed disk delete instead of failing the request.
        console.error(`[storage] Failed to delete file on disk after DB delete: ${absolutePath}`, err);
      }
    }
  }

  return { id: deleted.id, original_filename: deleted.original_filename };
}

