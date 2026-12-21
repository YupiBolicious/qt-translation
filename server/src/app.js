import express from 'express';
import cors from 'cors';
import { metaRouter } from './routes/meta.js';
import { sourceFilesRouter } from './routes/sourceFiles.js';
import { translationJobsRouter } from './routes/translationJobs.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api', metaRouter);
  app.use('/api', sourceFilesRouter);
  app.use('/api', translationJobsRouter);

  app.use((req, res) => {
    res.status(404).json({ error: { message: `Not found: ${req.method} ${req.path}` } });
  });

  app.use(errorHandler);

  return app;
}
