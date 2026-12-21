import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from './api/client.js';
import { TEXT, CONFIG } from './constants/text.js';
import Toolbar from './components/Toolbar.jsx';
import { AlertStack } from './helpers/Alert.jsx';
import { Button } from './helpers/Button.jsx';
import { Table } from './helpers/Table.jsx';
import { useAlert } from './hooks/useAlert.jsx';
import { useAsync } from './hooks/useAsync.js';

const PAGE_SIZE = CONFIG.PAGE_SIZE;

export default function App() {
  const { alerts, removeAlert, showError, showSuccess } = useAlert();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Catalog data
  const [firmwares, setFirmwares] = useState([]);
  const [versions, setVersions] = useState([]);
  const [files, setFiles] = useState([]);
  const [languages, setLanguages] = useState([]);

  // Selections
  const [selectedFirmwareId, setSelectedFirmwareId] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [selectedFileId, setSelectedFileId] = useState('');
  const [selectedLangId, setSelectedLangId] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Entries
  const [entries, setEntries] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const catalogAsync = useAsync(false);
  const entriesAsync = useAsync(false);
  const deleteAsync = useAsync(false);
  const translateAsync = useAsync(false);

  const activeLanguages = useMemo(
    () => languages.filter((lang) => lang.is_active),
    [languages]
  );

  const selectedFile = useMemo(
    () => files.find((f) => String(f.id) === String(selectedFileId)) || null,
    [files, selectedFileId]
  );

  const selectedLanguage = useMemo(
    () => languages.find((l) => String(l.id) === String(selectedLangId)) || null,
    [languages, selectedLangId]
  );

  const sourceGroupLabel = useMemo(() => {
    if (selectedFile?.lang_id) return `${TEXT.table.sourceGroup} (${selectedFile.lang_id})`;
    return TEXT.table.sourceGroup;
  }, [selectedFile]);

  const targetGroupLabel = useMemo(() => {
    if (selectedLanguage?.label) return `${TEXT.table.targetGroup} (${selectedLanguage.label})`;
    return TEXT.table.targetGroup;
  }, [selectedLanguage]);

  const columns = useMemo(() => ([
    { key: 'key', label: TEXT.table.key, className: 'col-key' },
    {
      key: 'source',
      label: sourceGroupLabel,
      group: [
        { key: 'sourceText', label: TEXT.table.text, className: 'col-language-text' },
      ],
    },
    {
      key: 'target',
      label: targetGroupLabel,
      group: [
        { key: 'targetText', label: TEXT.table.text, className: 'col-language-text' },
      ],
    },
  ]), [sourceGroupLabel, targetGroupLabel]);

  const tableRows = useMemo(() => entries.map((entry) => ({
    id: entry.id,
    key: entry.keyword || entry.context_name || '',
    sourceText: entry.source_text || '',
    targetText: entry.target_text || '',
  })), [entries]);

  const loadLanguages = useCallback(async () => {
    const res = await apiClient.getLanguages();
    setLanguages(res.data || []);
  }, []);

  const loadFirmwares = useCallback(async () => {
    const res = await apiClient.getFirmwares();
    setFirmwares(res.data || []);
  }, []);

  const loadVersions = useCallback(async (firmwareId) => {
    if (!firmwareId) {
      setVersions([]);
      return;
    }
    const res = await apiClient.getVersions(firmwareId);
    setVersions(res.data || []);
  }, []);

  const loadFiles = useCallback(async (versionId) => {
    if (!versionId) {
      setFiles([]);
      return;
    }
    const res = await apiClient.getSourceFiles(versionId);
    setFiles(res.data || []);
  }, []);

  const loadEntries = useCallback(async ({ fileId, langId, nextPage, nextSearch }) => {
    if (!fileId) {
      setEntries([]);
      setTotal(0);
      setTotalPages(1);
      return;
    }
    const res = await apiClient.getSourceFileEntries({
      fileId,
      langId: langId || undefined,
      page: nextPage,
      search: nextSearch || undefined,
    });
    setEntries(res.data || []);
    setTotal(res.pagination?.total || 0);
    setTotalPages(res.pagination?.total_pages || 1);
  }, []);

  // Initial load
  useEffect(() => {
    catalogAsync.run(async () => {
      await Promise.all([loadLanguages(), loadFirmwares()]);
    }).catch((err) => {
      showError(err.message || TEXT.messages.loadError);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cascade: firmware -> versions
  useEffect(() => {
    setSelectedVersionId('');
    setSelectedFileId('');
    setFiles([]);
    setEntries([]);
    setTotal(0);
    if (!selectedFirmwareId) {
      setVersions([]);
      return;
    }
    catalogAsync.run(() => loadVersions(selectedFirmwareId)).catch((err) => showError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFirmwareId]);

  // Cascade: version -> files
  useEffect(() => {
    setSelectedFileId('');
    setEntries([]);
    setTotal(0);
    if (!selectedVersionId) {
      setFiles([]);
      return;
    }
    catalogAsync.run(() => loadFiles(selectedVersionId)).catch((err) => showError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVersionId]);

  // Load entries when file/lang/page/search changes.
  useEffect(() => {
    entriesAsync.run(() => loadEntries({
      fileId: selectedFileId,
      langId: selectedLangId,
      nextPage: page,
      nextSearch: search,
    })).catch((err) => showError(err.message || TEXT.messages.loadError));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFileId, selectedLangId, page, search]);

  const handleFileChange = (value) => {
    setSelectedFileId(value);
    setPage(1);
  };

  const handleLanguageChange = (value) => {
    setSelectedLangId(value);
    setPage(1);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const handleUploaded = async ({ firmwareId, version, fileName }) => {
    try {
      const firmwaresRes = await apiClient.getFirmwares();
      const nextFirmwares = firmwaresRes.data || [];
      setFirmwares(nextFirmwares);

      setSelectedFirmwareId(String(firmwareId));
      const versionsRes = await apiClient.getVersions(firmwareId);
      const nextVersions = versionsRes.data || [];
      setVersions(nextVersions);

      const matchedVersion = nextVersions.find((v) => v.version === version);
      if (matchedVersion) {
        setSelectedVersionId(String(matchedVersion.id));
        const filesRes = await apiClient.getSourceFiles(matchedVersion.id);
        const nextFiles = filesRes.data || [];
        setFiles(nextFiles);

        const matchedFile = nextFiles.find((f) => f.original_filename === fileName);
        if (matchedFile) {
          setSelectedFileId(String(matchedFile.id));
          setPage(1);
          setSearch('');
          setSearchInput('');
        }
      }
    } catch (err) {
      showError(err.message || TEXT.messages.loadError);
    }
  };

  const handleDelete = async () => {
    if (!selectedFileId) {
      showError(TEXT.messages.noFileSelected);
      return;
    }
    const confirmed = window.confirm(TEXT.confirmDelete.message);
    if (!confirmed) return;

    try {
      await deleteAsync.run(() => apiClient.deleteSourceFile(selectedFileId));
      showSuccess(TEXT.messages.deleteSuccess);
      setSelectedFileId('');
      setEntries([]);
      setTotal(0);
      setTotalPages(1);
      if (selectedVersionId) {
        const filesRes = await apiClient.getSourceFiles(selectedVersionId);
        setFiles(filesRes.data || []);
      }
    } catch (err) {
      showError(err.message || TEXT.messages.deleteError);
    }
  };

  const handleTranslate = async () => {
    if (!selectedFileId) {
      showError(TEXT.messages.noFileSelected);
      return;
    }
    if (!selectedLangId) {
      showError('Select a target language first.');
      return;
    }

    try {
      const res = await translateAsync.run(() => apiClient.startTranslationJob({
        fileId: selectedFileId,
        langId: selectedLangId,
      }));

      const job = res?.data;
      // Stub mode completes quickly; poll briefly so the table can refresh when done.
      if (job?.id) {
        for (let i = 0; i < 10; i += 1) {
          const statusRes = await apiClient.getTranslationJob(job.id);
          const status = statusRes?.data?.status;
          if (status === 'completed') break;
          if (status === 'failed') {
            throw new Error(statusRes?.data?.error_message || 'Translation job failed.');
          }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      showSuccess(job?.translation_api_configured
        ? 'Translation job completed.'
        : 'Translation job completed (stub mode: no translation API configured, rows left empty).');

      await entriesAsync.run(() => loadEntries({
        fileId: selectedFileId,
        langId: selectedLangId,
        nextPage: page,
        nextSearch: search,
      }));
    } catch (err) {
      showError(err.message || 'Failed to start translation job.');
    }
  };

  const canPrev = page > 1;
  const canNext = page < totalPages;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">{TEXT.appName}</div>
        <button
          type="button"
          className="topbar-toggle"
          onClick={() => setSidebarCollapsed((v) => !v)}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? '>' : '<'}
        </button>
      </header>

      <div className="app-body">
        <aside className={sidebarCollapsed ? 'sidebar collapsed' : 'sidebar'}>
          <button type="button" className="sidebar-item active" title={TEXT.navTranslations}>
            {sidebarCollapsed ? 'T' : TEXT.navTranslations}
          </button>
        </aside>

        <main className="content">
          <h1 className="page-title">{TEXT.pageTitle}</h1>

          <AlertStack alerts={alerts} onClose={removeAlert} />

          <Toolbar
            firmwares={firmwares}
            versions={versions}
            files={files}
            activeLanguages={activeLanguages}
            selectedFirmwareId={selectedFirmwareId}
            selectedVersionId={selectedVersionId}
            selectedFileId={selectedFileId}
            selectedLangId={selectedLangId}
            searchInput={searchInput}
            onFirmwareChange={setSelectedFirmwareId}
            onVersionChange={setSelectedVersionId}
            onFileChange={handleFileChange}
            onLanguageChange={handleLanguageChange}
            onSearchInputChange={setSearchInput}
            onSearchSubmit={handleSearchSubmit}
            onUploaded={handleUploaded}
            onDelete={handleDelete}
            onTranslate={handleTranslate}
            deleteLoading={deleteAsync.loading}
            translateLoading={translateAsync.loading}
            showError={showError}
            showSuccess={showSuccess}
          />

          <Table
            columns={columns}
            rows={tableRows}
            rowKey={(row) => row.id}
            emptyMessage={entriesAsync.loading ? TEXT.table.loading : TEXT.table.empty}
          />

          <div className="table-footer">
            <div className="pagination">
              <Button variant="secondary" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={!canPrev || entriesAsync.loading}>
                {TEXT.pagination.previous}
              </Button>
              <span className="page-info">
                {TEXT.pagination.page} {page} {TEXT.pagination.of} {totalPages}
              </span>
              <Button variant="secondary" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={!canNext || entriesAsync.loading}>
                {TEXT.pagination.next}
              </Button>
              <span className="inline-note">{total} {TEXT.pagination.rows}</span>
            </div>

            <Button variant="primary" disabled>
              {TEXT.footer.apply}
            </Button>
          </div>
        </main>
      </div>
    </div>
  );
}
