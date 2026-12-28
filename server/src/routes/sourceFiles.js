import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { config, getMaxUploadBytes } from '../config.js';
import {getSourceFileEntries} from '../db/sc-queries.js';
import { listSourceFiles, getSourceFileById } from '../db/list-queries.js';
import { importSourceFile, removeSourceFile } from '../services/sourceFileService.js';

export const sourceFilesRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: getMaxUploadBytes() },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.ts') {
      cb(new AppError(400, 'Only .ts files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

sourceFilesRouter.get('/source-files', asyncHandler(async (req, res) => {
  const versionId = req.query.version_id ? Number(req.query.version_id) : null;
  if (req.query.version_id && (!Number.isInteger(versionId) || versionId <= 0)) {
    throw new AppError(400, 'version_id must be a positive integer.');
  }
  const rows = await listSourceFiles(versionId);
  res.json({ data: rows });
}));

sourceFilesRouter.post('/source-files', upload.single('file'), asyncHandler(async (req, res) => {
  const { firmware_name, version } = req.body || {};
  const result = await importSourceFile({
    file: req.file,
    firmwareName: firmware_name,
    version,
  });
  res.status(201).json({ data: result });
}));

sourceFilesRouter.get('/source-files/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid file id.');
  }
  const row = await getSourceFileById(id);
  if (!row) {
    throw new AppError(404, 'Source file not found.');
  }
  res.json({ data: row });
}));

sourceFilesRouter.get('/source-files/:id/entries', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid file id.');
  }

  const file = await getSourceFileById(id);
  if (!file) {
    throw new AppError(404, 'Source file not found.');
  }

  const page = req.query.page ? Number(req.query.page) : 1;
  if (!Number.isInteger(page) || page < 1) {
    throw new AppError(400, 'page must be a positive integer.');
  }

  const langId = req.query.lang_id ? Number(req.query.lang_id) : null;
  if (req.query.lang_id && (!Number.isInteger(langId) || langId <= 0)) {
    throw new AppError(400, 'lang_id must be a positive integer.');
  }

  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const pageSize = config.pageSize;

  const { rows, total } = await getSourceFileEntries({
    fileId: id,
    langId,
    page,
    pageSize,
    search,
  });

  res.json({
    data: rows,
    pagination: {
      page,
      page_size: pageSize,
      total,
      total_pages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}));

sourceFilesRouter.delete('/source-files/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid file id.');
  }
  const result = await removeSourceFile(id);
  res.json({ data: result });
}));
