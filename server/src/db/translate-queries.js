import {pool} from "./pool.js";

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

export async function getTranslationJobEntries(jobId) {
  const { rows } = await pool.query(
    `SELECT
        t.id AS translation_id,
        t.localize_id,
        le.source_text,
        le.is_numerus,
        le.keyword,
        le.position
     FROM translations t
     JOIN localize_entries le ON le.id = t.localize_id
     WHERE t.job_id = $1
     ORDER BY le.position ASC`,
    [jobId]
  );
  return rows;
}

export async function saveTranslationResult({ translationId, translatedText, status }) {
  const { rows } = await pool.query(
    `UPDATE translations
     SET translated_text = $2,
         status = $3,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, job_id, localize_id, translated_text, status, updated_at`,
    [translationId, translatedText ?? '', status]
  );
  return rows[0] || null;
}

export async function completeTranslationJob(jobId, { successEntries, failEntries }) {
  const { rows } = await pool.query(
    `UPDATE translation_jobs
     SET status = 'completed',
         success_entries = $2,
         fail_entries = $3,
         error_message = NULL,
         completed_at = NOW()
     WHERE id = $1
     RETURNING id, sc_id, lang_id, base_fwv_id, status,
               total_entries, success_entries, fail_entries,
               error_message, output_path, created_by, created_at, completed_at`,
    [jobId, successEntries, failEntries]
  );
  return rows[0] || null;
}

export async function resetTranslationJobForRetry(jobId, totalEntries) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `UPDATE translation_jobs
       SET status = 'pending',
           total_entries = $2,
           success_entries = 0,
           fail_entries = 0,
           error_message = NULL,
           completed_at = NULL
       WHERE id = $1
       RETURNING id, sc_id, lang_id, base_fwv_id, status,
                 total_entries, success_entries, fail_entries,
                 error_message, output_path, created_by, created_at, completed_at`,
      [jobId, totalEntries]
    );

    await client.query(
      `UPDATE translations
       SET translated_text = '',
           status = 'pending',
           updated_at = NOW()
       WHERE job_id = $1`,
      [jobId]
    );

    await client.query('COMMIT');
    return rows[0] || null;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateTranslationText({ translationId, translatedText }) {
  const { rows } = await pool.query(
    `UPDATE translations
     SET translated_text = $2,
         status = 'edited',
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, job_id, localize_id, translated_text, status, updated_at`,
    [translationId, translatedText ?? '']
  );
  return rows[0] || null;
}