import { useEffect, useMemo, useState } from 'react';
import { apiClient } from './api/client.js';
import { TEXT } from './constants/text.js';
import Sidebar from './components/Sidebar.jsx';
import Toolbar from './components/Toolbar.jsx';
import HistoryPage from './components/HistoryPage.jsx';
import { AlertStack } from './helpers/Alert.jsx';
import { Button } from './helpers/Button.jsx';
import { Table } from './helpers/Table.jsx';
import { useAlert } from './hooks/useAlert.jsx';
import { useAsync } from './hooks/useAsync.js';
import { useCatalog } from './hooks/useCatalog.js';
import { useEntries } from './hooks/useEntries.js';
import { useEditTarget } from './hooks/useEditTarget.js';

export default function App() {
  const { alerts, removeAlert, showError, showSuccess } = useAlert();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const {
    firmwares,
    versions,
    files,
    languages,
    activeLanguages,
    selectedFirmwareId,
    selectedVersionId,
    selectedFileId,
    selectedFile,
    setSelectedFileId,
    handleFirmwareChange,
    handleVersionChange,
    clearSelectedFile,
    refreshFiles,
    handleUploaded: uploadCatalog,
  } = useCatalog({ showError, onErrorMessage: TEXT.messages.loadError });

  const {
    selectedLangId,
    searchInput,
    page,
    total,
    totalPages,
    entriesLoading,
    columns,
    tableRows,
    setPage,
    setSearchInput,
    handleLanguageChange,
    handleSearchSubmit,
    resetBrowseState,
    clearEntries,
    reloadEntries,
  } = useEntries({ selectedFileId, selectedFile, languages, showError });

  const {
    editingTranslationId,
    editingText,
    savingTranslationId,
    setEditingText,
    startEditTarget,
    cancelEditTarget,
    saveEditTarget,
    resetEditTarget,
  } = useEditTarget({ showError, showSuccess, reloadEntries });

  const deleteAsync = useAsync(false);
  const translateAsync = useAsync(false);
  const applyAsync = useAsync(false);
  const [existingTranslationJob, setExistingTranslationJob] = useState(null);
  const [activePage, setActivePage] = useState('translations');

  const refreshTranslationJobStatus = async (fileId = selectedFileId, langId = selectedLangId) => {
    if (!fileId || !langId) {
      setExistingTranslationJob(null);
      return null;
    }
    try {
      const res = await apiClient.getTranslationJobForFileAndLang({ fileId, langId });
      const job = res?.data || null;
      setExistingTranslationJob(job);
      return job;
    } catch {
      setExistingTranslationJob(null);
      return null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!selectedFileId || !selectedLangId) {
        if (!cancelled) setExistingTranslationJob(null);
        return;
      }
      try {
        const res = await apiClient.getTranslationJobForFileAndLang({
          fileId: selectedFileId,
          langId: selectedLangId,
        });
        if (!cancelled) setExistingTranslationJob(res?.data || null);
      } catch {
        if (!cancelled) setExistingTranslationJob(null);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedFileId, selectedLangId]);

  useEffect(() => {
    resetEditTarget();
  }, [selectedFileId, selectedLangId, page]);

  const handleFileChange = (value) => {
    setSelectedFileId(value);
    setPage(1);
  };

  const handleUploaded = async ({ firmwareId, version, fileName }) => {
    try {
      const result = await uploadCatalog({ firmwareId, version, fileName });
      if (result?.fileId) {
        resetBrowseState();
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
      clearSelectedFile();
      clearEntries();
      if (selectedVersionId) {
        await refreshFiles(selectedVersionId);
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
      let finalStatus = job?.status;

      // Poll until the background job finishes to prevent spam req.
      if (job?.id) {
        const maxAttempts = 240; // ~120s
        for (let i = 0; i < maxAttempts; i += 1) {
          const statusRes = await apiClient.getTranslationJob(job.id);
          finalStatus = statusRes?.data?.status;
          if (finalStatus === 'completed' || finalStatus === 'failed') break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      if (finalStatus === 'failed') {
        const statusRes = await apiClient.getTranslationJob(job.id);
        throw new Error(statusRes?.data?.error_message || 'Translation job failed.');
      }

      if (finalStatus !== 'completed') {
        showSuccess('Translation job started. It is still running; refresh or reselect the file in a moment.');
        await refreshTranslationJobStatus(selectedFileId, selectedLangId);
        await reloadEntries();
        return;
      }

      showSuccess(job?.translation_api_configured
        ? 'Translation job completed.'
        : 'Translation job completed (stub mode: no translation API configured, rows left empty).');
      await refreshTranslationJobStatus(selectedFileId, selectedLangId);
      await reloadEntries();
    } catch (err) {
      await refreshTranslationJobStatus(selectedFileId, selectedLangId);
      showError(err.message || 'Failed to start translation job.');
    }
  };

  const handleApply = async () => {
    if (!selectedFileId) {
      showError(TEXT.messages.noFileSelected);
      return;
    }
    if (!selectedLangId) {
      showError('Select a target language first.');
      return;
    }

    try {
      const res = await applyAsync.run(() => apiClient.applyTranslation({
        fileId: selectedFileId,
        langId: selectedLangId,
      }));
      const data = res?.data;
      showSuccess(`Rendered translated file${data?.output_filename ? `: ${data.output_filename}` : ''}.`);
      setActivePage('history');
    } catch (err) {
      showError(err.message || 'Failed to render translated file.');
    }
  };

  const displayColumns = useMemo(() => columns.map((col) => {
    if (!col.group) return col;
    return {
      ...col,
      group: col.group.map((child) => {
        if (child.key !== 'targetText') return child;
        return {
          ...child,
          render: (row) => {
            const canEdit = Boolean(selectedLangId && row.translationId);
            const isEditing = row.translationId != null && editingTranslationId === row.translationId;

            if (isEditing) {
              return (
                <div className="target-edit">
                  <textarea
                    className="target-edit-input"
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    rows={2}
                  />
                  <div className="target-edit-actions">
                    <Button
                      variant="primary"
                      onClick={() => saveEditTarget(row)}
                      disabled={savingTranslationId === row.translationId}
                    >
                      {savingTranslationId === row.translationId ? 'Saving...' : 'Save'}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={cancelEditTarget}
                      disabled={savingTranslationId === row.translationId}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              );
            }

            return (
              <div className="target-cell">
                <span className="target-cell-text">{row.targetText}</span>
                {canEdit ? (
                  <button
                    type="button"
                    className="target-edit-btn"
                    onClick={() => startEditTarget(row)}
                    title="Edit target translation"
                  >
                    Edit
                  </button>
                ) : null}
              </div>
            );
          },
        };
      }),
    };
  }), [columns, selectedLangId, editingTranslationId, editingText, savingTranslationId]);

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
        <Sidebar collapsed={sidebarCollapsed} activeKey={activePage} onChange={setActivePage} />

        <main className="content">
          <h1 className="page-title">{activePage === 'history' ? 'Rendered Files History' : TEXT.pageTitle}</h1>

          <AlertStack alerts={alerts} onClose={removeAlert} />

          {activePage === 'history' ? (
            <HistoryPage showError={showError} />
          ) : (
            <>
              <Toolbar
                firmwares={firmwares} versions={versions} files={files} activeLanguages={activeLanguages}
                selectedFirmwareId={selectedFirmwareId} selectedVersionId={selectedVersionId} selectedFileId={selectedFileId}
                selectedLangId={selectedLangId} searchInput={searchInput}
                onFirmwareChange={handleFirmwareChange} onVersionChange={handleVersionChange} onFileChange={handleFileChange}
                onLanguageChange={handleLanguageChange} onSearchInputChange={setSearchInput} onSearchSubmit={handleSearchSubmit}
                onUploaded={handleUploaded} onDelete={handleDelete} onTranslate={handleTranslate}
                deleteLoading={deleteAsync.loading} translateLoading={translateAsync.loading}
                existingTranslationJob={existingTranslationJob}
                showError={showError} showSuccess={showSuccess}
              />
              <Table
                columns={displayColumns}
                rows={tableRows}
                rowKey={(row) => row.id}
                emptyMessage={entriesLoading ? TEXT.table.loading : TEXT.table.empty}
              />

              <div className="table-footer">
                <div className="pagination">
                  <Button variant="secondary" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={!canPrev || entriesLoading}>
                    {TEXT.pagination.previous}
                  </Button>
                  <span className="page-info">
                    {TEXT.pagination.page} {page} {TEXT.pagination.of} {totalPages}
                  </span>
                  <Button variant="secondary" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={!canNext || entriesLoading}>
                    {TEXT.pagination.next}
                  </Button>
                  <span className="inline-note">{total} {TEXT.pagination.rows}</span>
                </div>

                <Button
                  variant="primary"
                  onClick={handleApply}
                  disabled={applyAsync.loading || !selectedFileId || !selectedLangId}
                >
                  {applyAsync.loading ? 'Applying...' : TEXT.footer.apply}
                </Button>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
