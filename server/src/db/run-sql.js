import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const fileArg = process.argv[2];
if (!fileArg) {
  console.error('Usage: node src/db/run-sql.js <path-to-sql>');
  process.exit(1);
}

const filePath = path.resolve(serverRoot, fileArg);
const sql = fs.readFileSync(filePath, 'utf8');
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const client = new pg.Client({ connectionString });
try {
  await client.connect();
  await client.query(sql);
  console.log(`Applied: ${path.relative(serverRoot, filePath)}`);
} finally {
  await client.end();
}
