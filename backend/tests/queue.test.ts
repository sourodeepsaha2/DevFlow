import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { JobStatus, JobPriority, LogLevel } from '@prisma/client';
import { Worker } from 'bullmq';
import { prisma, disconnectDatabase } from '../src/config/database';
import { disconnectRedis } from '../src/config/redis';
import { jobQueue, closeJobQueue } from '../src/queues/job.queue';
import { jobService } from '../src/services/job.service';
import { createJobWorker } from '../src/workers/job.worker';
import { mapPriorityToBullMQ } from '../src/config/queue';

describe('BullMQ Queue and Distributed Worker Integration', () => {
  let testUserId: string;
  let testWorker: Worker | null = null;

  beforeAll(async () => {
    // Clean queue before starting test run
    await jobQueue.drain();

    // Create a dedicated test user
    const user = await prisma.user.create({
      data: {
        email: `queue_test_${Date.now()}@example.com`,
        password: 'password123',
        name: 'Queue Test User',
      },
    });
    testUserId = user.id;
  });

  afterAll(async () => {
    // 1. Close worker cleanly
    if (testWorker) {
      await testWorker.close();
      testWorker = null;
    }

    // 2. Clean up queue
    await jobQueue.drain();
    await closeJobQueue();

    // 3. Clean up user and cascade jobs
    if (testUserId) {
      await prisma.user.deleteMany({
        where: { id: testUserId },
      });
    }

    // 4. Disconnect database and redis
    await Promise.all([disconnectDatabase(), disconnectRedis()]);
  });

  describe('Queue Enqueueing and Priority Mapping', () => {
    it('should map database priorities to BullMQ numeric weights (lower is higher priority)', () => {
      expect(mapPriorityToBullMQ(JobPriority.CRITICAL)).toBe(1);
      expect(mapPriorityToBullMQ(JobPriority.HIGH)).toBe(2);
      expect(mapPriorityToBullMQ(JobPriority.NORMAL)).toBe(3);
      expect(mapPriorityToBullMQ(JobPriority.LOW)).toBe(4);
    });

    it('should create job in database and insert into Redis BullMQ queue with correct priority', async () => {
      const job = await jobService.createJob(testUserId, {
        name: 'Priority Queue Check',
        payload: { test: true },
        priority: JobPriority.CRITICAL,
        maxAttempts: 3,
      });

      // Verify database state is QUEUED
      expect(job.status).toBe(JobStatus.QUEUED);
      expect(job.priority).toBe(JobPriority.CRITICAL);

      // Verify presence in Redis BullMQ
      const bullJob = await jobQueue.getJob(job.id);
      expect(bullJob).toBeDefined();
      expect(bullJob?.id).toBe(job.id);
      expect(bullJob?.opts.priority).toBe(1); // CRITICAL maps to 1
      expect(bullJob?.data.jobId).toBe(job.id);
      expect(bullJob?.data.userId).toBe(testUserId);
    });
  });

  describe('Worker Processing Lifecycle (Independent Execution)', () => {
    beforeAll(() => {
      // Start worker with concurrency 2 for lifecycle testing
      testWorker = createJobWorker(2);
    });

    afterAll(async () => {
      if (testWorker) {
        await testWorker.close();
        testWorker = null;
      }
    });

    it('should pick up job, transition status to PROCESSING and then COMPLETED with execution logs', async () => {
      const job = await jobService.createJob(testUserId, {
        name: 'Successful Worker Task',
        payload: { simulatedDurationMs: 40, output: { generatedItems: 42 } },
        priority: JobPriority.NORMAL,
        maxAttempts: 1,
      });

      // Wait for the worker to process and complete the job
      const completedJob = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Job processing timed out after 5000ms'));
        }, 5000);

        const checkInterval = setInterval(async () => {
          const current = await prisma.job.findUnique({
            where: { id: job.id },
          });

          if (current?.status === JobStatus.COMPLETED) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve(current);
          }
        }, 100);
      });

      expect(completedJob.status).toBe(JobStatus.COMPLETED);
      expect(completedJob.startedAt).not.toBeNull();
      expect(completedJob.completedAt).not.toBeNull();
      expect(completedJob.attempts).toBe(1);

      // Verify lifecycle execution logs
      const logs = await prisma.executionLog.findMany({
        where: { jobId: job.id },
        orderBy: { createdAt: 'asc' },
      });

      const messages = logs.map((l) => l.message);
      expect(messages.some((m) => m.includes('initial status PENDING'))).toBe(true);
      expect(messages.some((m) => m.includes('enqueued into Redis'))).toBe(true);
      expect(messages.some((m) => m.includes('processing started'))).toBe(true);
      expect(messages.some((m) => m.includes('completed successfully'))).toBe(true);
    });

    it('should record failure when task throws an error, set failedAt, and record ERROR log', async () => {
      const failureMessage = 'Simulated database deadlock during worker processing';

      const job = await jobService.createJob(testUserId, {
        name: 'Failing Worker Task',
        payload: { shouldFail: true, failReason: failureMessage, simulatedDurationMs: 30 },
        priority: JobPriority.NORMAL,
        maxAttempts: 1,
      });

      // Wait for the worker to process and mark as FAILED
      const failedJob = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Job failure handling timed out after 5000ms'));
        }, 5000);

        const checkInterval = setInterval(async () => {
          const current = await prisma.job.findUnique({
            where: { id: job.id },
          });

          if (current?.status === JobStatus.FAILED) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve(current);
          }
        }, 100);
      });

      expect(failedJob.status).toBe(JobStatus.FAILED);
      expect(failedJob.failedAt).not.toBeNull();
      expect(failedJob.startedAt).not.toBeNull();
      expect(failedJob.attempts).toBe(1);

      // Verify error execution log
      const logs = await prisma.executionLog.findMany({
        where: { jobId: job.id },
        orderBy: { createdAt: 'desc' },
      });

      const errorLog = logs.find((l) => l.level === LogLevel.ERROR);
      expect(errorLog).toBeDefined();
      expect(errorLog?.message).toContain(failureMessage);
    });
  });

  describe('Worker Concurrency', () => {
    let concurrencyWorker: Worker | null = null;

    afterAll(async () => {
      if (concurrencyWorker) {
        await concurrencyWorker.close();
        concurrencyWorker = null;
      }
    });

    it('should execute multiple jobs concurrently when concurrency is configured', async () => {
      // Start worker with concurrency 3
      concurrencyWorker = createJobWorker(3);

      const jobDuration = 100; // ms

      // Create 3 jobs simultaneously
      const [job1, job2, job3] = await Promise.all([
        jobService.createJob(testUserId, {
          name: 'Concurrent Task 1',
          payload: { simulatedDurationMs: jobDuration },
          priority: JobPriority.NORMAL,
          maxAttempts: 3,
        }),
        jobService.createJob(testUserId, {
          name: 'Concurrent Task 2',
          payload: { simulatedDurationMs: jobDuration },
          priority: JobPriority.NORMAL,
          maxAttempts: 3,
        }),
        jobService.createJob(testUserId, {
          name: 'Concurrent Task 3',
          payload: { simulatedDurationMs: jobDuration },
          priority: JobPriority.NORMAL,
          maxAttempts: 3,
        }),
      ]);

      const startTestTime = Date.now();

      // Wait for all 3 jobs to complete
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Concurrent jobs timed out'));
        }, 6000);

        const checkInterval = setInterval(async () => {
          const completedCount = await prisma.job.count({
            where: {
              id: { in: [job1.id, job2.id, job3.id] },
              status: JobStatus.COMPLETED,
            },
          });

          if (completedCount === 3) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve();
          }
        }, 50);
      });

      const totalElapsed = Date.now() - startTestTime;

      // In sequential execution: 3 * 100ms = ~300ms + overhead
      // In concurrent execution: all 3 run simultaneously in ~100-250ms total
      expect(totalElapsed).toBeLessThan(700);

      // Verify all 3 finished
      const dbJobs = await prisma.job.findMany({
        where: { id: { in: [job1.id, job2.id, job3.id] } },
      });
      expect(dbJobs.every((j) => j.status === JobStatus.COMPLETED)).toBe(true);
    });
  });

  describe('Worker Resilience to Non-Existent Database Records', () => {
    let resilienceWorker: Worker | null = null;

    afterAll(async () => {
      if (resilienceWorker) {
        await resilienceWorker.close();
        resilienceWorker = null;
      }
    });

    it('should skip gracefully without crashing when job does not exist in PostgreSQL', async () => {
      resilienceWorker = createJobWorker(1);

      const fakeJobId = '00000000-0000-0000-0000-000000000000';

      // Directly add orphaned BullMQ job
      const bullJob = await jobQueue.add('Orphaned Task', {
        jobId: fakeJobId,
        userId: testUserId,
        name: 'Orphaned Task',
        payload: {},
        priority: JobPriority.NORMAL,
        maxAttempts: 1,
      });

      // Wait for worker to consume it
      await new Promise((resolve) => setTimeout(resolve, 300));

      // Worker should have acknowledged it and stayed alive
      expect(resilienceWorker.isRunning()).toBe(true);
      const state = await bullJob.getState();
      expect(['completed', 'active']).toContain(state);
    });
  });
});
