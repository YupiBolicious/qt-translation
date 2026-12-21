import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');
const samplePath = path.resolve(serverRoot, '../samples/application_en.ts');
const schemaPath = path.resolve(serverRoot, 'db/schema.sql');
const seedPath = path.resolve(serverRoot, 'db/seed_demo.sql');

function makeTempStorageDir() {
  return path.join(os.tmpdir(), `qt-translation-test-${Date.now()}-${Math.random().toString(16).slice(2)}`);
}

let request;
let app;
let pool;
let dbAvailable = false;
let skipReason = '';
let storageDir;

async function loadApp() {
  process.env.NODE_ENV = 'test';
  process.env.STORAGE_DIR = storageDir;
  process.env.MAX_UPLOAD_MB = process.env.MAX_UPLOAD_MB || '10';
  if (!process.env.TEST_DATABASE_URL) {
    const dotenv = await import('dotenv');
    dotenv.config({ path: path.resolve(serverRoot, '.env') });
  }

  if (!process.env.TEST_DATABASE_URL) {
    skipReason = 'TEST_DATABASE_URL is not set; skipping DB integration tests.';
    return;
  }

  // Point DATABASE_URL fallback away just in case; pool uses TEST_DATABASE_URL in test mode.
  process.env.DATABASE_URL = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;

  const supertestMod = await import('supertest');
  request = supertestMod.default;
  const appMod = await import('../src/app.js');
  const poolMod = await import('../src/db/pool.js');
  app = appMod.createApp();
  pool = poolMod.pool;

  try {
    await pool.query('SELECT 1');
    dbAvailable = true;
  } catch (err) {
    skipReason = `Cannot connect to TEST_DATABASE_URL: ${err.message}`;
  }
}

async function recreateDb() {
  const schemaSql = await fs.readFile(schemaPath, 'utf8');
  const seedSql = await fs.readFile(seedPath, 'utf8');
  await pool.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await pool.query(schemaSql);
  await pool.query(seedSql);
}

async function cleanStorageDir() {
  await fs.rm(storageDir, { recursive: true, force: true });
  await fs.mkdir(path.join(storageDir, 'sources'), { recursive: true });
}

async function safeListDir(dir) {
  try {
    return await fs.readdir(dir);
  } catch {
    return [];
  }
}

test('upload endpoint integration', async (t) => {
  storageDir = makeTempStorageDir();
  await fs.mkdir(storageDir, { recursive: true });
  await loadApp();

  if (!dbAvailable) {
    t.skip(skipReason || 'Database not available.');
    await fs.rm(storageDir, { recursive: true, force: true }).catch(() => {});
    return;
  }

  t.after(async () => {
    if (pool) {
      await pool.end().catch(() => {});
    }
    await fs.rm(storageDir, { recursive: true, force: true }).catch(() => {});
  });

  await t.test('uploads a valid .ts file and stores entries', async () => {
    await recreateDb();
    await cleanStorageDir();

    const res = await request(app)
      .post('/api/source-files')
      .field('fw_id', '1')
      .field('version', '1.0.0')
      .attach('file', samplePath);

    assert.equal(res.status, 201);
    assert.equal(res.body.data.original_filename, 'application_en.ts');
    assert.equal(res.body.data.message_count, 12);
    assert.equal(res.body.data.context_count, 2);
    assert.equal(res.body.data.qt_ts_version, '2.1');

    const count = await pool.query(
      'SELECT COUNT(*)::int AS count FROM localize_entries WHERE sc_file_id = $1',
      [res.body.data.id]
    );
    assert.equal(count.rows[0].count, 12);

    const files = await fs.readdir(path.join(storageDir, 'sources'));
    assert.equal(files.length, 1);
    assert.ok(files[0].endsWith('.ts'));
  });

  await t.test('returns 409 for duplicate filename in the same version', async () => {
    await recreateDb();
    await cleanStorageDir();

    const first = await request(app)
      .post('/api/source-files')
      .field('fw_id', '1')
      .field('version', '1.0.0')
      .attach('file', samplePath);
    assert.equal(first.status, 201);

    const second = await request(app)
      .post('/api/source-files')
      .field('fw_id', '1')
      .field('version', '1.0.0')
      .attach('file', samplePath);

    assert.equal(second.status, 409);
    assert.match(second.body.error.message, /already exists|new version|delete/i);
  });

  await t.test('rejects unregistered source language with a clear message', async () => {
    await recreateDb();
    await cleanStorageDir();

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE TS>
<TS version="2.1" language="xx_YY">
  <context>
    <name>Main</name>
    <message><source>Hello</source><translation type="unfinished"/></message>
  </context>
</TS>`;
    const res = await request(app)
      .post('/api/source-files')
      .field('fw_id', '1')
      .field('version', '9.9.9')
      .attach('file', Buffer.from(xml, 'utf8'), { filename: 'xx.ts', contentType: 'application/xml' });

    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /xx_YY/);
    assert.match(res.body.error.message, /not registered|language/i);
  });

  await t.test('rolls back and leaves no file on disk when DB insert fails', async () => {
    await recreateDb();
    await cleanStorageDir();

    // Force failure after file is written but during DB transaction.
    await pool.query('DROP TABLE localize_entries CASCADE;');

    const beforeFiles = await safeListDir(path.join(storageDir, 'sources'));
    const res = await request(app)
      .post('/api/source-files')
      .field('fw_id', '1')
      .field('version', '1.0.0')
      .attach('file', samplePath);

    assert.equal(res.status, 500);

    const afterFiles = await safeListDir(path.join(storageDir, 'sources'));
    assert.deepEqual(afterFiles, beforeFiles);
  });

  await t.test('delete removes the sc_files row, cascades entries, and removes file on disk', async () => {
    await recreateDb();
    await cleanStorageDir();

    const upload = await request(app)
      .post('/api/source-files')
      .field('fw_id', '1')
      .field('version', '1.0.0')
      .attach('file', samplePath);
    assert.equal(upload.status, 201);
    const fileId = upload.body.data.id;

    const filesBefore = await fs.readdir(path.join(storageDir, 'sources'));
    assert.equal(filesBefore.length, 1);

    const del = await request(app).delete(`/api/source-files/${fileId}`);
    assert.equal(del.status, 200);

    const fileRow = await pool.query('SELECT id FROM sc_files WHERE id = $1', [fileId]);
    assert.equal(fileRow.rows.length, 0);

    const entryRows = await pool.query('SELECT id FROM localize_entries WHERE sc_file_id = $1', [fileId]);
    assert.equal(entryRows.rows.length, 0);

    const filesAfter = await fs.readdir(path.join(storageDir, 'sources'));
    assert.equal(filesAfter.length, 0);
  });
});
