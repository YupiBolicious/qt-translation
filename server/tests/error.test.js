import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { AppError } from '../src/utils/AppError.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { asyncHandler } from '../src/middleware/asyncHandler.js';

test('AppError stores statusCode, message, and details', () => {
  const err = new AppError(409, 'Conflict', { field: 'name' });
  assert.equal(err.name, 'AppError');
  assert.equal(err.statusCode, 409);
  assert.equal(err.message, 'Conflict');
  assert.deepEqual(err.details, { field: 'name' });
  assert.equal(err.isOperational, true);
  assert.ok(err instanceof Error);
});

test('error middleware returns a single error response format for AppError', async () => {
  const app = express();
  app.get('/fail', () => {
    throw new AppError(400, 'Bad input', { reason: 'missing' });
  });
  app.use(errorHandler);

  const res = await request(app).get('/fail');
  assert.equal(res.status, 400);
  assert.deepEqual(res.body, {
    error: { message: 'Bad input', details: { reason: 'missing' } },
  });
});

test('error middleware hides unexpected error details', async () => {
  const app = express();
  app.get('/boom', () => {
    throw new Error('secret stack details');
  });
  app.use(errorHandler);

  const res = await request(app).get('/boom');
  assert.equal(res.status, 500);
  assert.deepEqual(res.body, { error: { message: 'Internal server error.' } });
});

test('asyncHandler forwards rejected promises to error middleware', async () => {
  const app = express();
  app.get('/async', asyncHandler(async () => {
    throw new AppError(404, 'Missing');
  }));
  app.use(errorHandler);

  const res = await request(app).get('/async');
  assert.equal(res.status, 404);
  assert.deepEqual(res.body, { error: { message: 'Missing' } });
});
