import { AppError } from '../utils/AppError.js';
import {
  findTranslationJobByFileAndLang,
  createTranslationJobWithEntries,
  failTranslationJob,
  getTranslationJobById,
  saveTranslationResult,
  updateTranslationText,
} from '../db/translate-queries.js';
import {
  recomputeTranslatedJob,
  getMissingTranslationJobEntries,
  markTranslationJobProcessing,
  markTranslationJobForRetry,
} from '../db/miss-gate-queries.js';
import { getSourceFileById, getLanguageById } from '../db/list-queries.js';
import { isLibreTranslateConfigured, translateText } from './libreTranslateClient.js';
import {
  getPluralCategories,
  protectQtPlaceholders,
  restoreQtPlaceholders,
  reconcileQtPlaceholders,
  validateQtPlaceholders,
} from '../utils/pluralRules.js';

async function processTranslationJob(jobId) {
  try {
    await markTranslationJobProcessing(jobId);

    const job = await getTranslationJobById(jobId);
    if (!job) throw new Error(`Translation job ${jobId} not found.`);

    const file = await getSourceFileById(job.sc_id);
    if (!file) throw new Error(`Source file ${job.sc_id} not found.`);

    const sourceLang = await getLanguageById(file.lang_id);
    const targetLang = await getLanguageById(job.lang_id);
    if (!sourceLang?.code || !targetLang?.code) {
      throw new Error('Source or target language code is missing.');
    }

    if (!isLibreTranslateConfigured()) {
      // Stub mode: no external translation API configured yet. Keep existing translations intact.
      const missingEntries = await getMissingTranslationJobEntries(jobId);
      for (const entry of missingEntries) {
        const pluralForms = entry.is_numerus
          ? Array(getPluralCategories(targetLang.locale || targetLang.code || 'en').length).fill('')
          : null;
        await saveTranslationResult({
          translationId: entry.translation_id,
          translatedText: '',
          pluralForms,
          status: 'empty',
        });
      }
      await recomputeTranslatedJob(jobId);
      console.log(`[translation] Job ${jobId} completed in stub mode (no translation API configured).`);
      return;
    }

    const entries = await getMissingTranslationJobEntries(jobId);
    let successEntries = 0;
    let failEntries = 0;

    for (const entry of entries) {
      const text = entry.source_text ?? '';

      // Defensive guard: missing-entry query should already exclude non-translatable rows.
      if (!text.trim()) {
        await saveTranslationResult({
          translationId: entry.translation_id,
          translatedText: '',
          pluralForms: entry.is_numerus ? [] : null,
          status: 'empty',
        });
        continue;
      }

      try {
        if (entry.is_numerus) {
          const categories = getPluralCategories(targetLang.locale || targetLang.code || 'en');
          const { protectedText, map } = protectQtPlaceholders(text);
          const rawTranslated = await translateText({
            text: protectedText,
            source: sourceLang.code,
            target: targetLang.code,
          });
          const translated = reconcileQtPlaceholders(text, restoreQtPlaceholders(rawTranslated, map));
          const placeholderCheck = validateQtPlaceholders(text, translated);
          if (!placeholderCheck.ok) {
            console.warn(`[translation] Job ${jobId} entry ${entry.translation_id}: ${placeholderCheck.reason}`);
          }

          if (!translated.trim() || !placeholderCheck.ok) {
            await saveTranslationResult({
              translationId: entry.translation_id,
              translatedText: '',
              pluralForms: Array(categories.length).fill(''),
              status: 'empty',
            });
            failEntries += 1;
            continue;
          }

          // Minimal backend: auto-fill all required plural slots with the same validated translation.
          // Single-form locales are fully handled; multi-form locales get a draft that can be edited manually.
          const pluralForms = Array(categories.length).fill(translated);
          await saveTranslationResult({
            translationId: entry.translation_id,
            translatedText: translated,
            pluralForms,
            status: 'translated',
          });
          successEntries += 1;
          continue;
        }

        const { protectedText, map } = protectQtPlaceholders(text);
        const rawTranslated = await translateText({
          text: protectedText,
          source: sourceLang.code,
          target: targetLang.code,
        });
        const translated = reconcileQtPlaceholders(text, restoreQtPlaceholders(rawTranslated, map));
        const placeholderCheck = validateQtPlaceholders(text, translated);
        if (!placeholderCheck.ok) {
          console.warn(`[translation] Job ${jobId} entry ${entry.translation_id}: ${placeholderCheck.reason}`);
        }

        if (!translated.trim() || !placeholderCheck.ok) {
          await saveTranslationResult({
            translationId: entry.translation_id,
            translatedText: '',
            pluralForms: null,
            status: 'empty',
          });
          failEntries += 1;
          continue;
        }

        await saveTranslationResult({
          translationId: entry.translation_id,
          translatedText: translated,
          pluralForms: null,
          status: 'translated',
        });
        successEntries += 1;
      } catch (err) {
        const message = err?.message || String(err);
        console.error(`[translation] Job ${jobId} entry ${entry.translation_id} failed:`, message);

        // If LibreTranslate is unreachable/misconfigured, fail the whole job early instead of looping every entry.
        const isConnectivityError = /timed out|fetch failed|ECONNREFUSED|ENOTFOUND|not configured/i.test(message);
        if (isConnectivityError && successEntries === 0) {
          throw new Error(`LibreTranslate unavailable: ${message}`);
        }

        await saveTranslationResult({
          translationId: entry.translation_id,
          translatedText: '',
          pluralForms: entry.is_numerus ? Array(getPluralCategories(targetLang.locale || targetLang.code || 'en').length).fill('') : null,
          status: 'empty',
        });
        failEntries += 1;
      }
    }

    await recomputeTranslatedJob(jobId);
    console.log(`[translation] Job ${jobId} completed via LibreTranslate (processed=${entries.length}, success=${successEntries}, fail=${failEntries}).`);
  } catch (err) {
    console.error(`[translation] Job ${jobId} failed:`, err);
    await failTranslationJob(jobId, err?.message || 'Translation failed.').catch((updateErr) => {
      console.error(`[translation] Failed to mark job ${jobId} as failed:`, updateErr);
    });
  }
}

