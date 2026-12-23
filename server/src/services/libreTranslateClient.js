import { config } from '../config.js';

export function isLibreTranslateConfigured() {
  return Boolean(config.libreTranslateUrl);
}

export async function translateText({ text, source, target }) {
  if (!isLibreTranslateConfigured()) {
    throw new Error('LibreTranslate is not configured (set LIBRETRANSLATE_URL).');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.libreTranslateTimeoutMs);

  try {
    const response = await fetch(`${config.libreTranslateUrl}/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        q: text,
        source,
        target,
        format: 'text',
        api_key: config.libreTranslateApiKey || undefined,
      }),
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = payload?.error || payload?.message || `LibreTranslate request failed (${response.status}).`;
      throw new Error(message);
    }

    const translated = payload?.translatedText;
    if (typeof translated !== 'string') {
      throw new Error('LibreTranslate response missing translatedText.');
    }
    return translated;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`LibreTranslate request timed out after ${config.libreTranslateTimeoutMs}ms.`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
