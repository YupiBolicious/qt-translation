import { pool } from './pool.js';

const ENTRY_CHUNK_SIZE = 500;

export async function createSourceFileWithEntries({
  firmwareId,
  version,
  originalFilename,
  storagePath,
  sourceLanguageId,
  contextCount,
  messageCount,
  qtTsVersion,
  entries,
  checksum,
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const versionResult = await client.query(
      `INSERT INTO firmware_versions (fw_id, version)
       VALUES ($1, $2)
       ON CONFLICT (fw_id, version) DO UPDATE SET version = EXCLUDED.version
       RETURNING id`,
      [firmwareId, version]
    );
    const firmwareVersionId = versionResult.rows[0].id;

    // prevent duplicate
    const dup = await client.query(
      `SELECT id FROM sc_files WHERE fwv_id = $1 AND original_filename = $2 LIMIT 1`,
      [firmwareVersionId, originalFilename]
    );
    if (dup.rows.length > 0) {
      const err = new Error('DUPLICATE_FILENAME');
      err.code = 'DUPLICATE_FILENAME';
      err.firmwareVersionId = firmwareVersionId;
      throw err;
    }

    const insertedFile = await client.query(
      `INSERT INTO sc_files (
         fwv_id, original_filename, sc_path, lang_id,
         context_count, message_count, qt_ts_version, upload_by, checksum
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)
       RETURNING id, fwv_id, original_filename, sc_path,
                 lang_id, context_count, message_count, qt_ts_version,
                 upload_by, upload_at, checksum`,
      [
        firmwareVersionId,
        originalFilename,
        storagePath,
        sourceLanguageId,
        contextCount,
        messageCount,
        qtTsVersion,
        checksum,
      ]
    );
    const scFile = insertedFile.rows[0];

    for (let i = 0; i < entries.length; i += ENTRY_CHUNK_SIZE) {
      const chunk = entries.slice(i, i + ENTRY_CHUNK_SIZE);
      const values = [];
      const placeholders = chunk.map((entry, idx) => {
        const base = idx * 7;
        values.push(
          scFile.id,
          entry.position,
          entry.contextName,
          entry.sourceText,
          entry.keyword,
          entry.isNumerus,
          entry.sourceStatus
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7})`;
      });

      await client.query(
        `INSERT INTO localize_entries (
           sc_id, position, context_name, source_text, keyword, is_numerus, source_status
         ) VALUES ${placeholders.join(', ')}`,
        values
      );
    }

    await client.query('COMMIT');
    return { ...scFile, fwv_id: firmwareVersionId };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getSourceFileEntries({ fileId, langId, page, pageSize, search }) {
  const offset = (page - 1) * pageSize;
  const params = [fileId];
  let paramIndex = 2;

  let searchClause = '';
  if (search) {
    params.push(`%${search}%`);
    searchClause = `AND (le.keyword ILIKE $${paramIndex} OR le.context_name ILIKE $${paramIndex} OR le.source_text ILIKE $${paramIndex})`;
    paramIndex += 1;
  }

  let targetJoin = `
    LEFT JOIN translation_jobs tj ON tj.sc_id = le.sc_id AND FALSE
    LEFT JOIN translations t ON t.localize_id = le.id AND FALSE
  `;
  // Target text comes from a LEFT JOIN of translation_jobs and translations for the selected language.
  if (langId) {
    params.push(langId);
    const langParam = `$${paramIndex}`;
    paramIndex += 1;
    targetJoin = `
      LEFT JOIN translation_jobs tj
        ON tj.sc_id = le.sc_id AND tj.lang_id = ${langParam}
      LEFT JOIN translations t
        ON t.job_id = tj.id AND t.localize_id = le.id
    `;
  }

  const countParams = [fileId];
  let countSearchClause = '';
  if (search) {
    countParams.push(`%${search}%`);
    countSearchClause = `AND (le.keyword ILIKE $2 OR le.context_name ILIKE $2 OR le.source_text ILIKE $2)`;
  }

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM localize_entries le
     WHERE le.sc_id = $1 ${countSearchClause}`,
    countParams
  );
  const total = countResult.rows[0]?.total ?? 0;

  params.push(pageSize);
  const limitParam = `$${paramIndex}`;
  paramIndex += 1;
  params.push(offset);
  const offsetParam = `$${paramIndex}`;

  const { rows } = await pool.query(
    `SELECT
        le.id, le.position, le.context_name, le.source_text,
        le.keyword, le.is_numerus, le.source_status,
        t.id AS translation_id,
        t.status AS translation_status,
        tj.id AS translation_job_id,
        t.translated_text AS target_text,
        NULL::text AS target_short_text
     FROM localize_entries le
     ${targetJoin}
     WHERE le.sc_id = $1
     ${searchClause}
     ORDER BY le.position ASC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    params
  );
  return { rows, total };
}

export async function deleteSourceFile(id) {
  const { rows } = await pool.query(
    `DELETE FROM sc_files WHERE id = $1 RETURNING id, sc_path, original_filename`,
    [id]
  );
  return rows[0] || null;
}
