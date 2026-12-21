import { createApp } from './app.js';
import { config } from './config.js';
import { ensureStorageDirs } from './services/sourceFileService.js';

async function main() {
  await ensureStorageDirs();
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Server listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
