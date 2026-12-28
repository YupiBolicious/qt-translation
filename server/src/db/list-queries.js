import { pool } from "./pool.js";

export async function listFirmwares() {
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

export async function findFirmwareByName(name) {
  const { rows } = await pool.query(
    `SELECT id, name, code
     FROM firmwares
     WHERE LOWER(name) = LOWER($1)
     ORDER BY id ASC
     LIMIT 1`,
    [name]
  );
  return rows[0] || null;
}

export async function createFirmware({ name, code }) {
  const { rows } = await pool.query(
    `INSERT INTO firmwares (name, code)
     VALUES ($1, $2)
     RETURNING id, name, code`,
    [name, code]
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

export async function getLanguageById(id) {
  const { rows } = await pool.query(
    `SELECT id, locale, label, code, is_active
     FROM languages
     WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}
