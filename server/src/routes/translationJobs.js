import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import {
  startTranslationJob,
  getTranslationJobStatus,
  getTranslationJobForFileAndLang,
  editTranslation,
} from '../services/translationService.js';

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
