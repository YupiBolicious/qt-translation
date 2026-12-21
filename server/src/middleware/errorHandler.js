import multer from 'multer';
import { AppError } from '../utils/AppError.js';

export function errorHandler(err, _req, res, _next) {
  let statusCode = 500;
  let message = 'Internal server error.';
  let details = null;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    details = err.details;
  } else if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      statusCode = 400;
      message = 'File is too large.';
    } else {
      statusCode = 400;
      message = err.message || 'Invalid upload.';
    }
  } else if (err?.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON payload.';
  } else if (err instanceof SyntaxError && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON payload.';
  } else if (err?.code === '23505') {
    // Fallback for unexpected unique violations.
    statusCode = 409;
    message = 'A conflicting record already exists.';
  } else if (err instanceof Error && err.message) {
    // For unexpected errors, keep a generic message but log the real one.
    console.error('[error]', err);
    message = 'Internal server error.';
  }

  if (statusCode >= 500 && !(err instanceof AppError)) {
    console.error('[error]', err);
  }

  const payload = { error: { message } };
  if (details) payload.error.details = details;
  res.status(statusCode).json(payload);
}
