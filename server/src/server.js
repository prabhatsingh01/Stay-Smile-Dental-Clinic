// Entry point for local runs (npm start / npm run dev) and for Vercel, which serves this Express app as a Function.
import { createApp } from './createApp.js';
import { config } from './config.js';
import { db } from './db/index.js';
import { startScheduler } from './services/notifications.js';

const app = await createApp();
startScheduler();
const server = app.listen(config.port, () => console.log(`Stay Smile Dental Care API on http://localhost:${config.port} (database: ${db.kind})`));

const shutdown = async () => {
  server.close();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
