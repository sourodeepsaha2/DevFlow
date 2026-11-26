import { Worker } from 'bullmq';
import { QUEUE_NAMES, bullRedisConnection, JobQueueData } from '../config/queue';
import { jobProcessor } from '../processors/job.processor';
import { env } from '../config/env';
import { logger } from '../utils/logger';

let workerInstance: Worker<JobQueueData> | null = null;

export function createJobWorker(concurrency?: number): Worker<JobQueueData> {
  const effectiveConcurrency = concurrency || env.WORKER_CONCURRENCY;

  const worker = new Worker<JobQueueData>(QUEUE_NAMES.JOBS, jobProcessor, {
    connection: bullRedisConnection,
    concurrency: effectiveConcurrency,
    useWorkerThreads: false,
    lockDuration: env.WORKER_LOCK_DURATION_MS,
    stalledInterval: env.WORKER_STALLED_INTERVAL_MS,
    maxStalledCount: env.WORKER_MAX_STALLED_COUNT,
  });

  worker.on('ready', () => {
    logger.info(
      `BullMQ Worker ready on queue '${QUEUE_NAMES.JOBS}' [Concurrency: ${effectiveConcurrency}, LockDuration: ${env.WORKER_LOCK_DURATION_MS}ms, StalledInterval: ${env.WORKER_STALLED_INTERVAL_MS}ms]`
    );
  });

  worker.on('completed', (job) => {
    logger.info(`BullMQ Job ${job.id} completed successfully`);
  });

  worker.on('failed', (job, err) => {
    logger.error(`BullMQ Job ${job?.id} failed: ${err.message}`);
  });

  worker.on('stalled', (jobId) => {
    logger.warn(
      `BullMQ Job ${jobId} stalled (worker lock expired or process was unresponsive). BullMQ will recover and re-attempt.`
    );
  });

  worker.on('error', (err) => {
    logger.error('BullMQ Worker encountered an error:', { message: err.message });
  });

  return worker;
}

export function startJobWorker(concurrency?: number): Worker<JobQueueData> {
  if (!workerInstance) {
    workerInstance = createJobWorker(concurrency);
  }
  return workerInstance;
}

export async function stopJobWorker(): Promise<void> {
  if (workerInstance) {
    try {
      logger.info('Stopping BullMQ Job Worker...');
      await workerInstance.close();
      workerInstance = null;
      logger.info('BullMQ Job Worker stopped cleanly.');
    } catch (err) {
      logger.error('Error stopping BullMQ Job Worker:', err);
    }
  }
}
