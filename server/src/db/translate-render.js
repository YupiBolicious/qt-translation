import {pool} from './pool.js';

export async function getTranslationJobForRender({ scFileId, langId }) {
  const { rows } = await pool.query(
    `SELECT tj.id, tj.sc_id, tj.lang_id, tj.status, tj.total_entries, tj.success_entries, tj.fail_entries,
            sf.original_filename, sf.sc_path, sf.fwv_id,
            l.locale AS target_locale, l.label AS target_language_name
     FROM translation_jobs tj
     JOIN sc_files sf ON sf.id = tj.sc_id
     JOIN languages l ON l.id = tj.lang_id
     WHERE tj.sc_id = $1 AND tj.lang_id = $2
     LIMIT 1`,
    [scFileId, langId]
  );
  return rows[0] || null;
}

export async function getTranslationsForRender(jobId) {
  const { rows } = await pool.query(
    `SELECT
        le.position,
        le.is_numerus,
        le.source_status,
        t.translated_text,
        t.plural_forms,
        t.status
     FROM localize_entries le
     LEFT JOIN translations t
       ON t.localize_id = le.id AND t.job_id = $1
     WHERE le.sc_id = (SELECT sc_id FROM translation_jobs WHERE id = $1)
     ORDER BY le.position ASC`,
    [jobId]
  );
  return rows;
}

export async function createTranslationArchive({
  scFileId,
  langId,
  archivePath,
  checksum,
  totalEntries,
  successEntries,
  failEntries,
  baseFwvId = null,
}) {
  const { rows } = await pool.query(
    `INSERT INTO translation_archives (
       sc_id, lang_id, archive_path, checksum,
       total_entries, success_entries, fail_entries, base_fwv_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, sc_id, lang_id, archive_path, checksum,
               total_entries, success_entries, fail_entries,
               base_fwv_id, archived_by, archived_at`,
    [scFileId, langId, archivePath, checksum, totalEntries, successEntries, failEntries, baseFwvId]
  );
  return rows[0] || null;
}

export async function listTranslationArchives({ fwId = null, fwvId = null, scFileId = null, langId = null } = {}) {
  const params = [];
  const where = [];
  if (scFileId) {
    params.push(scFileId);
    where.push(`ta.sc_id = $${params.length}`);
  }
  if (langId) {
    params.push(langId);
    where.push(`ta.lang_id = $${params.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT
        ta.id, ta.sc_id, ta.lang_id, ta.archive_path, ta.checksum,
        ta.total_entries, ta.success_entries, ta.fail_entries,
        ta.base_fwv_id, ta.archived_by, ta.archived_at,
        sf.original_filename, sf.fwv_id,
        l.locale AS target_locale, l.label AS target_language_name,
        f.name AS firmware_name, fv.version AS firmware_version
     FROM translation_archives ta
      JOIN sc_files sf ON sf.id = ta.sc_id
      JOIN firmware_versions fv ON fv.id = sf.fwv_id
      JOIN firmwares f ON f.id = fv.fw_id
      JOIN languages l ON l.id = ta.lang_id
     ${whereSql}
     ORDER BY ta.archived_at DESC, ta.id DESC`,
    params
  );
  return rows;
}

export async function getTranslationArchiveById(id) {
  const { rows } = await pool.query(
    `SELECT
        ta.id, ta.sc_id, ta.lang_id, ta.archive_path, ta.checksum,
        ta.total_entries, ta.success_entries, ta.fail_entries,
        ta.base_fwv_id, ta.archived_by, ta.archived_at,
        sf.original_filename,
        l.locale AS target_locale, l.label AS target_language_name,
        f.name AS firmware_name, fv.version AS firmware_version
     FROM translation_archives ta
      JOIN sc_files sf ON sf.id = ta.sc_id
      JOIN firmware_versions fv ON fv.id = sf.fwv_id
      JOIN firmwares f ON f.id = fv.fw_id
      JOIN languages l ON l.id = ta.lang_id
     WHERE ta.id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function deleteTranslationArchiveById(id) {
  const { rows } = await pool.query(
    `DELETE FROM translation_archives
     WHERE id = $1
     RETURNING id, archive_path`,
    [id]
  );
  return rows[0] || null;
}