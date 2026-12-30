import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { AppError } from '../utils/AppError.js';
import { getSourceFileById, getLanguageById } from '../db/list-queries.js';
import {
  getTranslationJobForRender,
  getTranslationsForRender,
  createTranslationArchive,
  listTranslationArchives,
  getTranslationArchiveById,
  deleteTranslationArchiveById,
} from '../db/translate-render.js';
import { resolveStoragePath } from './sourceFileService.js';

function getArchivesDir() {
  return path.join(config.storageDir, 'archives');
}

async function ensureArchivesDir() {
  await fs.mkdir(getArchivesDir(), { recursive: true });
}

function escapeXmlText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizePluralForms(pluralForms, translatedText) {
  if (Array.isArray(pluralForms)) return pluralForms.map((v) => String(v ?? ''));
  if (pluralForms && typeof pluralForms === 'object') {
    // In case JSONB comes back as object-like; preserve numeric order when possible.
    const entries = Object.entries(pluralForms)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, v]) => String(v ?? ''));
    if (entries.length) return entries;
  }
  if (typeof translatedText === 'string' && translatedText !== '') return [translatedText];
  return [];
}

function buildTranslationXml(originalTranslationTag, entry) {
  const translatedText = entry?.translated_text ?? '';
  const isNumerus = Boolean(entry?.is_numerus);
  const hasText = typeof translatedText === 'string' && translatedText.trim() !== '';

  // Preserve numerus attribute if present in original tag.
  const numerusAttrMatch = originalTranslationTag.match(/\bnumerus\s*=\s*(["'])yes\1/i);
  const isNumerusTag = Boolean(numerusAttrMatch) || isNumerus;

  if (isNumerusTag) {
    const forms = normalizePluralForms(entry?.plural_forms, translatedText);
    // If no plural forms were stored, keep a single empty form or derive from translatedText.
    const effectiveForms = forms.length > 0 ? forms : (hasText ? [translatedText] : ['']);
    // Preserve unfinished when there is no actual translation content.
    const allEmpty = effectiveForms.every((f) => String(f).trim() === '');
    const typeAttr = allEmpty ? ' type="unfinished"' : '';
    const inner = effectiveForms
      .map((form) => `<numerusform>${escapeXmlText(form)}</numerusform>`)
      .join('');
    return `<translation${typeAttr}>${inner}</translation>`;
  }

  if (hasText) {
    return `<translation>${escapeXmlText(translatedText)}</translation>`;
  }

  // No translated text: keep unfinished empty translation.
  return '<translation type="unfinished"></translation>';
}

function replaceTranslationInMessageBlock(messageBlock, entry) {
  const translationRe = /<translation\b[^>]*\/>|<translation\b[^>]*>[\s\S]*?<\/translation>/;
  const match = messageBlock.match(translationRe);
  if (!match) {
    // No translation tag found; append one before </message> (rare, but safe).
    const insertion = buildTranslationXml('<translation type="unfinished"></translation>', entry);
    return messageBlock.replace(/<\/message>/, `    ${insertion}\n</message>`);
  }
  const replacement = buildTranslationXml(match[0], entry);
  return messageBlock.replace(translationRe, replacement);
}

export function renderTranslatedTsXml(sourceXml, translationsInOrder) {
  let out = '';
  let cursor = 0;
  let pos = 0;
  const messageRe = /<message\b[^>]*>[\s\S]*?<\/message>/g;
  let match;

  while ((match = messageRe.exec(sourceXml)) !== null) {
    out += sourceXml.slice(cursor, match.index);
    const originalBlock = match[0];
    const entry = translationsInOrder[pos] || null;
    out += replaceTranslationInMessageBlock(originalBlock, entry);
    cursor = match.index + originalBlock.length;
    pos += 1;
  }

  out += sourceXml.slice(cursor);
  return out;
}

export async function applyTranslationAndRender({ fileId, langId }) {
  const file = await getSourceFileById(Number(fileId));
  if (!file) {
    throw new AppError(404, 'Source file not found.');
  }

  const language = await getLanguageById(Number(langId));
  if (!language) {
    throw new AppError(400, 'The selected target language was not found.');
  }
  if (Number(language.id) === Number(file.lang_id)) {
    throw new AppError(400, 'Target language must be different from the source language.');
  }

  const job = await getTranslationJobForRender({ scFileId: file.id, langId: language.id });
  if (!job) {
    throw new AppError(400, 'No translation found for this file and target language. Run Translate first.');
  }

  const sourcePath = resolveStoragePath(file.sc_path);
  if (!sourcePath) {
    throw new AppError(500, 'Source file path is missing.');
  }

  let sourceXml;
  try {
    sourceXml = await fs.readFile(sourcePath, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') {
      throw new AppError(404, 'Source .ts file was not found on disk.');
    }
    throw err;
  }

  const translations = await getTranslationsForRender(job.id);
  const renderedXml = renderTranslatedTsXml(sourceXml, translations);

  await ensureArchivesDir();
  const tsName = path.basename(file.original_filename, '.ts');
  const langCode = (language.locale || language.code || String(language.id)).replace(/[^a-zA-Z0-9._-]/g, '_');
  const outputName = `${tsName}_${langCode}.ts`;
  const storedName = `${crypto.randomUUID()}.ts`;
  const archivePath = path.join(getArchivesDir(), storedName);
  const relativeArchivePath = path.relative(config.storageDir, archivePath).replaceAll('\\', '/');
  const checksum = crypto.createHash('sha256').update(renderedXml, 'utf8').digest('hex');

  await fs.writeFile(archivePath, renderedXml, 'utf8');

  const successEntries = translations.filter((t) => String(t?.translated_text || '').trim() !== '').length;
  const failEntries = Math.max(0, translations.length - successEntries);

  const archive = await createTranslationArchive({
    scFileId: file.id,
    langId: language.id,
    archivePath: relativeArchivePath,
    checksum,
    totalEntries: translations.length,
    successEntries,
    failEntries,
    baseFwvId: null,
  });

  return {
    ...archive,
    original_filename: file.original_filename,
    output_filename: outputName,
    target_locale: language.locale,
    target_language_name: language.label,
  };
}

export async function getRenderedHistory({ fwId = null, fwvId = null, fileId = null, langId = null } = {}) {
  const rows = await listTranslationArchives({
    fwId: fwId ? Number(fwId) : null,
    fwvId : fwvId ? Number(fwvId) : null,
    scFileId: fileId ? Number(fileId) : null,
    langId: langId ? Number(langId) : null,
  });
  return rows;
}

export async function deleteRenderedArchive(id) {
  const archive = await getTranslationArchiveById(Number(id));
  if (!archive) {
    throw new AppError(404, 'Rendered file not found.');
  }

  await deleteTranslationArchiveById(archive.id);

  const absolutePath = resolveStoragePath(archive.archive_path);
  if (absolutePath) {
    try {
      await fs.unlink(absolutePath);
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        throw err;
      }
    }
  }

  return { id: archive.id, deleted: true };
}
