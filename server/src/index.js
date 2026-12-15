import config from './config.js';
import { createApp } from './app.js';
import { migrate } from './migrate.js';
import { pool } from './db.js';
import { shutdownOcr } from './services/ocr.js';

await migrate({ log: (m) => console.log(`[migrate] ${m}`) });
const server = createApp().listen(config.port, () => {
  console.log(`FinSight API listening on http://localhost:${config.port}`);
});

async function shutdown() {
  server.close();
  await shutdownOcr();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
