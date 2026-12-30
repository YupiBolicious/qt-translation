import { pool } from "./pool.js";

export async function getMissingTranslationJobEntries(jobId) {
  const { rows } = await pool.query(
    `SELECT
        t.id AS translation_id,
        t.localize_id,
        le.source_text,
        le.is_numerus,
        le.keyword,
        le.position,
        t.translated_text,
        t.plural_forms,
        t.status
     FROM translations t
     JOIN localize_entries le ON le.id = t.localize_id
     WHERE t.job_id = $1
       AND t.status <> 'edited'
       AND le.source_text IS NOT NULL
       AND BTRIM(le.source_text) <> ''
       AND (
         (
           le.is_numerus = false
           AND (t.translated_text IS NULL OR BTRIM(t.translated_text) = '')
         )
         OR (
           le.is_numerus = true
           AND (
             t.plural_forms IS NULL
             OR jsonb_typeof(t.plural_forms) <> 'array'
             OR jsonb_array_length(t.plural_forms) = 0
             OR EXISTS (
               SELECT 1
               FROM jsonb_array_elements_text(t.plural_forms) AS f(val)
               WHERE BTRIM(COALESCE(val, '')) = ''
             )
           )
         )
       )
     ORDER BY le.position ASC`,
    [jobId]
  );
  return rows;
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

export async function markTranslationJobForRetry(jobId, totalEntries) {
  const { rows } = await pool.query(
    `UPDATE translation_jobs
     SET status = 'pending',
         total_entries = $2,
         error_message = NULL,
         completed_at = NULL
     WHERE id = $1
     RETURNING id, sc_id, lang_id, base_fwv_id, status,
               total_entries, success_entries, fail_entries,
               error_message, output_path, created_by, created_at, completed_at`,
    [jobId, totalEntries]
  );
  return rows[0] || null;
}

export async function recomputeTranslatedJob(jobId) {
  const { rows } = await pool.query(
    `WITH counts AS (
       SELECT
         COUNT(*) FILTER (
           WHERE t.status IN ('translated', 'edited')
             AND t.translated_text IS NOT NULL
             AND BTRIM(t.translated_text) <> ''
         )::int AS success_entries,
         COUNT(*) FILTER (
           WHERE t.status <> 'edited'
             AND le.source_text IS NOT NULL
             AND BTRIM(le.source_text) <> ''
             AND (
               (le.is_numerus = false AND (t.translated_text IS NULL OR BTRIM(t.translated_text) = ''))
               OR (
                 le.is_numerus = true AND (
                   t.plural_forms IS NULL
                   OR jsonb_typeof(t.plural_forms) <> 'array'
                   OR jsonb_array_length(t.plural_forms) = 0
                   OR EXISTS (
                     SELECT 1 FROM jsonb_array_elements_text(t.plural_forms) AS f(val)
                     WHERE BTRIM(COALESCE(val, '')) = ''
                   )
                 )
               )
             )
         )::int AS fail_entries
       FROM translations t
       JOIN localize_entries le ON le.id = t.localize_id
       WHERE t.job_id = $1
     )
     UPDATE translation_jobs tj
     SET status = 'completed',
         success_entries = counts.success_entries,
         fail_entries = counts.fail_entries,
         error_message = NULL,
         completed_at = NOW()
     FROM counts
     WHERE tj.id = $1
     RETURNING tj.id, tj.sc_id, tj.lang_id, tj.base_fwv_id, tj.status,
               tj.total_entries, tj.success_entries, tj.fail_entries,
               tj.error_message, tj.output_path, tj.created_by, tj.created_at, tj.completed_at`,
    [jobId]
  );
  return rows[0] || null;
}