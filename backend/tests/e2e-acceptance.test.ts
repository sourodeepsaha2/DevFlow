import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { prisma, disconnectDatabase } from '../src/config/database';
import { disconnectRedis } from '../src/config/redis';
import { jobQueue, closeJobQueue } from '../src/queues/job.queue';
import { createJobWorker } from '../src/workers/job.worker';
import { heartbeatService } from '../src/services/heartbeat.service';
import { JobStatus, JobPriority } from '@prisma/client';
import { Worker } from 'bullmq';

describe('DevFlow Day 5: End-to-End Acceptance Criteria Verification', () => {
  let userToken: string;
  let userId: string;
  let worker: Worker | null = null;
  const userEmail = `e2e_${Date.now()}@devflow.local`;
  const userPassword = 'Password123!';

  beforeAll(async () => {
    await jobQueue.drain();
  });

  afterAll(async () => {
    if (worker) {
      await heartbeatService.stopWorkerHeartbeat();
      await worker.close();
      worker = null;
    }

    await jobQueue.drain();
    await closeJobQueue();

    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }

    await Promise.all([disconnectDatabase(), disconnectRedis()]);
  });

  it('Criteria 1 & 2: User can register and log in to obtain JWT', async () => {
    // 1. User registers
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        email: userEmail,
        password: userPassword,
        name: 'E2E Acceptance Tester',
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.user.email).toBe(userEmail);
    userId = regRes.body.data.user.id;

    // 2. User logs in
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: userEmail,
        password: userPassword,
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data).toHaveProperty('token');
    userToken = loginRes.body.data.token;
  });

  it('Criteria 3 & 15: Dashboard telemetry and worker monitoring endpoints return real data', async () => {
    // Start worker and register heartbeat
    worker = createJobWorker(2);
    await heartbeatService.startWorkerHeartbeat(2);

    // Fetch /api/jobs/stats
    const statsRes = await request(app)
      .get('/api/jobs/stats')
      .set('Authorization', `Bearer ${userToken}`);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data).toHaveProperty('total');
    expect(statsRes.body.data).toHaveProperty('completed');

    // Fetch /api/monitoring/stats
    const monRes = await request(app)
      .get('/api/monitoring/stats')
      .set('Authorization', `Bearer ${userToken}`);

    expect(monRes.status).toBe(200);
    expect(monRes.body.data.workers.activeCount).toBeGreaterThanOrEqual(1);
    expect(monRes.body.data.workers.totalCapacity).toBeGreaterThanOrEqual(2);
    expect(monRes.body.data.queue.name).toBe('devflow-jobs');
    expect(monRes.body.data.system.database.status).toBe('healthy');
    expect(monRes.body.data.system.redis.status).toBe('healthy');
  });

  it('Criteria 4, 5, 6, 7, 8, 9, 10: Create job -> Saved in Postgres -> Enqueued in BullMQ -> Picked up -> Executed -> Completed with Execution Logs', async () => {
    // 4. Create Job
    const createRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'E2E Workflow Test',
        payload: { simulatedDurationMs: 40, outputData: 'devflow-ok' },
        priority: JobPriority.HIGH,
        maxAttempts: 3,
        idempotencyKey: `e2e-key-${Date.now()}`,
      });

    expect(createRes.status).toBe(201);
    const jobId = createRes.body.data.id;

    // 5 & 6. Saved in PostgreSQL & Enqueued
    expect(createRes.body.data.status).toBe(JobStatus.QUEUED);

    // 7 & 8. Wait for Worker to process to COMPLETED
    const completedJob = await new Promise<any>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Job execution timed out')), 4000);
      const interval = setInterval(async () => {
        const current = await prisma.job.findUnique({ where: { id: jobId } });
        if (current?.status === JobStatus.COMPLETED) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve(current);
        }
      }, 50);
    });

    // 9. Status is COMPLETED
    expect(completedJob.status).toBe(JobStatus.COMPLETED);
    expect(completedJob.completedAt).not.toBeNull();
    expect(completedJob.attempts).toBe(1);

    // 10. Execution logs in timeline
    const logsRes = await request(app)
      .get(`/api/jobs/${jobId}/logs`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.length).toBeGreaterThanOrEqual(3);

    const messages = logsRes.body.data.map((l: any) => l.message);
    expect(messages.some((m: string) => m.includes('initial status PENDING'))).toBe(true);
    expect(messages.some((m: string) => m.includes('processing started'))).toBe(true);
    expect(messages.some((m: string) => m.includes('completed successfully'))).toBe(true);
  });

  it('Criteria 11: Failed jobs retry automatically and transition through RETRYING', async () => {
    const createRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'E2E Retryable Job',
        payload: { shouldFail: true, failReason: 'Simulated API failure', simulatedDurationMs: 20 },
        priority: JobPriority.NORMAL,
        maxAttempts: 2,
      });

    expect(createRes.status).toBe(201);
    const jobId = createRes.body.data.id;

    // Wait for attempt 1 failure -> RETRYING
    const retryingJob = await new Promise<any>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Did not enter RETRYING')), 4000);
      const interval = setInterval(async () => {
        const current = await prisma.job.findUnique({ where: { id: jobId } });
        if (current?.status === JobStatus.RETRYING) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve(current);
        }
      }, 50);
    });

    expect(retryingJob.status).toBe(JobStatus.RETRYING);
    expect(retryingJob.attempts).toBe(1);

    // Wait for attempt 2 failure -> terminal FAILED
    const failedJob = await new Promise<any>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Did not reach terminal FAILED')), 7000);
      const interval = setInterval(async () => {
        const current = await prisma.job.findUnique({ where: { id: jobId } });
        if (current?.status === JobStatus.FAILED) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve(current);
        }
      }, 100);
    });

    expect(failedJob.status).toBe(JobStatus.FAILED);
    expect(failedJob.attempts).toBe(2);
    expect(failedJob.failedAt).not.toBeNull();
  });

  it('Criteria 12: Delayed jobs execute at their scheduled time', async () => {
    // Schedule 1.2s into the future
    const futureTime = new Date(Date.now() + 1200).toISOString();

    const createRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'E2E Delayed Job',
        payload: { simulatedDurationMs: 20 },
        scheduledAt: futureTime,
      });

    const jobId = createRes.body.data.id;

    // Immediately verify it is still QUEUED (delayed)
    await new Promise((r) => setTimeout(r, 200));
    const midCheck = await prisma.job.findUnique({ where: { id: jobId } });
    expect(midCheck?.status).toBe(JobStatus.QUEUED);

    // After delay expires, it completes
    const completedJob = await new Promise<any>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Delayed job did not complete')), 4500);
      const interval = setInterval(async () => {
        const current = await prisma.job.findUnique({ where: { id: jobId } });
        if (current?.status === JobStatus.COMPLETED) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve(current);
        }
      }, 100);
    });

    expect(completedJob.status).toBe(JobStatus.COMPLETED);
  });

  it('Criteria 13: User can manually retry eligible failed jobs', async () => {
    // Create a failed job with maxAttempts: 1
    const createRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'E2E Failed Job For Manual Retry',
        payload: { shouldFail: true, simulatedDurationMs: 10 },
        maxAttempts: 1,
      });

    const jobId = createRes.body.data.id;

    // Wait for failure
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for initial failure')), 3000);
      const interval = setInterval(async () => {
        const current = await prisma.job.findUnique({ where: { id: jobId } });
        if (current?.status === JobStatus.FAILED) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve();
        }
      }, 50);
    });

    // Manually trigger retry via POST /api/jobs/:id/retry
    const retryRes = await request(app)
      .post(`/api/jobs/${jobId}/retry`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.success).toBe(true);
    // After retry, it's re-enqueued to QUEUED or picked up
    expect([JobStatus.PENDING, JobStatus.QUEUED, JobStatus.PROCESSING, JobStatus.FAILED]).toContain(
      retryRes.body.data.status
    );
  });

  it('Criteria 14: User can cancel eligible queued jobs', async () => {
    // Create a delayed job so it remains in queue
    const futureTime = new Date(Date.now() + 60000).toISOString();
    const createRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'E2E Job To Cancel',
        payload: { action: 'never-run' },
        scheduledAt: futureTime,
      });

    const jobId = createRes.body.data.id;
    expect(createRes.body.data.status).toBe(JobStatus.QUEUED);

    // Cancel job via POST /api/jobs/:id/cancel
    const cancelRes = await request(app)
      .post(`/api/jobs/${jobId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.success).toBe(true);
    expect(cancelRes.body.data.status).toBe(JobStatus.CANCELLED);

    // Verify in database
    const dbJob = await prisma.job.findUnique({ where: { id: jobId } });
    expect(dbJob?.status).toBe(JobStatus.CANCELLED);
  });
});
