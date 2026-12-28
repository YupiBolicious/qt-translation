import { AppError } from '../utils/AppError.js';
import {
  findTranslationJobByFileAndLang,
  createTranslationJobWithEntries,
  markTranslationJobProcessing,
  completeTranslationJobWithEmptyResults,
  completeTranslationJob,
  failTranslationJob,
  getTranslationJobById,
  getTranslationJobEntries,
  saveTranslationResult,
  resetTranslationJobForRetry,
  updateTranslationText,
} from '../db/translate-queries.js';
import { getSourceFileById, getLanguageById } from '../db/list-queries.js';
import { isLibreTranslateConfigured, translateText } from './libreTranslateClient.js';

async function processTranslationJob(jobId) {
  try {
    await markTranslationJobProcessing(jobId);

    if (!isLibreTranslateConfigured()) {
      // Stub mode: no external translation API configured yet.
      await completeTranslationJobWithEmptyResults(jobId);
      console.log(`[translation] Job ${jobId} completed in stub mode (no translation API configured).`);
      return;
    }

    const job = await getTranslationJobById(jobId);
    if (!job) throw new Error(`Translation job ${jobId} not found.`);

    const file = await getSourceFileById(job.sc_id);
    if (!file) throw new Error(`Source file ${job.sc_id} not found.`);
    
    const sourceLang = await getLanguageById(file.lang_id);
    const targetLang = await getLanguageById(job.lang_id);
    if (!sourceLang?.code || !targetLang?.code) {
      throw new Error('Source or target language code is missing.');
    }

    const entries = await getTranslationJobEntries(jobId);
    let successEntries = 0;
    let failEntries = 0;

    for (const entry of entries) {
      const text = entry.source_text ?? '';

      // Skip empty or numerus entries for now (numerus/plural forms need special handling).
      if (!text.trim() || entry.is_numerus) {
        await saveTranslationResult({
          translationId: entry.translation_id,
          translatedText: '',
          status: 'empty',
        });
        continue;
      }

      try {
        const translated = await translateText({
          text,
          source: sourceLang.code,
          target: targetLang.code,
        });
        await saveTranslationResult({
          translationId: entry.translation_id,
          translatedText: translated,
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
          status: 'empty',
        });
        failEntries += 1;
      }
    }

    await completeTranslationJob(jobId, { successEntries, failEntries });
    console.log(`[translation] Job ${jobId} completed via LibreTranslate (success=${successEntries}, fail=${failEntries}).`);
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

  if (existing) {
    if (existing.status === 'pending' || existing.status === 'processing') {
      throw new AppError(
        409,
        `A translation job for this file and language is already ${existing.status} (job #${existing.id}).`
      );
    }
    // Re-run: reset the existing completed/failed job and its translation rows.
    job = await resetTranslationJobForRetry(existing.id, file.message_count ?? 0);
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
