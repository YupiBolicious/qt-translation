import { TEXT } from '../constants/text.js';
import Upload from './Upload.jsx';
import { Button } from '../helpers/Button.jsx';
import { Input } from '../helpers/Input.jsx';
import { Select } from '../helpers/Select.jsx';

const noop = () => {};

export default function Toolbar({
  firmwares = [],
  versions = [],
  files = [],
  activeLanguages = [],
  selectedFirmwareId = '',
  selectedVersionId = '',
  selectedFileId = '',
  selectedLangId = '',
  searchInput = '',
  onFirmwareChange = noop,
  onVersionChange = noop,
  onFileChange = noop,
  onLanguageChange = noop,
  onSearchInputChange = noop,
  onSearchSubmit = (e) => e.preventDefault(),
  onUploaded = noop,
  onDelete = noop,
  onTranslate = noop,
  deleteLoading = false,
  translateLoading = false,
  existingTranslationJob = null,
  showError = noop,
  showSuccess = noop,
}) {
  const translationExists = Boolean(existingTranslationJob);
  return (
    <div className="toolbar">
      <div className="toolbar-actions">
        <Upload
          firmwares={firmwares}
          selectedFirmwareId={selectedFirmwareId}
          onUploaded={onUploaded}
          showError={showError}
          showSuccess={showSuccess}
        />
        <Button variant="danger" onClick={onDelete} disabled={deleteLoading || !selectedFileId}>
          {deleteLoading ? TEXT.confirmDelete.deleting : TEXT.toolbar.delete}
        </Button>
        <Button
          variant="secondary"
          onClick={onTranslate}
          disabled={translateLoading || !selectedFileId || !selectedLangId || translationExists}
          title={
            translationExists
              ? `Translation for this target language already exists (${existingTranslationJob?.status || 'existing'}).`
              : 'Create translation job for the selected file and target language'
          }
        >
          {translateLoading ? 'Translating...' : 'Translate'}
        </Button>
      </div>

      <div className="toolbar-group">
        <label className="field-label" htmlFor="filter-firmware">{TEXT.toolbar.firmware}</label>
        <Select id="filter-firmware" value={selectedFirmwareId} onChange={(e) => onFirmwareChange(e.target.value)}>
          <option value="">{TEXT.toolbar.noOptions}</option>
          {firmwares.map((fw) => (
            <option key={fw.id} value={fw.id}>{fw.name}</option>
          ))}
        </Select>
      </div>

      <div className="toolbar-group small">
        <label className="field-label" htmlFor="filter-version">{TEXT.toolbar.version}</label>
        <Select id="filter-version" value={selectedVersionId} onChange={(e) => onVersionChange(e.target.value)} disabled={!selectedFirmwareId}>
          <option value="">{TEXT.toolbar.noOptions}</option>
          {versions.map((v) => (
            <option key={v.id} value={v.id}>{v.version}</option>
          ))}
        </Select>
      </div>

      <div className="toolbar-group">
        <label className="field-label" htmlFor="filter-file">{TEXT.toolbar.file}</label>
        <Select id="filter-file" value={selectedFileId} onChange={(e) => onFileChange(e.target.value)} disabled={!selectedVersionId}>
          <option value="">{TEXT.toolbar.allFiles}</option>
          {files.map((f) => (
            <option key={f.id} value={f.id}>{f.original_filename}</option>
          ))}
        </Select>
      </div>

      <div className="toolbar-group">
        <label className="field-label" htmlFor="filter-language">{TEXT.toolbar.language}</label>
        <Select id="filter-language" value={selectedLangId} onChange={(e) => onLanguageChange(e.target.value)}>
          <option value="">{TEXT.toolbar.allLanguages}</option>
          {activeLanguages.map((lang) => (
            <option key={lang.id} value={lang.id}>{lang.label} ({lang.locale})</option>
          ))}
        </Select>
      </div>

      <form className="toolbar-group grow" onSubmit={onSearchSubmit}>
        <label className="field-label" htmlFor="search">{TEXT.toolbar.search}</label>
        <Input
          id="search"
          type="search"
          value={searchInput}
          onChange={(e) => onSearchInputChange(e.target.value)}
          placeholder={TEXT.toolbar.searchPlaceholder}
        />
      </form>
    </div>
  );
}
