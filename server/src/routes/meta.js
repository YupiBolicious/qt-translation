import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import {
  listFirmwares,
  listVersions,
  listLanguages,
} from '../db/list-queries.js';

export const metaRouter = Router();

metaRouter.get('/firmwares', asyncHandler(async (req, res) => {
  const appId = req.query.app_id ? Number(req.query.app_id) : null;
  if (req.query.app_id && (!Number.isInteger(appId) || appId <= 0)) {
    throw new AppError(400, 'app_id must be a positive integer.');
  }
  const rows = await listFirmwares(appId);
  res.json({ data: rows });
}));

metaRouter.get('/versions', asyncHandler(async (req, res) => {
  const firmwareId = req.query.fw_id ? Number(req.query.fw_id) : null;
  if (req.query.fw_id && (!Number.isInteger(firmwareId) || firmwareId <= 0)) {
    throw new AppError(400, 'fw_id must be a positive integer.');
  }
  const rows = await listVersions(firmwareId);
  res.json({ data: rows });
}));

metaRouter.get('/languages', asyncHandler(async (_req, res) => {
  const rows = await listLanguages();
  res.json({ data: rows });
}));
