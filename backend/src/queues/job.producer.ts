import { Job as PrismaJob, JobStatus, LogLevel } from '@prisma/client';
import { jobQueue } from './job.queue';
import { mapPriorityToBullMQ, JobQueueData } from '../config/queue';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface EnqueueResult {
  success: boolean;
  bullJobId?: string;
  error?: string;
}

export class JobProducer {
  /**
   * Enqueue a database job into BullMQ with automatic retries, exponential backoff, and optional delay.
   * If Redis enqueue succeeds, updates status to QUEUED and logs event.
   * If Redis enqueue fails, preserves job in PENDING and logs the enqueue failure.
   */
  async enqueueJob(job: PrismaJob): Promise<EnqueueResult> {
    const queueData: JobQueueData = {
      jobId: job.id,
      userId: job.userId,
      name: job.name,
      payload: job.payload,
      priority: job.priority,
      maxAttempts: job.maxAttempts,
    };

    const priorityValue = mapPriorityToBullMQ(job.priority);

    // Calculate delay if job was scheduled for the future
    let delay: number | undefined;
    if (job.scheduledAt) {
      const scheduledTime = new Date(job.scheduledAt).getTime();
      const now = Date.now();
      if (scheduledTime > now) {
        delay = scheduledTime - now;
      } else {
        // Policy: Past timestamps execute immediately (delay = 0)
        delay = 0;
      }
    }

    try {
      // Use database job.id as BullMQ jobId to guarantee idempotency and avoid duplicate submissions
      const bullJob = await jobQueue.add(job.name, queueData, {
        jobId: job.id,
        priority: priorityValue,
        delay,
        attempts: job.maxAttempts,
        backoff: {
          type: 'exponential',
          delay: env.QUEUE_RETRY_BASE_DELAY_MS,
        },
      });

      // On successful enqueue, transition database status from PENDING to QUEUED
      await prisma.$transaction(async (tx) => {
        await tx.job.update({
          where: { id: job.id },
          data: { status: JobStatus.QUEUED },
        });

        await tx.executionLog.create({
          data: {
            jobId: job.id,
            level: LogLevel.INFO,
            message: `Job enqueued into Redis BullMQ (Queue: ${jobQueue.name}, Priority: ${job.priority} [weight ${priorityValue}], MaxAttempts: ${job.maxAttempts}, Backoff: ${env.QUEUE_RETRY_BASE_DELAY_MS}ms)${delay ? `, delayed by ${delay}ms` : ''}`,
            metadata: {
              bullJobId: bullJob.id,
              queue: jobQueue.name,
              priority: job.priority,
              delayMs: delay,
              maxAttempts: job.maxAttempts,
              baseBackoffMs: env.QUEUE_RETRY_BASE_DELAY_MS,
            },
          },
        });
      });

      logger.info(
        `Job ${job.id} ('${job.name}') successfully enqueued to BullMQ [Priority: ${job.priority}, MaxAttempts: ${job.maxAttempts}]`
      );
      return { success: true, bullJobId: bullJob.id };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown Redis queue error';
      logger.error(`Failed to enqueue job ${job.id} into Redis:`, { error: errorMessage });

      // Record enqueue failure log in PostgreSQL while safely leaving job in PENDING state
      try {
        await prisma.executionLog.create({
          data: {
            jobId: job.id,
            level: LogLevel.ERROR,
            message: `Failed to enqueue job into Redis: ${errorMessage}`,
            metadata: { error: errorMessage },
          },
        });
      } catch (logErr) {
        logger.error(`Failed to write enqueue failure log for job ${job.id}:`, logErr);
      }

      return { success: false, error: errorMessage };
    }
  }
}

export const jobProducer = new JobProducer();
