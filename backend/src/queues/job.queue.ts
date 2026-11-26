import { Queue } from 'bullmq';
import { QUEUE_NAMES, bullRedisConnection, JobQueueData } from '../config/queue';
import { logger } from '../utils/logger';

declare global {
  // eslint-disable-next-line no-var
  var devflowJobQueue: Queue<JobQueueData> | undefined;
}

export function getJobQueue(): Queue<JobQueueData> {
  if (!globalThis.devflowJobQueue) {
    globalThis.devflowJobQueue = new Queue<JobQueueData>(QUEUE_NAMES.JOBS, {
      connection: bullRedisConnection,
      defaultJobOptions: {
        removeOnComplete: {
          age: 86400, // Keep completed jobs in Redis for 24h
          count: 1000,
        },
        removeOnFail: {
          age: 604800, // Keep failed jobs in Redis for 7 days
          count: 5000,
        },
      },
    });

    globalThis.devflowJobQueue.on('error', (err) => {
      logger.error('BullMQ Job Queue error:', { message: err.message });
    });

    logger.info(`Initialized BullMQ Queue: '${QUEUE_NAMES.JOBS}'`);
  }

  return globalThis.devflowJobQueue;
}

export const jobQueue = getJobQueue();

export async function closeJobQueue(): Promise<void> {
  if (globalThis.devflowJobQueue) {
    try {
      await globalThis.devflowJobQueue.close();
      globalThis.devflowJobQueue = undefined;
      logger.info(`Closed BullMQ Queue: '${QUEUE_NAMES.JOBS}'`);
    } catch (err) {
      logger.error('Error closing BullMQ Job Queue:', err);
    }
  }
}
