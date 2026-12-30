const DEFAULT_HEADERS = {
  Accept: 'application/json',
};

function normalizeError(status, payload, fallbackMessage) {
  const message =
    payload?.error?.message ||
    payload?.message ||
    fallbackMessage ||
    'Request failed.';
  return {
    message,
    status: status || 0,
    details: payload?.error?.details || null,
    payload: payload || null,
  };
}

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text().catch(() => '');
  return text ? { message: text } : null;
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        ...DEFAULT_HEADERS,
        ...(options.headers || {}),
      },
    });
  } catch {
    throw normalizeError(0, null, 'Network error. Please check your connection.');
  }

  const payload = await parseResponse(response);
  if (!response.ok) {
    throw normalizeError(response.status, payload, 'Request failed.');
  }
  return payload;
}

function get(path) {
  return request(path, { method: 'GET' });
}

function postForm(path, formData) {
  return request(path, {
    method: 'POST',
    body: formData,
    headers: { Accept: 'application/json' },
  });
}

function postJson(path, body) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
}

function patchJson(path, body) {
  return request(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
}

function del(path) {
  return request(path, { method: 'DELETE' });
}

export const apiClient = {
  get,
  postForm,
  del,
  getFirmwares: () => get(`/api/firmwares`),
  getVersions: (firmwareId) => get(`/api/versions${firmwareId ? `?fw_id=${encodeURIComponent(firmwareId)}` : ''}`),
  getLanguages: () => get('/api/languages'),
  getSourceFiles: (versionId) => get(`/api/source-files${versionId ? `?version_id=${encodeURIComponent(versionId)}` : ''}`),
  getSourceFile: (id) => get(`/api/source-files/${encodeURIComponent(id)}`),
  getSourceFileEntries: ({ fileId, langId, page, search }) => {
    const params = new URLSearchParams();
    if (langId) params.set('lang_id', String(langId));
    if (page) params.set('page', String(page));
    if (search) params.set('search', search);
    const qs = params.toString();
    return get(`/api/source-files/${encodeURIComponent(fileId)}/entries${qs ? `?${qs}` : ''}`);
  },
  uploadSourceFile: ({ file, firmwareName, version }) => {
    const form = new FormData();
    form.append('file', file);
    form.append('firmware_name', String(firmwareName));
    form.append('version', version);
    return postForm('/api/source-files', form);
  },
  deleteSourceFile: (id) => del(`/api/source-files/${encodeURIComponent(id)}`),
  startTranslationJob: ({ fileId, langId }) =>
    postJson(`/api/source-files/${encodeURIComponent(fileId)}/translate`, { lang_id: langId }),
  getTranslationJob: (id) => get(`/api/translation-jobs/${encodeURIComponent(id)}`),
  getTranslationJobForFileAndLang: ({ fileId, langId }) =>
    get(`/api/source-files/${encodeURIComponent(fileId)}/translation-job?lang_id=${encodeURIComponent(langId)}`),
  updateTranslation: ({ id, translatedText }) =>
    patchJson(`/api/translations/${encodeURIComponent(id)}`, { translated_text: translatedText }),
  applyTranslation: ({ fileId, langId }) =>
    postJson(`/api/source-files/${encodeURIComponent(fileId)}/apply`, { lang_id: langId }),
  getTranslationArchives: () => get('/api/translation-archives'),
  getTranslationArchiveDownloadUrl: (id) => `/api/translation-archives/${encodeURIComponent(id)}/download`,
  deleteTranslationArchive: (id) => del(`/api/translation-archives/${encodeURIComponent(id)}`),
};
