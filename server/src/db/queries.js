import { pool } from './pool.js';


export async function listFirmwares(applicationId) {
  const params = [];
  const { rows } = await pool.query(
    `SELECT id, name FROM firmwares ORDER BY name ASC`,
    params
  );
  return rows;
}

export async function listVersions(firmwareId) {
  const params = [];
  let where = '';
  if (firmwareId) {
    params.push(firmwareId);
    where = `WHERE fw_id = $1`;
  }
  const { rows } = await pool.query(
    `SELECT id, fw_id, version FROM firmware_versions ${where} ORDER BY version ASC`,
    params
  );
  return rows;
}

export async function listActiveLanguages() {
  const { rows } = await pool.query(
    `SELECT id, locale, label, is_active
     FROM languages
     WHERE is_active = TRUE
     ORDER BY label ASC`
  );
  return rows;
}

export async function listLanguages() {
  const { rows } = await pool.query(
    `SELECT id, locale, label, is_active
     FROM languages
     ORDER BY label ASC`
  );
  return rows;
}

export async function getLanguageByLocaleCode(localeCode) {
  const { rows } = await pool.query(
    `SELECT id, locale, label, is_active
     FROM languages
     WHERE locale = $1
     LIMIT 1`,
    [localeCode]
  );
  return rows[0] || null;
}

