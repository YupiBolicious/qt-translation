CREATE TABLE IF NOT EXISTS roles (
    id          SERIAL PRIMARY KEY,
    code        VARCHAR(50)  NOT NULL UNIQUE,          -- administrator, engineer
    name        VARCHAR(50)  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id             SERIAL PRIMARY KEY,
    username       VARCHAR(50)  NOT NULL UNIQUE,
    email          VARCHAR(255) NOT NULL UNIQUE,
    password_hash  TEXT         NOT NULL,
    role_id        INT          NOT NULL REFERENCES roles(id),
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS firmwares (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(50)  NOT NULL,
    code        VARCHAR(50)  NOT NULL,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS firmware_versions (
    id          SERIAL PRIMARY KEY,
    fw_id       INT          NOT NULL REFERENCES firmwares(id) ON DELETE CASCADE,
    version     VARCHAR(15)  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (fw_id, version)
);

CREATE TABLE IF NOT EXISTS languages (
    id                 SERIAL PRIMARY KEY,
    label              VARCHAR(50) NOT NULL,
    code               VARCHAR(20) NOT NULL,           -- kode LibreTranslate (id, ja, pt)
    locale             VARCHAR(20) NOT NULL UNIQUE,    -- id_ID, ja_JP, pt_BR
    plural_form_count  INT         NOT NULL DEFAULT 2 CHECK (plural_form_count BETWEEN 1 AND 6),
    is_active          BOOLEAN     NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS sc_files (
    id                 SERIAL PRIMARY KEY,
    fwv_id             INT          NOT NULL REFERENCES firmware_versions(id),
    original_filename  VARCHAR(255) NOT NULL,
    sc_path            TEXT         NOT NULL,         
    lang_id            INT          NOT NULL REFERENCES languages(id),
    qt_ts_version      VARCHAR(10)  NULL,
    checksum           CHAR(64)     NOT NULL,          -- SHA-256
    context_count      INT          NOT NULL DEFAULT 0,
    message_count      INT          NOT NULL DEFAULT 0,
    upload_by          INT          NULL REFERENCES users(id) ON DELETE SET NULL,
    upload_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (fwv_id, original_filename)                 
    
CREATE INDEX IF NOT EXISTS ix_sc_files_fwv ON sc_files (fwv_id, upload_at DESC);

CREATE TABLE IF NOT EXISTS localize_entries (
    id             SERIAL PRIMARY KEY,
    sc_id          INT          NOT NULL REFERENCES sc_files(id) ON DELETE CASCADE,
    position       INT          NOT NULL,              -- urutan message di file (0, 1, 2, ...)
    keyword        VARCHAR(255) NULL,                  -- gaya Catalog (@@Race), dari atribut id message
    context_name   VARCHAR(255) NOT NULL,
    source_text    TEXT         NOT NULL,
    is_numerus     BOOLEAN      NOT NULL DEFAULT FALSE,
    source_status  VARCHAR(10)  NOT NULL DEFAULT 'none'
                   CHECK (source_status IN ('none', 'unfinished', 'obsolete', 'vanished')),
    UNIQUE (sc_id, position)
);
CREATE INDEX IF NOT EXISTS ix_entries_context ON localize_entries (context_name);

CREATE TABLE IF NOT EXISTS translation_jobs (
    id               SERIAL PRIMARY KEY,
    sc_id            INT          NOT NULL REFERENCES sc_files(id) ON DELETE CASCADE,
    lang_id          INT          NOT NULL REFERENCES languages(id),
    base_fwv_id      INT          NULL REFERENCES firmware_versions(id) ON DELETE SET NULL,
                                                       -- versi dasar untuk salin terjemahan; NULL = tanpa salin
    status           VARCHAR(12)  NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
    total_entries    INT          NOT NULL DEFAULT 0,
    success_entries  INT          NOT NULL DEFAULT 0,
    fail_entries     INT          NOT NULL DEFAULT 0,  -- ditulis kosong karena gagal teknis
    error_message    TEXT         NULL,                -- hanya kegagalan tingkat job
    output_path      TEXT         NULL,                -- file .ts hasil
    created_by       INT          NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    completed_at     TIMESTAMPTZ  NULL,
    UNIQUE (sc_id, lang_id)                            -- satu job per file sumber dan bahasa
);
CREATE INDEX IF NOT EXISTS ix_jobs_sc ON translation_jobs (sc_id, status);

CREATE TABLE IF NOT EXISTS translations (
    id               SERIAL PRIMARY KEY,
    job_id           INT          NOT NULL REFERENCES translation_jobs(id) ON DELETE CASCADE,
    localize_id      INT          NOT NULL REFERENCES localize_entries(id) ON DELETE CASCADE,
    translated_text  TEXT         NOT NULL DEFAULT '', -- '' = tidak dapat diterjemahkan
    plural_forms     JSONB        NULL,                -- array berurutan untuk message numerus
    status           VARCHAR(12)  NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'translated', 'empty', 'edited', 'reused')),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (job_id, localize_id)
);
CREATE INDEX IF NOT EXISTS ix_trans_progress ON translations (job_id, status);
CREATE INDEX IF NOT EXISTS ix_trans_entry    ON translations (localize_id);  -- mempercepat cascade hapus entries

CREATE TABLE IF NOT EXISTS translation_archives (
    id               SERIAL PRIMARY KEY,
    sc_id            INT          NOT NULL REFERENCES sc_files(id) ON DELETE CASCADE,
    lang_id          INT          NOT NULL REFERENCES languages(id),
    archive_path     TEXT         NOT NULL,
    checksum         CHAR(64)     NOT NULL,            -- SHA-256 file arsip
    total_entries    INT          NOT NULL DEFAULT 0,
    success_entries  INT          NOT NULL DEFAULT 0,
    fail_entries     INT          NOT NULL DEFAULT 0,
    base_fwv_id      INT          NULL REFERENCES firmware_versions(id) ON DELETE SET NULL,
    archived_by      INT          NULL REFERENCES users(id) ON DELETE SET NULL,
    archived_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_archives_sc_lang ON translation_archives (sc_id, lang_id, archived_at DESC);

-- seed data
INSERT INTO roles (code, name) VALUES
    ('administrator', 'Administrator'),
    ('engineer',      'Engineer')
ON CONFLICT (code) DO NOTHING;

INSERT INTO languages (label, code, locale, plural_form_count) VALUES
    ('English',    'en', 'en_US', 2),
    ('Indonesian', 'id', 'id_ID', 1),
    ('Japanese',   'ja', 'ja_JP', 1),
    ('Spanish',    'es', 'es_ES', 2),
    ('German',     'de', 'de_DE', 2),
    ('Portuguese', 'pt', 'pt_BR', 2),
    ('Korean', 'ko', 'ko_KO', 2)
ON CONFLICT (locale) DO NOTHING;