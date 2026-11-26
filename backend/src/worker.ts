import { startJobWorker, stopJobWorker } from './workers/job.worker';
import { env } from './config/env';
import { logger } from './utils/logger';
import { checkDatabaseHealth, disconnectDatabase } from './config/database';
import { checkRedisHealth, disconnectRedis } from './config/redis';
import { reconciliationService } from './services/reconciliation.service';
import { heartbeatService } from './services/heartbeat.service';

async function bootstrapWorker() {
  logger.info('====================================================');
  logger.info('🚀 DevFlow Distributed Worker Process Starting...');
  logger.info(`Environment: ${env.NODE_ENV}`);
  logger.info(`Queue: ${env.QUEUE_NAME}`);
  logger.info(`Worker Concurrency: ${env.WORKER_CONCURRENCY}`);
  logger.info(`Worker Lock Duration: ${env.WORKER_LOCK_DURATION_MS}ms`);
  logger.info(`Worker Stalled Interval: ${env.WORKER_STALLED_INTERVAL_MS}ms`);
  logger.info('====================================================');

  // Verify database connectivity
  const dbHealth = await checkDatabaseHealth();
  if (dbHealth.status !== 'healthy') {
    logger.error('Worker failed to connect to PostgreSQL database:', dbHealth.error);
    process.exit(1);
  }
  logger.info(`Connected to PostgreSQL (latency: ${dbHealth.latencyMs}ms)`);

  // Verify Redis connectivity
  const redisHealth = await checkRedisHealth();
  if (redisHealth.status !== 'healthy') {
    logger.error('Worker failed to connect to Redis queue backing store:', redisHealth.error);
    process.exit(1);
  }
  logger.info(`Connected to Redis on ${env.REDIS_HOST}:${env.REDIS_PORT} (latency: ${redisHealth.latencyMs}ms)`);

  // Run orphaned job reconciliation on startup
  logger.info('Checking for orphaned jobs from prior interruptions...');
  const recovered = await reconciliationService.reconcileOrphanedJobs();
  if (recovered > 0) {
    logger.info(`Reconciled and re-enqueued ${recovered} orphaned jobs.`);
  }

  // Start BullMQ Worker
  const worker = startJobWorker();
  logger.info('Worker is running and actively polling for jobs...');

  // Register worker heartbeat in Redis
  await heartbeatService.startWorkerHeartbeat();

  // Graceful shutdown handling
  let isShuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info(`Received ${signal}. Initiating graceful worker shutdown...`);

    try {
      // 1. Deregister worker heartbeat
      await heartbeatService.stopWorkerHeartbeat();

      // 2. Stop consuming new jobs and wait for running jobs to finish
      await stopJobWorker();

      // 3. Disconnect database and redis clients
      await Promise.all([disconnectDatabase(), disconnectRedis()]);

      logger.info('Worker shutdown completed cleanly. Exiting.');
      process.exit(0);
    } catch (err) {
      logger.error('Error during worker shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Promise Rejection in worker process:', reason);
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception in worker process:', error);
    process.exit(1);
  });

  return worker;
}

bootstrapWorker().catch((err) => {
  logger.error('Fatal error during worker bootstrap:', err);
  process.exit(1);
});
