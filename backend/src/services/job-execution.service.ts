import { Job as PrismaJob, JobStatus, LogLevel, Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export class JobExecutionService {
  /**
   * Transition job to PROCESSING, record start timestamp, and increment attempt count.
   * If job was cancelled before execution, returns null so the processor can safely abort.
   */
  async markJobProcessing(jobId: string): Promise<PrismaJob | null> {
    const existingJob = await prisma.job.findUnique({
      where: { id: jobId },
    });

    if (!existingJob) {
      logger.warn(`Job ${jobId} does not exist in database (possibly deleted). Skipping processing.`);
      return null;
    }

    // If job was cancelled prior to pickup, abort processing
    if (existingJob.status === JobStatus.CANCELLED) {
      logger.info(`Job ${jobId} was cancelled prior to execution. Skipping processing.`);
      return null;
    }

    const updatedJob = await prisma.$transaction(async (tx) => {
      const job = await tx.job.update({
        where: { id: jobId },
        data: {
          status: JobStatus.PROCESSING,
          startedAt: new Date(),
          attempts: { increment: 1 },
        },
      });

      const isRetry = job.attempts > 1;
      const message = isRetry
        ? `Job retry execution started (attempt ${job.attempts}/${job.maxAttempts})`
        : `Job processing started (attempt ${job.attempts}/${job.maxAttempts})`;

      await tx.executionLog.create({
        data: {
          jobId: job.id,
          level: LogLevel.INFO,
          message,
          metadata: {
            attempt: job.attempts,
            maxAttempts: job.maxAttempts,
            startedAt: job.startedAt,
            isRetry,
          },
        },
      });

      return job;
    });

    logger.info(`Job ${jobId} transitioned to PROCESSING [Attempt: ${updatedJob.attempts}/${updatedJob.maxAttempts}]`);
    return updatedJob;
  }

  /**
   * Transition job to COMPLETED, record completion timestamp, and store execution result
   */
  async markJobCompleted(jobId: string, result: unknown, durationMs: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.job.update({
        where: { id: jobId },
        data: {
          status: JobStatus.COMPLETED,
          completedAt: new Date(),
        },
      });

      await tx.executionLog.create({
        data: {
          jobId,
          level: LogLevel.INFO,
          message: `Job completed successfully in ${durationMs}ms`,
          metadata: {
            result: result as Prisma.InputJsonValue,
            durationMs,
            completedAt: new Date().toISOString(),
          },
        },
      });
    });

    logger.info(`Job ${jobId} transitioned to COMPLETED [Duration: ${durationMs}ms]`);
  }

  /**
   * Transition job to RETRYING (if attempts < maxAttempts) with exponential backoff,
   * or to FAILED (if all attempts are exhausted).
   */
  async markJobFailed(jobId: string, error: Error, durationMs: number): Promise<PrismaJob | null> {
    const currentJob = await prisma.job.findUnique({
      where: { id: jobId },
    });

    if (!currentJob) {
      return null;
    }

    const hasRemainingAttempts = currentJob.attempts < currentJob.maxAttempts;

    if (hasRemainingAttempts) {
      // Calculate exponential backoff delay: baseDelay * 2^(attempts - 1)
      const backoffDelayMs = Math.min(
        env.QUEUE_RETRY_BASE_DELAY_MS * Math.pow(2, currentJob.attempts - 1),
        env.QUEUE_RETRY_MAX_DELAY_MS
      );

      const nextAttempt = currentJob.attempts + 1;

      const updatedJob = await prisma.$transaction(async (tx) => {
        const job = await tx.job.update({
          where: { id: jobId },
          data: {
            status: JobStatus.RETRYING,
          },
        });

        await tx.executionLog.create({
          data: {
            jobId,
            level: LogLevel.WARN,
            message: `Attempt ${currentJob.attempts}/${currentJob.maxAttempts} failed: ${error.message}. Retry ${nextAttempt}/${currentJob.maxAttempts} scheduled with exponential backoff (${backoffDelayMs}ms delay).`,
            metadata: {
              attempt: currentJob.attempts,
              maxAttempts: currentJob.maxAttempts,
              nextAttempt,
              backoffDelayMs,
              error: error.message,
              durationMs,
            },
          },
        });

        return job;
      });

      logger.warn(
        `Job ${jobId} failed attempt ${currentJob.attempts}/${currentJob.maxAttempts}. Status set to RETRYING with ${backoffDelayMs}ms backoff.`
      );
      return updatedJob;
    } else {
      // Terminal failure: all attempts exhausted
      const updatedJob = await prisma.$transaction(async (tx) => {
        const job = await tx.job.update({
          where: { id: jobId },
          data: {
            status: JobStatus.FAILED,
            failedAt: new Date(),
          },
        });

        await tx.executionLog.create({
          data: {
            jobId,
            level: LogLevel.ERROR,
            message: `Job execution failed permanently after exhausting all ${currentJob.maxAttempts} attempts: ${error.message}`,
            metadata: {
              attempt: currentJob.attempts,
              maxAttempts: currentJob.maxAttempts,
              error: error.message,
              stack: error.stack,
              durationMs,
              failedAt: job.failedAt,
            },
          },
        });

        return job;
      });

      logger.error(
        `Job ${jobId} permanently FAILED after ${currentJob.attempts}/${currentJob.maxAttempts} attempts [Duration: ${durationMs}ms]`
      );
      return updatedJob;
    }
  }
}

export const jobExecutionService = new JobExecutionService();
