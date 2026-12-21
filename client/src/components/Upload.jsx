import { useState } from 'react';
import { apiClient } from '../api/client.js';
import { TEXT, CONFIG } from '../constants/text.js';
import { Button } from '../helpers/Button.jsx';
import { Input } from '../helpers/Input.jsx';
import { Select } from '../helpers/Select.jsx';
import { useAsync } from '../hooks/useAsync.js';

function emptyUploadForm() {
  return {
    firmwareId: '',
    version: '',
    file: null,
  };
}

function validateUploadForm(form, maxUploadMb) {
  if (!form.firmwareId) return TEXT.messages.missingFirmware;
  if (!form.version.trim()) return TEXT.messages.missingVersion;
  if (!form.file) return TEXT.messages.missingFile;
  const name = form.file.name || '';
  if (!name.toLowerCase().endsWith('.ts')) return TEXT.messages.invalidExtension;
  const maxBytes = maxUploadMb * 1024 * 1024;
  if (form.file.size > maxBytes) return TEXT.messages.fileTooLarge(maxUploadMb);
  if (form.file.size === 0) return TEXT.messages.emptyFile;
  return null;
}

async function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsText(file);
  });
}

function validateXmlOnClient(xmlText) {
  if (!xmlText || !xmlText.trim()) return TEXT.messages.emptyFile;
  // Basic XXE/entity safety check on client too.
  if (/<!ENTITY/i.test(xmlText)) return 'The file contains an XML entity declaration, which is not allowed.';
  const doctypeMatch = xmlText.match(/<!DOCTYPE\b([\s\S]*?)>/i);
  if (doctypeMatch) {
    const body = doctypeMatch[1] || '';
    if (/\[/.test(body)) return 'The file contains a DOCTYPE internal subset, which is not allowed.';
    if (/\bSYSTEM\b/i.test(body) || /\bPUBLIC\b/i.test(body)) return 'The file contains an external DOCTYPE reference, which is not allowed.';
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseError = doc.getElementsByTagName('parsererror')[0];
  if (parseError) return TEXT.messages.invalidXml;
  const root = doc.documentElement;
  if (!root || root.nodeName !== 'TS') return TEXT.messages.invalidRoot;
  return null;
}

const noop = () => {};

export default function Upload({
  firmwares = [],
  selectedFirmwareId = '',
  onUploaded,
  showError = noop,
  showSuccess = noop,
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState(emptyUploadForm());
  const [uploadFirmwares, setUploadFirmwares] = useState([]);

  const uploadAsync = useAsync(false);

  const openUpload = async () => {
    setUploadForm({
      firmwareId: selectedFirmwareId || '',
      version: '',
      file: null,
    });
    setUploadFirmwares(Array.isArray(firmwares) ? firmwares : []);
    setUploadOpen(true);

    // Refresh firmware options when opening the modal.
    try {
      const res = await apiClient.getFirmwares();
      setUploadFirmwares(res.data || []);
    } catch {
      // Keep existing options if refresh fails.
    }
  };

  const closeUpload = () => {
    if (uploadAsync.loading) return;
    setUploadOpen(false);
    setUploadForm(emptyUploadForm());
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    const validationError = validateUploadForm(uploadForm, CONFIG.MAX_UPLOAD_MB);
    if (validationError) {
      showError(validationError);
      return;
    }

    try {
      const xmlText = await readFileAsText(uploadForm.file);
      const xmlError = validateXmlOnClient(xmlText);
      if (xmlError) {
        showError(xmlError);
        return;
      }
    } catch (err) {
      showError(err.message || 'Failed to read the selected file.');
      return;
    }

    try {
      await uploadAsync.run(() => apiClient.uploadSourceFile({
        file: uploadForm.file,
        firmwareId: uploadForm.firmwareId,
        version: uploadForm.version.trim(),
      }));
      showSuccess(TEXT.messages.uploadSuccess);
      setUploadOpen(false);

      const uploaded = {
        firmwareId: uploadForm.firmwareId,
        version: uploadForm.version.trim(),
        fileName: uploadForm.file.name,
      };
      setUploadForm(emptyUploadForm());

      if (typeof onUploaded === 'function') {
        await onUploaded(uploaded);
      }
    } catch (err) {
      showError(err.message || TEXT.messages.uploadError);
    }
  };

  return (
    <>
      <Button
        variant="primary"
        className="btn-icon"
        onClick={openUpload}
        title={TEXT.upload.title}
        aria-label={TEXT.upload.title}
      >
        {TEXT.toolbar.add}
      </Button>

      {uploadOpen ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={TEXT.upload.title}>
          <div className="modal">
            <div className="modal-header">
              <h2 className="modal-title">{TEXT.upload.title}</h2>
              <button type="button" className="alert-close" onClick={closeUpload} aria-label="Close">x</button>
            </div>
            <form onSubmit={handleUploadSubmit}>
              <div className="modal-body">
                <div className="form-field">
                  <label className="field-label" htmlFor="upload-firmware">Firmware Name</label>
                  <Select
                    id="upload-firmware"
                    value={uploadForm.firmwareId}
                    onChange={(e) => setUploadForm((prev) => ({ ...prev, firmwareId: e.target.value }))}
                    disabled={uploadAsync.loading}
                  >
                    <option value="">{TEXT.toolbar.noOptions}</option>
                    {uploadFirmwares.map((fw) => (
                      <option key={fw.id} value={fw.id}>{fw.name}</option>
                    ))}
                  </Select>
                </div>

                <div className="form-field">
                  <label className="field-label" htmlFor="upload-version">Firmware Version</label>
                  <Input
                    id="upload-version"
                    type="text"
                    value={uploadForm.version}
                    onChange={(e) => setUploadForm((prev) => ({ ...prev, version: e.target.value }))}
                    placeholder={TEXT.upload.versionPlaceholder}
                    disabled={uploadAsync.loading}
                  />
                </div>

                <div className="form-field">
                  <label className="field-label" htmlFor="upload-file">Choose .TS File</label>
                  <input
                    id="upload-file"
                    className="file-input"
                    type="file"
                    accept=".ts"
                    onChange={(e) => setUploadForm((prev) => ({ ...prev, file: e.target.files?.[0] || null }))}
                    disabled={uploadAsync.loading}
                  />
                  <span className="form-hint">{TEXT.upload.hint}</span>
                </div>
              </div>
              <div className="modal-footer">
                <Button variant="secondary" onClick={closeUpload} disabled={uploadAsync.loading}>
                  {TEXT.upload.cancel}
                </Button>
                <Button variant="primary" type="submit" disabled={uploadAsync.loading}>
                  {uploadAsync.loading ? TEXT.upload.uploading : TEXT.upload.submit}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
