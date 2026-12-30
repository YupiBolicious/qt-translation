const FALLBACK_CATEGORIES = {
  id: ['other'],
  ms: ['other'],
  ja: ['other'],
  ko: ['other'],
  zh: ['other'],
  th: ['other'],
  vi: ['other'],
  tr: ['one', 'other'],
  en: ['one', 'other'],
  de: ['one', 'other'],
  es: ['one', 'other'],
  fr: ['one', 'many', 'other'],
  pt: ['one', 'many', 'other'],
  ru: ['one', 'few', 'many', 'other'],
  pl: ['one', 'few', 'many', 'other'],
  ar: ['zero', 'one', 'two', 'few', 'many', 'other'],
};

export function getPluralCategories(locale) {
  const tag = String(locale || '').trim();
  if (tag) {
    try {
      const pr = new Intl.PluralRules(tag);
      const cats = pr.resolvedOptions().pluralCategories;
      if (Array.isArray(cats) && cats.length > 0) return cats;
    } catch {
      // fall back below
    }
  }
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return FALLBACK_CATEGORIES[base] || ['one', 'other'];
}

// LibreTranslate (format: text) can mangle tokens with underscores/percent signs.
// Use plain alphabetic uppercase markers that survive MT much more reliably.
const SENTINEL_PREFIX = 'QTPLACEHOLDER';

export function protectQtPlaceholders(text) {
  const map = [];
  const protectedText = String(text ?? '').replace(/%\{[^}]+\}|%n|%\d+/g, (match) => {
    const token = `${SENTINEL_PREFIX}${map.length}END`;
    map.push({ token, value: match });
    return token;
  });
  return { protectedText, map };
}

export function restoreQtPlaceholders(text, map) {
  let out = String(text ?? '');
  for (const { token, value } of map) {
    if (out.includes(token)) {
      out = out.replaceAll(token, value);
      continue;
    }
    // MT sometimes inserts spaces around sentinel parts; recover tolerant variants.
    const tolerant = /QT\s*PLACE\s*HOLDER\s*(\d+)\s*END/gi;
    out = out.replace(tolerant, (full, idx) => (Number(idx) < map.length ? map[Number(idx)].value : full));
  }
  return out;
}

export function extractQtPlaceholders(text) {
  return String(text ?? '').match(/%\{[^}]+\}|%n|%\d+/g) || [];
}

export function hasBrokenQtPlaceholderTokens(text) {
  const out = String(text ?? '');
  return new RegExp(`${SENTINEL_PREFIX}\\d+END`, 'i').test(out)
    || /__QT_PH_\d+__/.test(out)
    || /\bQT\s*PLACE\s*HOLDER\s*\d+\s*END\b/i.test(out);
}

export function validateQtPlaceholders(sourceText, translatedText) {
  const src = extractQtPlaceholders(sourceText);
  if (src.length === 0) return { ok: true, reason: null };

  const out = String(translatedText ?? '');
  if (hasBrokenQtPlaceholderTokens(out)) {
    return { ok: false, reason: 'Placeholder token was corrupted during translation.' };
  }

  for (const token of src) {
    const expectedCount = src.filter((v) => v === token).length;
    const actualCount = extractQtPlaceholders(out).filter((v) => v === token).length;
    if (actualCount < expectedCount) {
      return { ok: false, reason: `Missing placeholder ${token} in translation.` };
    }
  }
  return { ok: true, reason: null };
}

export function reconcileQtPlaceholders(sourceText, translatedText) {
  const src = extractQtPlaceholders(sourceText);
  if (src.length === 0) return String(translatedText ?? '');

  let out = String(translatedText ?? '');
  // Remove any leftover corrupted sentinel markers before restoring missing placeholders.
  out = out.replace(/QT\s*PLACE\s*HOLDER\s*\d+\s*END/gi, '');
  out = out.replace(/__QT_PH_\d+__/g, '');

  // Count how many of each placeholder are expected vs present; append only missing counts.
  const counts = new Map();
  for (const token of src) counts.set(token, (counts.get(token) || 0) + 1);
  for (const token of extractQtPlaceholders(out)) {
    if (counts.has(token)) counts.set(token, Math.max(0, counts.get(token) - 1));
  }

  const missing = [];
  for (const [token, count] of counts.entries()) {
    for (let i = 0; i < count; i += 1) missing.push(token);
  }

  if (missing.length === 0) return out.trim();
  const suffix = missing.join(' ');
  return out.trim() ? `${out.trim()} ${suffix}` : suffix;
}

export function validatePluralForms({ sourceText, pluralForms, locale }) {
  const expected = getPluralCategories(locale);
  const forms = Array.isArray(pluralForms) ? pluralForms.map((v) => String(v ?? '')) : [];

  if (forms.length !== expected.length) {
    return { ok: false, expected, reason: `Expected ${expected.length} plural form(s) for ${locale || 'target locale'}.` };
  }

  for (let i = 0; i < forms.length; i += 1) {
    const form = forms[i];
    if (!form.trim()) {
      return { ok: false, expected, reason: `Plural form #${i + 1} is empty.` };
    }
    const ph = validateQtPlaceholders(sourceText, form);
    if (!ph.ok) {
      return { ok: false, expected, reason: `Plural form #${i + 1}: ${ph.reason}` };
    }
  }

  return { ok: true, expected, reason: null, forms };
}
