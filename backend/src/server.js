import { app } from './app.js';
import { config } from './config.js';
import { initializeDatabase, pool } from './db.js';

await initializeDatabase();

const server = app.listen(config.port, () => {
  console.log(`Drip Client API listening on port ${config.port}`);
});

async function shutdown(signal) {
  console.log(`${signal} received; shutting down.`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
