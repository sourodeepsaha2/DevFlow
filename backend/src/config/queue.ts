import { ConnectionOptions } from 'bullmq';
import { JobPriority } from '@prisma/client';
import { env } from './env';

export const QUEUE_NAMES = {
  JOBS: env.QUEUE_NAME || 'devflow-jobs',
} as const;

/**
 * BullMQ dedicated Redis connection options.
 * CRITICAL: maxRetriesPerRequest must be null as required by BullMQ to support blocking commands.
 */
export const bullRedisConnection: ConnectionOptions = env.REDIS_URL
  ? {
      url: env.REDIS_URL,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      tls: env.REDIS_URL.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
    }
  : {
      host: env.REDIS_HOST,
      port: env.REDIS_PORT,
      password: env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    };

/**
 * Priority Mapping:
 * In BullMQ, lower numeric value represents higher priority:
 * CRITICAL = 1 (highest)
 * HIGH = 2
 * NORMAL = 3
 * LOW = 4 (lowest)
 *
 * NOTE: Priority scheduling determines the dequeue order of waiting jobs.
 * It does not preempt jobs that are currently running.
 */
export const PRIORITY_MAP: Record<JobPriority, number> = {
  [JobPriority.CRITICAL]: 1,
  [JobPriority.HIGH]: 2,
  [JobPriority.NORMAL]: 3,
  [JobPriority.LOW]: 4,
};

export function mapPriorityToBullMQ(priority: JobPriority): number {
  return PRIORITY_MAP[priority] ?? 3;
}

/**
 * Structure of job payload stored inside BullMQ Redis queue
 */
export interface JobQueueData {
  jobId: string; // Database Job UUID
  userId: string;
  name: string;
  payload: any;
  priority: JobPriority;
  maxAttempts: number;
}
