import { Job, JobPriority, JobStatus, LogLevel, Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import { CreateJobInput, GetJobsQuery } from '../validators/job.validator';
import { jobProducer } from '../queues/job.producer';
import { jobQueue } from '../queues/job.queue';
import { logger } from '../utils/logger';

export interface PaginatedJobsResult {
  jobs: Job[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface JobStats {
  total: number;
  pending: number;
  queued: number;
  processing: number;
  completed: number;
  failed: number;
  retrying: number;
  cancelled: number;
}

/**
 * Deterministic JSON stringifier to compare payload equivalence regardless of object key order
 */
function stableStringify(obj: unknown): string {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(stableStringify).join(',') + ']';
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  return (
    '{' +
    keys
      .map((k) => JSON.stringify(k) + ':' + stableStringify((obj as Record<string, unknown>)[k]))
      .join(',') +
    '}'
  );
}

function arePayloadsEquivalent(existingJob: Job, input: CreateJobInput): boolean {
  if (existingJob.name !== input.name) return false;
  if (input.priority && existingJob.priority !== input.priority) return false;
  if (input.maxAttempts && existingJob.maxAttempts !== input.maxAttempts) return false;

  const existingPayloadStr = stableStringify(existingJob.payload ?? {});
  const newPayloadStr = stableStringify(input.payload ?? {});

  return existingPayloadStr === newPayloadStr;
}

export class JobService {
  /**
   * Create a new background job in PostgreSQL and enqueue it in BullMQ.
   * Supports database-backed idempotency with composite unique constraint (userId + idempotencyKey).
   */
  async createJob(userId: string, input: CreateJobInput): Promise<Job> {
    // 1. Idempotency Check: If key is supplied, inspect database for existing job
    if (input.idempotencyKey) {
      const existingJob = await prisma.job.findUnique({
        where: {
          userId_idempotencyKey: {
            userId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });

      if (existingJob) {
        if (arePayloadsEquivalent(existingJob, input)) {
          logger.info(
            `Idempotent replay detected for user '${userId}' with key '${input.idempotencyKey}'. Returning existing job ${existingJob.id}.`
          );
          return existingJob;
        } else {
          logger.warn(
            `Idempotency conflict for user '${userId}' with key '${input.idempotencyKey}': differing payload submitted.`
          );
          throw new ConflictError(
            `A job with idempotency key '${input.idempotencyKey}' already exists with different parameters.`
          );
        }
      }
    }

    // 2. Atomically create job in PostgreSQL with status PENDING
    let createdJob: Job;
    try {
      createdJob = await prisma.$transaction(async (tx) => {
        const created = await tx.job.create({
          data: {
            userId,
            name: input.name,
            payload: input.payload as Prisma.InputJsonValue,
            priority: input.priority || JobPriority.NORMAL,
            maxAttempts: input.maxAttempts ?? 3,
            scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
            idempotencyKey: input.idempotencyKey || null,
            status: JobStatus.PENDING,
          },
        });

        // Log initial creation lifecycle event
        await tx.executionLog.create({
          data: {
            jobId: created.id,
            level: LogLevel.INFO,
            message: `Job created with initial status ${created.status}`,
            metadata: {
              priority: created.priority,
              maxAttempts: created.maxAttempts,
              scheduledAt: created.scheduledAt,
              idempotencyKey: created.idempotencyKey,
            },
          },
        });

        return created;
      });
    } catch (err: unknown) {
      // Handle concurrent race condition collision (Prisma unique constraint P2002)
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002' &&
        input.idempotencyKey
      ) {
        logger.info(
          `Concurrent race condition caught for idempotency key '${input.idempotencyKey}'. Re-evaluating existing record.`
        );
        const winningJob = await prisma.job.findUnique({
          where: {
            userId_idempotencyKey: {
              userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
        });

        if (winningJob) {
          if (arePayloadsEquivalent(winningJob, input)) {
            return winningJob;
          } else {
            throw new ConflictError(
              `A job with idempotency key '${input.idempotencyKey}' already exists with different parameters.`
            );
          }
        }
      }
      throw err;
    }

    // 3. Asynchronously enqueue job to BullMQ
    // If Redis enqueue succeeds, database status updates to QUEUED.
    // If Redis enqueue fails, job remains safely in PENDING state.
    await jobProducer.enqueueJob(createdJob);

    // 4. Return current job state
    const currentJob = await prisma.job.findUnique({
      where: { id: createdJob.id },
    });

    return currentJob || createdJob;
  }

  /**
   * Cancel an eligible job (status PENDING, QUEUED, or RETRYING).
   * Atomically updates status to CANCELLED and removes it from BullMQ.
   */
  async cancelJob(userId: string, jobId: string): Promise<Job> {
    const existingJob = await prisma.job.findUnique({
      where: { id: jobId },
    });

    if (!existingJob) {
      throw new NotFoundError(`Job with ID '${jobId}' was not found.`);
    }

    if (existingJob.userId !== userId) {
      throw new ForbiddenError('You do not have permission to access this job.');
    }

    // Idempotent cancellation: if already CANCELLED, return immediately
    if (existingJob.status === JobStatus.CANCELLED) {
      return existingJob;
    }

    // Reject cancellation for active or completed states
    if (existingJob.status === JobStatus.PROCESSING) {
      throw new BadRequestError('Cannot cancel a job that is currently being processed.');
    }

    if (existingJob.status === JobStatus.COMPLETED || existingJob.status === JobStatus.FAILED) {
      throw new BadRequestError(
        `Cannot cancel a job with terminal status '${existingJob.status}'.`
      );
    }

    // Atomic conditional update to guard against race conditions with worker pickup
    const updateResult = await prisma.job.updateMany({
      where: {
        id: jobId,
        userId,
        status: { in: [JobStatus.PENDING, JobStatus.QUEUED, JobStatus.RETRYING] },
      },
      data: {
        status: JobStatus.CANCELLED,
      },
    });

    if (updateResult.count === 0) {
      // Re-inspect state to diagnose race condition
      const freshJob = await prisma.job.findUnique({ where: { id: jobId } });
      if (freshJob?.status === JobStatus.PROCESSING) {
        throw new BadRequestError('Cannot cancel a job that is currently being processed.');
      }
      if (freshJob?.status === JobStatus.CANCELLED) {
        return freshJob;
      }
      throw new BadRequestError(
        `Cannot cancel job with current status '${freshJob?.status}'.`
      );
    }

    // Record audit log for cancellation
    await prisma.executionLog.create({
      data: {
        jobId,
        level: LogLevel.WARN,
        message: `Job cancelled by user before execution started (previous status: ${existingJob.status})`,
        metadata: {
          previousStatus: existingJob.status,
          cancelledAt: new Date().toISOString(),
        },
      },
    });

    // Remove from BullMQ queue if present
    try {
      const bullJob = await jobQueue.getJob(jobId);
      if (bullJob) {
        await bullJob.remove();
        logger.info(`Removed cancelled job ${jobId} from BullMQ queue.`);
      }
    } catch (queueErr) {
      logger.warn(`Could not remove cancelled job ${jobId} from BullMQ:`, queueErr);
    }

    const cancelledJob = await prisma.job.findUnique({
      where: { id: jobId },
    });

    return cancelledJob || { ...existingJob, status: JobStatus.CANCELLED };
  }

  /**
   * List jobs with user scoping, filtering, and pagination
   */
  async listJobs(userId: string, query: GetJobsQuery): Promise<PaginatedJobsResult> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    const searchTerm = query.search?.trim();

    const where: Prisma.JobWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(searchTerm
        ? {
            OR: [
              { name: { contains: searchTerm, mode: 'insensitive' } },
              { id: { equals: searchTerm } },
            ],
          }
        : {}),
    };

    const [jobs, total] = await Promise.all([
      prisma.job.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.job.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      jobs,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  /**
   * Retrieve a specific job by ID, ensuring user ownership
   */
  async getJobById(userId: string, jobId: string): Promise<Job> {
    const job = await prisma.job.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new NotFoundError(`Job with ID '${jobId}' was not found.`);
    }

    if (job.userId !== userId) {
      throw new ForbiddenError('You do not have permission to access this job.');
    }

    return job;
  }

  /**
   * Retrieve execution logs for a job after validating ownership
   */
  async getJobLogs(userId: string, jobId: string) {
    // Validates job exists and user owns it
    await this.getJobById(userId, jobId);

    const logs = await prisma.executionLog.findMany({
      where: { jobId },
      orderBy: { createdAt: 'asc' },
    });

    return logs;
  }

  /**
   * Request retry for an eligible failed job.
   * Resets status to PENDING and re-enqueues into BullMQ.
   */
  async retryJob(userId: string, jobId: string): Promise<Job> {
    const job = await this.getJobById(userId, jobId);

    // Only failed jobs are eligible for retry
    if (job.status !== JobStatus.FAILED) {
      throw new BadRequestError(
        `Job cannot be retried. Only jobs with status '${JobStatus.FAILED}' are eligible for retry (Current status: '${job.status}').`
      );
    }

    const retriedJob = await prisma.$transaction(async (tx) => {
      const updatedJob = await tx.job.update({
        where: { id: jobId },
        data: {
          status: JobStatus.PENDING,
          failedAt: null,
          startedAt: null,
          completedAt: null,
          attempts: 0, // Reset attempt count for manual retry
        },
      });

      await tx.executionLog.create({
        data: {
          jobId: job.id,
          level: LogLevel.INFO,
          message: `Job retry requested. Status reset from ${job.status} to ${JobStatus.PENDING} for re-queuing.`,
          metadata: {
            previousStatus: job.status,
            previousAttempts: job.attempts,
          },
        },
      });

      return updatedJob;
    });

    // Re-enqueue to BullMQ queue
    await jobProducer.enqueueJob(retriedJob);

    const freshJob = await prisma.job.findUnique({
      where: { id: jobId },
    });

    return freshJob || retriedJob;
  }

  /**
   * Aggregate job statistics grouped by status for user dashboard
   */
  async getJobStats(userId: string): Promise<JobStats> {
    const counts = await prisma.job.groupBy({
      by: ['status'],
      where: { userId },
      _count: { status: true },
    });

    const stats: JobStats = {
      total: 0,
      pending: 0,
      queued: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      retrying: 0,
      cancelled: 0,
    };

    for (const row of counts) {
      const count = row._count.status;
      stats.total += count;
      switch (row.status) {
        case JobStatus.PENDING:
          stats.pending = count;
          break;
        case JobStatus.QUEUED:
          stats.queued = count;
          break;
        case JobStatus.PROCESSING:
          stats.processing = count;
          break;
        case JobStatus.COMPLETED:
          stats.completed = count;
          break;
        case JobStatus.FAILED:
          stats.failed = count;
          break;
        case JobStatus.RETRYING:
          stats.retrying = count;
          break;
        case JobStatus.CANCELLED:
          stats.cancelled = count;
          break;
      }
    }

    return stats;
  }

  /**
   * Permanently delete a job in a terminal state (COMPLETED, FAILED, CANCELLED) along with its logs.
   */
  async deleteJob(userId: string, jobId: string): Promise<{ id: string }> {
    const job = await this.getJobById(userId, jobId);

    const terminalStatuses: JobStatus[] = [
      JobStatus.COMPLETED,
      JobStatus.FAILED,
      JobStatus.CANCELLED,
    ];

    if (!terminalStatuses.includes(job.status)) {
      throw new BadRequestError(
        `Cannot delete an active job with status '${job.status}'. Cancel the job or wait for completion first.`
      );
    }

    // Best-effort removal from BullMQ history
    try {
      const bullJob = await jobQueue.getJob(jobId);
      if (bullJob) {
        await bullJob.remove();
      }
    } catch (queueErr) {
      logger.warn(`Could not remove deleted job ${jobId} from BullMQ:`, queueErr);
    }

    await prisma.job.delete({
      where: { id: jobId },
    });

    logger.info(`Job ${jobId} permanently deleted by user ${userId}`);
    return { id: jobId };
  }
}

export const jobService = new JobService();
