INSERT INTO firmwares (name, code)
VALUES ('LabStation', 'labstation')
ON CONFLICT (code) DO NOTHING;

INSERT INTO firmware_versions (fw_id, version)
SELECT id, '1.0.0'
FROM firmwares
WHERE code = 'labstation'
ON CONFLICT (fw_id, version) DO NOTHING;