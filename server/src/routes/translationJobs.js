import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import {
  startTranslationJob,
  getTranslationJobStatus,
  getTranslationJobForFileAndLang,
  editTranslation,
} from '../services/translationService.js';
import { applyTranslationAndRender, getRenderedHistory, deleteRenderedArchive } from '../services/renderService.js';
import { getTranslationArchiveById } from '../db/translate-render.js';
import { resolveStoragePath } from '../services/sourceFileService.js';

export const translationJobsRouter = Router();

translationJobsRouter.post('/source-files/:id/translate', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid file id.');
  }

  const langId = Number(req.body?.lang_id);
  if (!Number.isInteger(langId) || langId <= 0) {
    throw new AppError(400, 'lang_id must be a positive integer.');
  }

  const result = await startTranslationJob({ fileId: id, langId });
  res.status(202).json({ data: result });
}));

translationJobsRouter.get('/source-files/:id/translation-job', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid file id.');
  }

  const langId = Number(req.query?.lang_id);
  if (!Number.isInteger(langId) || langId <= 0) {
    throw new AppError(400, 'lang_id must be a positive integer.');
  }

  const job = await getTranslationJobForFileAndLang({ fileId: id, langId });
  res.json({ data: job });
}));

translationJobsRouter.get('/translation-jobs/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid job id.');
  }

  const job = await getTranslationJobStatus(id);
  res.json({ data: job });
}));

translationJobsRouter.patch('/translations/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid translation id.');
  }

  const translatedText = req.body?.translated_text;
  const updated = await editTranslation({ translationId: id, translatedText });
  res.json({ data: updated });
}));

translationJobsRouter.post('/source-files/:id/apply', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid file id.');
  }

  const langId = Number(req.body?.lang_id);
  if (!Number.isInteger(langId) || langId <= 0) {
    throw new AppError(400, 'lang_id must be a positive integer.');
  }

  const result = await applyTranslationAndRender({ fileId: id, langId });
  res.status(201).json({ data: result });
}));

translationJobsRouter.get('/translation-archives', asyncHandler(async (req, res) => {
  const fwId = req.query.fw_id ? Number(req.query.fw_id) : null;
  const fwvId = req.query.fwv_id ? Number(req.query.fwv_id) : null;
  const fileId = req.query.file_id ? Number(req.query.file_id) : null;
  const langId = req.query.lang_id ? Number(req.query.lang_id) : null;

  if (req.query.file_id && (!Number.isInteger(fileId) || fileId <= 0)) {
    throw new AppError(400, 'file_id must be a positive integer.');
  }
  if (req.query.lang_id && (!Number.isInteger(langId) || langId <= 0)) {
    throw new AppError(400, 'lang_id must be a positive integer.');
  }
  const rows = await getRenderedHistory({ fwId, fwvId, fileId, langId });
  res.json({ data: rows });
}));

translationJobsRouter.get('/translation-archives/:id/download', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid archive id.');
  }

  const archive = await getTranslationArchiveById(id);
  if (!archive) {
    throw new AppError(404, 'Rendered file not found.');
  }

  const absolutePath = resolveStoragePath(archive.archive_path);
  if (!absolutePath) {
    throw new AppError(500, 'Archive path is missing.');
  }

  try {
    await fs.access(absolutePath);
  } catch {
    throw new AppError(404, 'Rendered file was not found on disk.');
  }

  const baseName = path.basename(archive.original_filename || 'translation.ts', '.ts');
  const locale = (archive.target_locale || 'translated').replace(/[^a-zA-Z0-9._-]/g, '_');
  const downloadName = `${baseName}_${locale}.ts`;
  res.download(absolutePath, downloadName);
}));

translationJobsRouter.delete('/translation-archives/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid archive id.');
  }
  const result = await deleteRenderedArchive(id);
  res.json({ data: result });
}));
