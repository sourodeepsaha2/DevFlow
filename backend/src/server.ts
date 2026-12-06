import { app } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';
import { disconnectDatabase } from './config/database';
import { disconnectRedis } from './config/redis';
import { closeJobQueue } from './queues/job.queue';

const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info(`DevFlow API server is running on 0.0.0.0:${env.PORT} [${env.NODE_ENV}]`);
  logger.info(`Health check available at http://localhost:${env.PORT}/health`);
});

// Graceful shutdown handling
const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Initiating graceful shutdown...`);

  // Close HTTP server to stop accepting new requests
  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      // Disconnect Prisma, Redis, and BullMQ Queue
      await Promise.all([disconnectDatabase(), disconnectRedis(), closeJobQueue()]);
      logger.info('All connections cleanly terminated. Exiting.');
      process.exit(0);
    } catch (err) {
      logger.error('Error during shutdown clean-up:', err);
      process.exit(1);
    }
  });

  // Force shutdown after 10s if graceful fails
  setTimeout(() => {
    logger.error('Forced shutdown due to timeout');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason: unknown) => {
  logger.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

export { server };