export async function getFirmwareById(id) {
  const { rows } = await pool.query(
    `SELECT id, name FROM firmwares WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function getVersionById(id) {
  const { rows } = await pool.query(
    `SELECT fv.id, fv.fw_id, fv.version, f.app_id
     FROM firmware_versions fv
     JOIN firmwares f ON f.id = fv.fw_id
     WHERE fv.id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function findVersionByFirmwareAndName(firmwareId, version) {
  const { rows } = await pool.query(
    `SELECT id, fw_id, version
     FROM firmware_versions
     WHERE fw_id = $1 AND version = $2
     LIMIT 1`,
    [firmwareId, version]
  );
  return rows[0] || null;
}

export async function findScFileByVersionAndName(versionId, filename) {
  const { rows } = await pool.query(
    `SELECT id, original_filename FROM sc_files
     WHERE fwv_id = $1 AND original_filename = $2
     LIMIT 1`,
    [versionId, filename]
  );
  return rows[0] || null;
}

export async function listSourceFiles(versionId) {
  const params = [];
  let where = '';
  if (versionId) {
    params.push(versionId);
    where = 'WHERE sf.fwv_id = $1';
  }
  const { rows } = await pool.query(
    `SELECT sf.id, sf.fwv_id, sf.original_filename, sf.sc_path,
            sf.lang_id, sf.context_count, sf.message_count,
            sf.qt_ts_version, sf.upload_by, sf.upload_at,
            l.locale AS source_locale, l.label AS source_language_name
     FROM sc_files sf
     JOIN languages l ON l.id = sf.lang_id
     ${where}
     ORDER BY sf.upload_at DESC, sf.id DESC`,
    params
  );
  return rows;
}

export async function getSourceFileById(id) {
  const { rows } = await pool.query(
    `SELECT sf.id, sf.fwv_id, sf.original_filename, sf.sc_path,
            sf.lang_id, sf.context_count, sf.message_count,
            sf.qt_ts_version, sf.upload_by, sf.upload_at,
            l.locale AS source_locale, l.label AS source_language_name
     FROM sc_files sf
     JOIN languages l ON l.id = sf.lang_id
     WHERE sf.id = $1`,
    [id]
  );
  return rows[0] || null;
}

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

    // Find or create firmware version.
    const versionResult = await client.query(
      `INSERT INTO firmware_versions (fw_id, version)
       VALUES ($1, $2)
       ON CONFLICT (fw_id, version) DO UPDATE SET version = EXCLUDED.version
       RETURNING id`,
      [firmwareId, version]
    );
    const firmwareVersionId = versionResult.rows[0].id;

    // Defensive duplicate check inside transaction.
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
        le.id,
        le.position,
        le.context_name,
        le.source_text,
        le.keyword,
        le.is_numerus,
        le.source_status,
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

export async function getLanguageById(id) {
  const { rows } = await pool.query(
    `SELECT id, locale, label, code, is_active
     FROM languages
     WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function getTranslationJobById(id) {
  const { rows } = await pool.query(
    `SELECT id, sc_id, lang_id, base_fwv_id, status,
            total_entries, success_entries, fail_entries,
            error_message, output_path, created_by, created_at, completed_at
     FROM translation_jobs
     WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function findTranslationJobByFileAndLang(scFileId, langId) {
  const { rows } = await pool.query(
    `SELECT id, sc_id, lang_id, status
     FROM translation_jobs
     WHERE sc_id = $1 AND lang_id = $2
     LIMIT 1`,
    [scFileId, langId]
  );
  return rows[0] || null;
}

export async function createTranslationJobWithEntries({ scFileId, langId, baseFwvId = null, totalEntries }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const jobResult = await client.query(
      `INSERT INTO translation_jobs (
         sc_id, lang_id, base_fwv_id, status, total_entries, success_entries, fail_entries
       ) VALUES ($1, $2, $3, 'pending', $4, 0, 0)
       RETURNING id, sc_id, lang_id, base_fwv_id, status,
                 total_entries, success_entries, fail_entries,
                 error_message, output_path, created_by, created_at, completed_at`,
      [scFileId, langId, baseFwvId, totalEntries]
    );
    const job = jobResult.rows[0];

    await client.query(
      `INSERT INTO translations (job_id, localize_id, translated_text, status)
       SELECT $1, le.id, '', 'pending'
       FROM localize_entries le
       WHERE le.sc_id = $2
       ORDER BY le.position ASC`,
      [job.id, scFileId]
    );

    await client.query('COMMIT');
    return job;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function markTranslationJobProcessing(jobId) {
  const { rows } = await pool.query(
    `UPDATE translation_jobs
     SET status = 'processing', error_message = NULL
     WHERE id = $1
     RETURNING id, status`,
    [jobId]
  );
  return rows[0] || null;
}

export async function completeTranslationJobWithEmptyResults(jobId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const countResult = await client.query(
      `SELECT COUNT(*)::int AS total FROM translations WHERE job_id = $1`,
      [jobId]
    );
    const total = countResult.rows[0]?.total ?? 0;

    // Stub: no external translation API configured yet, so leave translations empty.
    await client.query(
      `UPDATE translations
       SET translated_text = '', status = 'empty', updated_at = NOW()
       WHERE job_id = $1`,
      [jobId]
    );

    const { rows } = await client.query(
      `UPDATE translation_jobs
       SET status = 'completed',
           success_entries = 0,
           fail_entries = 0,
           error_message = NULL,
           completed_at = NOW()
       WHERE id = $1
       RETURNING id, sc_id, lang_id, base_fwv_id, status,
                 total_entries, success_entries, fail_entries,
                 error_message, output_path, created_by, created_at, completed_at`,
      [jobId]
    );

    await client.query('COMMIT');
    // total is kept for clarity; total_entries was set at creation time.
    void total;
    return rows[0] || null;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function failTranslationJob(jobId, message) {
  const { rows } = await pool.query(
    `UPDATE translation_jobs
     SET status = 'failed',
         error_message = $2,
         completed_at = NOW()
     WHERE id = $1
     RETURNING id, sc_id, lang_id, status, error_message, completed_at`,
    [jobId, message || 'Translation failed.']
  );
  return rows[0] || null;
}



export async function deleteSourceFile(id) {
  const { rows } = await pool.query(
    `DELETE FROM sc_files WHERE id = $1 RETURNING id, sc_path, original_filename`,
    [id]
  );
  return rows[0] || null;
}