export async function startTranslationJob({ fileId, langId }) {
  const file = await getSourceFileById(Number(fileId));
  if (!file) {
    throw new AppError(404, 'Source file not found.');
  }

  const language = await getLanguageById(Number(langId));
  if (!language) {
    throw new AppError(400, 'The selected target language was not found.');
  }
  if (!language.is_active) {
    throw new AppError(400, 'The selected target language is not active.');
  }
  if (Number(language.id) === Number(file.lang_id)) {
    throw new AppError(400, 'Target language must be different from the source language.');
  }

  const existing = await findTranslationJobByFileAndLang(file.id, language.id);
  let job;
  let missingEntriesCount = null;

  if (existing) {
    if (existing.status === 'pending' || existing.status === 'processing') {
      throw new AppError(
        409,
        `A translation job for this file and language is already ${existing.status} (job #${existing.id}).`
      );
    }

    const missingEntries = await getMissingTranslationJobEntries(existing.id);
    missingEntriesCount = missingEntries.length;
    if (missingEntriesCount === 0) {
      throw new AppError(400, 'No missing entries to translate for this file and target language.');
    }

    // Re-run missing entries only; keep edited/translated rows intact.
    job = await markTranslationJobForRetry(existing.id, file.message_count ?? 0);
  } else {
    try {
      job = await createTranslationJobWithEntries({
        scFileId: file.id,
        langId: language.id,
        totalEntries: file.message_count ?? 0,
      });
    } catch (err) {
      if (err?.code === '23505') {
        throw new AppError(409, 'A translation job for this file and language already exists.');
      }
      throw err;
    }
  }

  // Async: do not await. The job is processed in the background.
  void processTranslationJob(job.id);

  return {
    id: job.id,
    sc_file_id: job.sc_id,
    lang_id: job.lang_id,
    status: job.status,
    total_entries: job.total_entries,
    success_entries: job.success_entries,
    fail_entries: job.fail_entries,
    created_at: job.created_at,
    translation_api_configured: isLibreTranslateConfigured(),
    missing_entries: missingEntriesCount,
  };
}

export async function getTranslationJobStatus(jobId) {
  const job = await getTranslationJobById(Number(jobId));
  if (!job) {
    throw new AppError(404, 'Translation job not found.');
  }
  return job;
}

export async function getTranslationJobForFileAndLang({ fileId, langId }) {
  const file = await getSourceFileById(Number(fileId));
  if (!file) {
    throw new AppError(404, 'Source file not found.');
  }

  const language = await getLanguageById(Number(langId));
  if (!language) {
    throw new AppError(400, 'The selected target language was not found.');
  }

  const job = await findTranslationJobByFileAndLang(file.id, language.id);
  return job || null;
}

export async function editTranslation({ translationId, translatedText }) {
  const id = Number(translationId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid translation id.');
  }
  if (typeof translatedText !== 'string') {
    throw new AppError(400, 'translated_text must be a string.');
  }

  const updated = await updateTranslationText({ translationId: id, translatedText });
  if (!updated) {
    throw new AppError(404, 'Translation not found.');
  }
  return updated;
}
