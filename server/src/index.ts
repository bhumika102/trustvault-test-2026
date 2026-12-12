import { getEnv } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info('TrustVault server listening', {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    storageDriver: env.STORAGE_DRIVER,
  });
});

function shutdown(signal: string): void {
  logger.info('Shutdown signal received', { signal });
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
