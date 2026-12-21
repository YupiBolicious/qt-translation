import { AppError } from '../utils/AppError.js';
import {
  getSourceFileById,
  getLanguageById,
  findTranslationJobByFileAndLang,
  createTranslationJobWithEntries,
  markTranslationJobProcessing,
  completeTranslationJobWithEmptyResults,
  failTranslationJob,
  getTranslationJobById,
} from '../db/queries.js';

// Translation provider is intentionally not configured yet.
// Set this to a real client later (e.g. LibreTranslate).
const TRANSLATION_API = null;

async function processTranslationJob(jobId) {
  try {
    await markTranslationJobProcessing(jobId);

    if (!TRANSLATION_API) {
      // Stub mode: no external translation API configured yet.
      // Leave all translations empty and mark the job completed.
      await completeTranslationJobWithEmptyResults(jobId);
      console.log(`[translation] Job ${jobId} completed in stub mode (no translation API configured).`);
      return;
    }

    // Future: call TRANSLATION_API per entry and persist translated_text.
    // For now this branch is unreachable because TRANSLATION_API is null.
    await completeTranslationJobWithEmptyResults(jobId);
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
  if (existing) {
    throw new AppError(
      409,
      `A translation job for this file and language already exists (job #${existing.id}, status: ${existing.status}).`
    );
  }

  let job;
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
    translation_api_configured: TRANSLATION_API !== null,
  };
}

export async function getTranslationJobStatus(jobId) {
  const job = await getTranslationJobById(Number(jobId));
  if (!job) {
    throw new AppError(404, 'Translation job not found.');
  }
  return job;
}
