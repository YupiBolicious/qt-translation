import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../api/client.js';
import { TEXT } from '../constants/text.js';
import { useAsync } from './useAsync.js';

export function useEntries({ selectedFileId, selectedFile, languages, showError }) {
  const [selectedLangId, setSelectedLangId] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [entries, setEntries] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const entriesAsync = useAsync(false);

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
    translationId: entry.translation_id || null,
    translationStatus: entry.translation_status || null,
    key: entry.keyword || entry.context_name || '',
    sourceText: entry.source_text || '',
    targetText: entry.target_text || '',
  })), [entries]);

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

  useEffect(() => {
    if (!selectedFileId) {
      setEntries([]);
      setTotal(0);
      setTotalPages(1);
    }
  }, [selectedFileId]);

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

  const handleLanguageChange = useCallback((value) => {
    setSelectedLangId(value);
    setPage(1);
  }, []);

  const handleSearchSubmit = useCallback((e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }, [searchInput]);

  const resetBrowseState = useCallback(() => {
    setPage(1);
    setSearch('');
    setSearchInput('');
  }, []);

  const clearEntries = useCallback(() => {
    setEntries([]);
    setTotal(0);
    setTotalPages(1);
  }, []);

  const reloadEntries = useCallback(async () => {
    await entriesAsync.run(() => loadEntries({
      fileId: selectedFileId,
      langId: selectedLangId,
      nextPage: page,
      nextSearch: search,
    }));
  }, [entriesAsync, loadEntries, selectedFileId, selectedLangId, page, search]);

  return {
    selectedLangId,
    searchInput,
    search,
    page,
    entries,
    total,
    totalPages,
    entriesLoading: entriesAsync.loading,
    columns,
    tableRows,
    setPage,
    setSearchInput,
    handleLanguageChange,
    handleSearchSubmit,
    resetBrowseState,
    clearEntries,
    reloadEntries,
  };
}


