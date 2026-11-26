import { Job, JobStatus, LogLevel, Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import { CreateJobInput, GetJobsQuery } from '../validators/job.validator';

export interface PaginatedJobsResult {
  jobs: Job[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class JobService {
  /**
   * Create a new background job and log the initial creation event in a transaction
   */
  async createJob(userId: string, input: CreateJobInput): Promise<Job> {
    return prisma.$transaction(async (tx) => {
      const job = await tx.job.create({
        data: {
          userId,
          name: input.name,
          payload: input.payload as Prisma.InputJsonValue,
          priority: input.priority,
          maxAttempts: input.maxAttempts,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          idempotencyKey: input.idempotencyKey || null,
          status: JobStatus.PENDING,
        },
      });

      // Log initial creation lifecycle event
      await tx.executionLog.create({
        data: {
          jobId: job.id,
          level: LogLevel.INFO,
          message: `Job created with initial status ${job.status}`,
          metadata: {
            priority: job.priority,
            maxAttempts: job.maxAttempts,
            scheduledAt: job.scheduledAt,
          },
        },
      });

      return job;
    });
  }

  /**
   * List jobs with user scoping, filtering, and pagination
   */
  async listJobs(userId: string, query: GetJobsQuery): Promise<PaginatedJobsResult> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    const where: Prisma.JobWhereInput = {
      userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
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
   * Resets status to PENDING/RETRYING so it is ready for re-queuing.
   */
  async retryJob(userId: string, jobId: string): Promise<Job> {
    const job = await this.getJobById(userId, jobId);

    // Only failed jobs are eligible for retry
    if (job.status !== JobStatus.FAILED) {
      throw new BadRequestError(
        `Job cannot be retried. Only jobs with status '${JobStatus.FAILED}' are eligible for retry (Current status: '${job.status}').`
      );
    }

    return prisma.$transaction(async (tx) => {
      const updatedJob = await tx.job.update({
        where: { id: jobId },
        data: {
          status: JobStatus.PENDING,
          failedAt: null,
          startedAt: null,
          completedAt: null,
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
  }
}

export const jobService = new JobService();
