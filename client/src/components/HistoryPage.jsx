import { useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';
import { Button } from '../helpers/Button.jsx';
import { Table } from '../helpers/Table.jsx';
import { useAsync } from '../hooks/useAsync.js';

function formatDate(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString();
}

export default function HistoryPage({ showError }) {
  const [rows, setRows] = useState([]);
  const loadAsync = useAsync(false);

  const load = async () => {
    const res = await loadAsync.run(() => apiClient.getTranslationArchives());
    setRows(res?.data || []);
  };

  useEffect(() => {
    load().catch((err) => showError(err.message || 'Failed to load history.'));
  }, []);

  const columns = [
    { key: 'name', label: 'Firmware Name'},
    { key: 'version', label: 'Firmware Version'},
    { key: 'file', label: 'Source File' },
    { key: 'language', label: 'Target Language' },
    { key: 'entries', label: 'Entries' },
    { key: 'archivedAt', label: 'Translated At' },
    { key: 'action', label: 'Action' },
  ];

  const tableRows = rows.map((row) => ({
    id: row.id,
    name: row.firmware_name || '',
    version: row.firmware_version ||'',
    file: row.original_filename || '-',
    language: row.target_language_name ? `${row.target_language_name} (${row.target_locale || '-'})` : (row.target_locale || '-'),
    entries: `${row.success_entries ?? 0}/${row.total_entries ?? 0}`,
    archivedAt: formatDate(row.archived_at),
    action: (
      <a
        className="btn btn-secondary"
        href={apiClient.getTranslationArchiveDownloadUrl(row.id)}
        target="_blank"
        rel="noreferrer"
      >
        Download
      </a>
    ),
  }));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div className="inline-note"></div>
        <Button
          variant="secondary"
          onClick={() => load().catch((err) => showError(err.message || 'Failed to load history.'))}
          disabled={loadAsync.loading}
        >
          {loadAsync.loading ? 'Loading...' : 'Refresh'}
        </Button>
      </div>

      <Table
        columns={columns}
        rows={tableRows}
        rowKey={(row) => row.id}
        emptyMessage={loadAsync.loading ? 'Loading history...' : 'No rendered files yet.'}
      />
    </div>
  );
}
