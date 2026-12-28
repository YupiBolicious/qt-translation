import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../api/client.js';
import { useAsync } from './useAsync.js';

export function useCatalog({ showError, onErrorMessage }) {
  const [firmwares, setFirmwares] = useState([]);
  const [versions, setVersions] = useState([]);
  const [files, setFiles] = useState([]);
  const [languages, setLanguages] = useState([]);

  const [selectedFirmwareId, setSelectedFirmwareId] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [selectedFileId, setSelectedFileId] = useState('');

  const catalogAsync = useAsync(false);

  const activeLanguages = useMemo(
    () => languages.filter((lang) => lang.is_active),
    [languages]
  );

  const selectedFile = useMemo(
    () => files.find((f) => String(f.id) === String(selectedFileId)) || null,
    [files, selectedFileId]
  );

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
      return [];
    }
    const res = await apiClient.getVersions(firmwareId);
    const next = res.data || [];
    setVersions(next);
    return next;
  }, []);

  const loadFiles = useCallback(async (versionId) => {
    if (!versionId) {
      setFiles([]);
      return [];
    }
    const res = await apiClient.getSourceFiles(versionId);
    const next = res.data || [];
    setFiles(next);
    return next;
  }, []);

  const refreshFiles = useCallback(async (versionId = selectedVersionId) => {
    if (!versionId) {
      setFiles([]);
      return [];
    }
    const res = await apiClient.getSourceFiles(versionId);
    const next = res.data || [];
    setFiles(next);
    return next;
  }, [selectedVersionId]);

  // Initial load
  useEffect(() => {
    catalogAsync.run(async () => {
      await Promise.all([loadLanguages(), loadFirmwares()]);
    }).catch((err) => {
      showError(err.message || onErrorMessage || 'Failed to load data.');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFirmwareChange = useCallback((firmwareId) => {
    setSelectedFirmwareId(firmwareId);
    setSelectedVersionId('');
    setSelectedFileId('');
    setFiles([]);
    if (!firmwareId) {
      setVersions([]);
      return;
    }
    catalogAsync.run(() => loadVersions(firmwareId)).catch((err) => showError(err.message));
  }, [catalogAsync, loadVersions, showError]);

  const handleVersionChange = useCallback((versionId) => {
    setSelectedVersionId(versionId);
    setSelectedFileId('');
    if (!versionId) {
      setFiles([]);
      return;
    }
    catalogAsync.run(() => loadFiles(versionId)).catch((err) => showError(err.message));
  }, [catalogAsync, loadFiles, showError]);

  const handleUploaded = useCallback(async ({ firmwareId, firmwareName, version, fileName }) => {
    const firmwaresRes = await apiClient.getFirmwares();
    const nextFirmwares = firmwaresRes.data || [];
    setFirmwares(nextFirmwares);

    let resolvedFirmwareId = firmwareId != null ? String(firmwareId) : '';
    if (!resolvedFirmwareId && firmwareName) {
      const matchedFirmware = nextFirmwares.find((fw) => String(fw.name).toLowerCase() === String(firmwareName).toLowerCase());
      if (matchedFirmware) resolvedFirmwareId = String(matchedFirmware.id);
    }

    if (!resolvedFirmwareId) {
      setSelectedFirmwareId('');
      setSelectedVersionId('');
      setSelectedFileId('');
      setVersions([]);
      setFiles([]);
      return { fileId: null };
    }

    setSelectedFirmwareId(resolvedFirmwareId);
    const nextVersions = await loadVersions(resolvedFirmwareId);

    const matchedVersion = nextVersions.find((v) => v.version === version);
    if (!matchedVersion) {
      setSelectedVersionId('');
      setSelectedFileId('');
      setFiles([]);
      return { fileId: null };
    }

    setSelectedVersionId(String(matchedVersion.id));
    const nextFiles = await loadFiles(matchedVersion.id);

    const matchedFile = nextFiles.find((f) => f.original_filename === fileName);
    if (matchedFile) {
      setSelectedFileId(String(matchedFile.id));
      return { fileId: String(matchedFile.id) };
    }

    setSelectedFileId('');
    return { fileId: null };
  }, [loadVersions, loadFiles]);

  const clearSelectedFile = useCallback(() => {
    setSelectedFileId('');
  }, []);

  return {
    firmwares,
    versions,
    files,
    languages,
    activeLanguages,
    selectedFirmwareId,
    selectedVersionId,
    selectedFileId,
    selectedFile,
    catalogLoading: catalogAsync.loading,
    setSelectedFileId,
    handleFirmwareChange,
    handleVersionChange,
    clearSelectedFile,
    refreshFiles,
    handleUploaded,
  };
}
