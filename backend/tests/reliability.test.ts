import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { JobStatus, JobPriority, LogLevel } from '@prisma/client';
import { Worker } from 'bullmq';
import { app } from '../src/app';
import { prisma, disconnectDatabase } from '../src/config/database';
import { disconnectRedis } from '../src/config/redis';
import { jobQueue, closeJobQueue } from '../src/queues/job.queue';
import { jobService } from '../src/services/job.service';
import { createJobWorker } from '../src/workers/job.worker';
import { reconciliationService } from '../src/services/reconciliation.service';

describe('DevFlow Day 4: Reliability, Retries & Failure Recovery', () => {
  let userToken: string;
  let userId: string;
  let testWorker: Worker | null = null;

  beforeAll(async () => {
    // Clear any leftover queue jobs
    await jobQueue.drain();

    // Create a dedicated test user
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `reliability_${Date.now()}@example.com`,
        password: 'password123',
        name: 'Reliability Test User',
      });

    userToken = res.body.data.token;
    userId = res.body.data.user.id;
  });

  afterAll(async () => {
    if (testWorker) {
      await testWorker.close();
      testWorker = null;
    }

    await jobQueue.drain();
    await closeJobQueue();

    if (userId) {
      await prisma.user.deleteMany({
        where: { id: userId },
      });
    }

    await Promise.all([disconnectDatabase(), disconnectRedis()]);
  });

  describe('1. Automatic Retries and Exponential Backoff Lifecycle', () => {
    it('should transition to RETRYING on non-terminal failure, then terminal FAILED after exhausting maxAttempts', async () => {
      // Configure worker with concurrency 1
      testWorker = createJobWorker(1);

      const job = await jobService.createJob(userId, {
        name: 'Failing Retryable Task',
        payload: {
          shouldFail: true,
          failReason: 'Temporary external API timeout',
          simulatedDurationMs: 10,
        },
        priority: JobPriority.HIGH,
        maxAttempts: 2, // 2 total attempts allowed
      });

      // 1. Wait for attempt 1 to fail and enter RETRYING state
      const retryingJob = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Job did not enter RETRYING state within 5000ms'));
        }, 5000);

        const checkInterval = setInterval(async () => {
          const current = await prisma.job.findUnique({ where: { id: job.id } });
          if (current?.status === JobStatus.RETRYING) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve(current);
          }
        }, 50);
      });

      expect(retryingJob.status).toBe(JobStatus.RETRYING);
      expect(retryingJob.attempts).toBe(1);
      expect(retryingJob.failedAt).toBeNull(); // Not terminally failed yet

      // Verify ExecutionLog records retry with exponential backoff delay
      const logsAfterAttempt1 = await prisma.executionLog.findMany({
        where: { jobId: job.id },
        orderBy: { createdAt: 'asc' },
      });

      const retryLog = logsAfterAttempt1.find((l) => l.level === LogLevel.WARN);
      expect(retryLog).toBeDefined();
      expect(retryLog?.message).toContain('Attempt 1/2 failed');
      expect(retryLog?.message).toContain('exponential backoff');

      // 2. Wait for attempt 2 (after backoff delay) to execute and terminally fail
      const failedJob = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Job did not reach terminal FAILED state within 8000ms'));
        }, 8000);

        const checkInterval = setInterval(async () => {
          const current = await prisma.job.findUnique({ where: { id: job.id } });
          if (current?.status === JobStatus.FAILED) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve(current);
          }
        }, 100);
      });

      expect(failedJob.status).toBe(JobStatus.FAILED);
      expect(failedJob.attempts).toBe(2);
      expect(failedJob.failedAt).not.toBeNull();

      // Verify all lifecycle logs: initial, processing 1, retrying, retry processing 2, terminal failure
      const finalLogs = await prisma.executionLog.findMany({
        where: { jobId: job.id },
        orderBy: { createdAt: 'asc' },
      });

      const messages = finalLogs.map((l) => l.message);
      expect(messages.some((m) => m.includes('initial status PENDING'))).toBe(true);
      expect(messages.some((m) => m.includes('Job processing started (attempt 1/2)'))).toBe(true);
      expect(messages.some((m) => m.includes('Attempt 1/2 failed'))).toBe(true);
      expect(messages.some((m) => m.includes('Job retry execution started (attempt 2/2)'))).toBe(true);
      expect(messages.some((m) => m.includes('exhausting all 2 attempts'))).toBe(true);

      // Stop worker before next test
      await testWorker.close();
      testWorker = null;
    });
  });

  describe('2. Delayed Job Scheduling', () => {
    it('should delay execution when scheduledAt is in the future, and execute immediately when in the past', async () => {
      // Schedule job 1.5 seconds in the future
      const futureTime = new Date(Date.now() + 1500).toISOString();

      const resFuture = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Scheduled Future Job',
          payload: { simulatedDurationMs: 10 },
          scheduledAt: futureTime,
        });

      expect(resFuture.status).toBe(201);
      const scheduledJobId = resFuture.body.data.id;
      expect(resFuture.body.data.status).toBe(JobStatus.QUEUED);

      // Start worker
      testWorker = createJobWorker(1);

      // Immediately verify the job is NOT yet completed or processing
      await new Promise((r) => setTimeout(r, 400));
      const midCheck = await prisma.job.findUnique({ where: { id: scheduledJobId } });
      expect(midCheck?.status).toBe(JobStatus.QUEUED);

      // Wait for delay to expire and worker to process
      const completedScheduledJob = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Scheduled job did not complete within 5000ms'));
        }, 5000);

        const checkInterval = setInterval(async () => {
          const current = await prisma.job.findUnique({ where: { id: scheduledJobId } });
          if (current?.status === JobStatus.COMPLETED) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve(current);
          }
        }, 100);
      });

      expect(completedScheduledJob.status).toBe(JobStatus.COMPLETED);

      // Past scheduledAt policy test: execute immediately
      const pastTime = new Date(Date.now() - 60000).toISOString(); // 1 minute in the past
      const resPast = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Immediate Past Scheduled Job',
          payload: { simulatedDurationMs: 10 },
          scheduledAt: pastTime,
        });

      expect(resPast.status).toBe(201);
      const pastJobId = resPast.body.data.id;

      // Verify it completes quickly
      const completedPastJob = await new Promise<any>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Past scheduled job did not complete within 3000ms'));
        }, 3000);

        const checkInterval = setInterval(async () => {
          const current = await prisma.job.findUnique({ where: { id: pastJobId } });
          if (current?.status === JobStatus.COMPLETED) {
            clearTimeout(timeout);
            clearInterval(checkInterval);
            resolve(current);
          }
        }, 100);
      });

      expect(completedPastJob.status).toBe(JobStatus.COMPLETED);

      await testWorker.close();
      testWorker = null;
    });
  });

  describe('3. Database-backed Idempotency', () => {
    it('should return identical existing job on replay with same key and equivalent payload', async () => {
      const idempotencyKey = `idemp-replay-${Date.now()}`;
      const payload = { task: 'send-invoice', invoiceId: 9941 };

      // First submission
      const res1 = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Idempotent Invoice Job',
          payload,
          priority: JobPriority.HIGH,
          idempotencyKey,
        });

      expect(res1.status).toBe(201);
      const originalJob = res1.body.data;

      // Second submission: identical key & payload (replayed request)
      const res2 = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Idempotent Invoice Job',
          payload,
          priority: JobPriority.HIGH,
          idempotencyKey,
        });

      expect(res2.status).toBe(201);
      expect(res2.body.data.id).toBe(originalJob.id);
      expect(res2.body.data.createdAt).toBe(originalJob.createdAt);

      // Verify header fallback (Idempotency-Key header)
      const res3 = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .set('Idempotency-Key', idempotencyKey)
        .send({
          name: 'Idempotent Invoice Job',
          payload,
          priority: JobPriority.HIGH,
        });

      expect(res3.status).toBe(201);
      expect(res3.body.data.id).toBe(originalJob.id);

      // Ensure exactly one record was persisted in database
      const count = await prisma.job.count({
        where: { userId, idempotencyKey },
      });
      expect(count).toBe(1);
    });

    it('should return HTTP 409 Conflict when submitting same idempotency key with conflicting parameters', async () => {
      const idempotencyKey = `idemp-conflict-${Date.now()}`;

      // Initial job creation
      const res1 = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Original Parameters Job',
          payload: { orderId: 101 },
          idempotencyKey,
        });

      expect(res1.status).toBe(201);

      // Conflict 1: Changed payload
      const resConflict = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Original Parameters Job',
          payload: { orderId: 999 }, // Differing payload
          idempotencyKey,
        });

      expect(resConflict.status).toBe(409);
      expect(resConflict.body.success).toBe(false);
      expect(resConflict.body.error.message).toContain('already exists with different parameters');
    });

    it('should handle concurrent racing requests with same idempotency key cleanly without crashing', async () => {
      const racingKey = `idemp-race-${Date.now()}`;
      const payload = { test: 'race-condition' };

      // Dispatch 3 concurrent requests simultaneously
      const [res1, res2, res3] = await Promise.all([
        request(app)
          .post('/api/jobs')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ name: 'Racing Task', payload, idempotencyKey: racingKey }),
        request(app)
          .post('/api/jobs')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ name: 'Racing Task', payload, idempotencyKey: racingKey }),
        request(app)
          .post('/api/jobs')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ name: 'Racing Task', payload, idempotencyKey: racingKey }),
      ]);

      // All 3 should return 201 with the exact same job ID
      expect(res1.status).toBe(201);
      expect(res2.status).toBe(201);
      expect(res3.status).toBe(201);

      expect(res1.body.data.id).toBe(res2.body.data.id);
      expect(res2.body.data.id).toBe(res3.body.data.id);

      const dbCount = await prisma.job.count({
        where: { userId, idempotencyKey: racingKey },
      });
      expect(dbCount).toBe(1);
    });
  });

  describe('4. Job Cancellation Lifecycle and Race Conditions', () => {
    it('should cancel an eligible queued job and remove it from BullMQ queue', async () => {
      // Create a delayed job so it remains in queue
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Job To Cancel',
          payload: { test: true },
          scheduledAt: new Date(Date.now() + 60000).toISOString(),
        });

      const jobId = res.body.data.id;
      expect(res.body.data.status).toBe(JobStatus.QUEUED);

      // Cancel the job
      const cancelRes = await request(app)
        .post(`/api/jobs/${jobId}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.success).toBe(true);
      expect(cancelRes.body.data.status).toBe(JobStatus.CANCELLED);

      // Verify database record
      const dbJob = await prisma.job.findUnique({ where: { id: jobId } });
      expect(dbJob?.status).toBe(JobStatus.CANCELLED);

      // Verify execution log
      const logs = await prisma.executionLog.findMany({
        where: { jobId },
        orderBy: { createdAt: 'asc' },
      });
      const cancelLog = logs.find((l) => l.level === LogLevel.WARN);
      expect(cancelLog).toBeDefined();
      expect(cancelLog?.message).toContain('cancelled by user before execution started');

      // Verify idempotency of cancellation
      const cancelRepeatRes = await request(app)
        .post(`/api/jobs/${jobId}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(cancelRepeatRes.status).toBe(200);
      expect(cancelRepeatRes.body.data.status).toBe(JobStatus.CANCELLED);
    });

    it('should reject cancellation for completed jobs with 400 Bad Request', async () => {
      // Create and execute a job to completion
      const job = await jobService.createJob(userId, {
        name: 'Quick Completed Task',
        payload: { simulatedDurationMs: 10 },
      });

      testWorker = createJobWorker(1);

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Job completion timed out')), 4000);
        const check = setInterval(async () => {
          const current = await prisma.job.findUnique({ where: { id: job.id } });
          if (current?.status === JobStatus.COMPLETED) {
            clearTimeout(timeout);
            clearInterval(check);
            resolve();
          }
        }, 50);
      });

      await testWorker.close();
      testWorker = null;

      // Attempt to cancel the completed job
      const cancelRes = await request(app)
        .post(`/api/jobs/${job.id}/cancel`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(cancelRes.status).toBe(400);
      expect(cancelRes.body.success).toBe(false);
      expect(cancelRes.body.error.message).toContain("Cannot cancel a job with terminal status 'COMPLETED'");
    });
  });

  describe('5. Orphaned Job Recovery and Stalled Reconciliation', () => {
    it('should detect un-enqueued orphaned jobs in PostgreSQL and re-enqueue them cleanly', async () => {
      // Directly insert an orphaned job in PENDING status without adding to Redis
      const orphanedJob = await prisma.job.create({
        data: {
          userId,
          name: 'Simulated Crash Orphaned Task',
          payload: { action: 'recover-me' },
          priority: JobPriority.NORMAL,
          status: JobStatus.PENDING,
          maxAttempts: 3,
        },
      });

      // Verify it is not in Redis BullMQ
      const bullBefore = await jobQueue.getJob(orphanedJob.id);
      expect(bullBefore).toBeUndefined();

      // Run reconciliation service
      const recoveredCount = await reconciliationService.reconcileOrphanedJobs();
      expect(recoveredCount).toBeGreaterThanOrEqual(1);

      // Verify job was transitioned to QUEUED in PostgreSQL
      const dbJob = await prisma.job.findUnique({ where: { id: orphanedJob.id } });
      expect(dbJob?.status).toBe(JobStatus.QUEUED);

      // Verify job now exists in BullMQ
      const bullAfter = await jobQueue.getJob(orphanedJob.id);
      expect(bullAfter).toBeDefined();
      expect(bullAfter?.id).toBe(orphanedJob.id);

      // Verify audit log
      const logs = await prisma.executionLog.findMany({
        where: { jobId: orphanedJob.id },
      });
      const recoveryLog = logs.find((l) => l.message.includes('Orphaned job detected'));
      expect(recoveryLog).toBeDefined();
    });
  });
});
