import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { JobStatus, JobPriority } from '@prisma/client';
import { app } from '../src/app';
import { prisma, disconnectDatabase } from '../src/config/database';
import { disconnectRedis } from '../src/config/redis';

describe('Job Management APIs (/api/jobs)', () => {
  let userAToken: string;
  let userBToken: string;
  let userAId: string;
  let userBId: string;

  const userAData = {
    email: `job_user_a_${Date.now()}@example.com`,
    password: 'password123',
    name: 'User A',
  };

  const userBData = {
    email: `job_user_b_${Date.now()}@example.com`,
    password: 'password123',
    name: 'User B',
  };

  beforeAll(async () => {
    // Register User A
    const regA = await request(app).post('/api/auth/register').send(userAData);
    userAToken = regA.body.data.token;
    userAId = regA.body.data.user.id;

    // Register User B
    const regB = await request(app).post('/api/auth/register').send(userBData);
    userBToken = regB.body.data.token;
    userBId = regB.body.data.user.id;
  });

  afterAll(async () => {
    // Cleanup users and their cascade-deleted jobs/logs
    await prisma.user.deleteMany({
      where: { id: { in: [userAId, userBId] } },
    });
    await Promise.all([disconnectDatabase(), disconnectRedis()]);
  });

  describe('Authentication Enforcement', () => {
    it('should reject unauthenticated request to /api/jobs with 401', async () => {
      const res = await request(app).get('/api/jobs');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject request with invalid bearer token with 401', async () => {
      const res = await request(app)
        .get('/api/jobs')
        .set('Authorization', 'Bearer invalid_token_value');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/jobs (Job Creation)', () => {
    it('should successfully create a new job and initial log', async () => {
      const jobPayload = {
        name: 'Email Newsletter Dispatch',
        payload: { recipientCount: 1500, template: 'weekly_digest' },
        priority: JobPriority.HIGH,
        maxAttempts: 4,
      };

      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send(jobPayload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data.name).toBe(jobPayload.name);
      expect(res.body.data.status).toBe(JobStatus.QUEUED);
      expect(res.body.data.priority).toBe(JobPriority.HIGH);
      expect(res.body.data.attempts).toBe(0);
      expect(res.body.data.maxAttempts).toBe(4);
      expect(res.body.data.userId).toBe(userAId);

      // Verify execution log was created
      const logs = await prisma.executionLog.findMany({
        where: { jobId: res.body.data.id },
      });
      expect(logs.length).toBeGreaterThanOrEqual(1);
      expect(logs.some((l) => l.message.includes('initial status PENDING'))).toBe(true);
    });

    it('should reject job creation with missing name', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          payload: { foo: 'bar' },
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toBe('Validation failed');
    });

    it('should reject job creation with invalid priority', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          name: 'Invalid Priority Job',
          priority: 'SUPER_URGENT',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/jobs (Listing and Pagination)', () => {
    let createdJobIds: string[] = [];

    beforeAll(async () => {
      // Seed 3 jobs for User A with varying priorities
      const job1 = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'Batch Task 1', priority: JobPriority.LOW });
      const job2 = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'Batch Task 2', priority: JobPriority.NORMAL });
      const job3 = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'Batch Task 3', priority: JobPriority.CRITICAL });

      createdJobIds = [job1.body.data.id, job2.body.data.id, job3.body.data.id];
    });

    it('should list all jobs for the authenticated user with pagination metadata', async () => {
      const res = await request(app)
        .get('/api/jobs?page=1&limit=2')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(2);
      expect(res.body.pagination).toHaveProperty('page', 1);
      expect(res.body.pagination).toHaveProperty('limit', 2);
      expect(res.body.pagination.total).toBeGreaterThanOrEqual(3);
      expect(res.body.pagination.totalPages).toBeGreaterThanOrEqual(2);
    });

    it('should filter jobs by priority', async () => {
      const res = await request(app)
        .get(`/api/jobs?priority=${JobPriority.CRITICAL}`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      res.body.data.forEach((j: any) => {
        expect(j.priority).toBe(JobPriority.CRITICAL);
      });
    });

    it('should filter jobs by status', async () => {
      const anyJob = await prisma.job.findFirst({ where: { userId: userAId } });
      const targetStatus = anyJob ? anyJob.status : JobStatus.QUEUED;

      const res = await request(app)
        .get(`/api/jobs?status=${targetStatus}`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      res.body.data.forEach((j: any) => {
        expect(j.status).toBe(targetStatus);
      });
    });

    it('should not return jobs belonging to other users', async () => {
      const res = await request(app)
        .get('/api/jobs')
        .set('Authorization', `Bearer ${userBToken}`);

      expect(res.status).toBe(200);
      // User B should not see User A's jobs
      res.body.data.forEach((j: any) => {
        expect(createdJobIds).not.toContain(j.id);
        expect(j.userId).toBe(userBId);
      });
    });
  });

  describe('GET /api/jobs/:id (Retrieving Individual Job)', () => {
    let userAJobId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'User A Target Job' });
      userAJobId = res.body.data.id;
    });

    it('should retrieve job details when requested by the owner', async () => {
      const res = await request(app)
        .get(`/api/jobs/${userAJobId}`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(userAJobId);
      expect(res.body.data.name).toBe('User A Target Job');
    });

    it('should prevent access to another user job with 403 Forbidden', async () => {
      const res = await request(app)
        .get(`/api/jobs/${userAJobId}`)
        .set('Authorization', `Bearer ${userBToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.statusCode).toBe(403);
      expect(res.body.error.message).toContain('permission');
    });

    it('should return 404 for non-existent job UUID', async () => {
      const nonExistentUuid = '00000000-0000-0000-0000-000000000000';
      const res = await request(app)
        .get(`/api/jobs/${nonExistentUuid}`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should return 400 for malformed job ID', async () => {
      const res = await request(app)
        .get('/api/jobs/not-a-valid-uuid')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/jobs/:id/logs (Job Execution Logs)', () => {
    let jobId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'Logged Job Test' });
      jobId = res.body.data.id;
    });

    it('should retrieve execution logs for a job', async () => {
      const res = await request(app)
        .get(`/api/jobs/${jobId}/logs`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0]).toHaveProperty('jobId', jobId);
      expect(res.body.data[0]).toHaveProperty('level');
      expect(res.body.data[0]).toHaveProperty('message');
    });

    it('should prevent retrieving logs for another user job with 403', async () => {
      const res = await request(app)
        .get(`/api/jobs/${jobId}/logs`)
        .set('Authorization', `Bearer ${userBToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/jobs/:id/retry (Job Retry Eligibility)', () => {
    let testJobId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'Retry Candidate Job' });
      testJobId = res.body.data.id;
    });

    it('should reject retry for a job that is not FAILED', async () => {
      // Job is currently PENDING
      const res = await request(app)
        .post(`/api/jobs/${testJobId}/retry`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain("Only jobs with status 'FAILED' are eligible for retry");
    });

    it('should allow retry for a FAILED job and reset status to PENDING', async () => {
      // Manually simulate job failure in database
      await prisma.job.update({
        where: { id: testJobId },
        data: {
          status: JobStatus.FAILED,
          failedAt: new Date(),
          attempts: 3,
        },
      });

      const res = await request(app)
        .post(`/api/jobs/${testJobId}/retry`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe(JobStatus.QUEUED);
      expect(res.body.data.failedAt).toBeNull();

      // Verify a new retry log was written
      const logs = await prisma.executionLog.findMany({
        where: { jobId: testJobId },
        orderBy: { createdAt: 'desc' },
      });
      const messages = logs.map((l) => l.message);
      expect(messages.some((m) => m.includes('Job retry requested'))).toBe(true);
    });

    it('should reject retry attempt from another user with 403 Forbidden', async () => {
      // Simulate failed status again
      await prisma.job.update({
        where: { id: testJobId },
        data: { status: JobStatus.FAILED },
      });

      const res = await request(app)
        .post(`/api/jobs/${testJobId}/retry`)
        .set('Authorization', `Bearer ${userBToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/jobs?search= & DELETE /api/jobs/:id', () => {
    it('should filter jobs case-insensitively by server-side search query', async () => {
      const uniqueTag = `SearchTarget_${Date.now()}`;
      const createRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: `Pipeline ${uniqueTag} Job`, priority: JobPriority.NORMAL });

      expect(createRes.status).toBe(201);

      const searchRes = await request(app)
        .get(`/api/jobs?search=${uniqueTag.toLowerCase()}`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data.length).toBe(1);
      expect(searchRes.body.data[0].id).toBe(createRes.body.data.id);
    });

    it('should reject deleting an active QUEUED job and allow deleting a COMPLETED job', async () => {
      const createRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ name: 'Deletable Lifecycle Job', priority: JobPriority.LOW });

      const jobId = createRes.body.data.id;

      // Ensure active QUEUED status cannot be deleted
      await prisma.job.update({
        where: { id: jobId },
        data: { status: JobStatus.QUEUED },
      });

      const activeDeleteRes = await request(app)
        .delete(`/api/jobs/${jobId}`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(activeDeleteRes.status).toBe(400);
      expect(activeDeleteRes.body.success).toBe(false);

      // Transition to terminal COMPLETED state
      await prisma.job.update({
        where: { id: jobId },
        data: { status: JobStatus.COMPLETED, completedAt: new Date() },
      });

      // Another user cannot delete it
      const forbiddenRes = await request(app)
        .delete(`/api/jobs/${jobId}`)
        .set('Authorization', `Bearer ${userBToken}`);
      expect(forbiddenRes.status).toBe(403);

      // Owner can delete terminal job
      const deleteRes = await request(app)
        .delete(`/api/jobs/${jobId}`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body.success).toBe(true);
      expect(deleteRes.body.data.id).toBe(jobId);

      // Verify job no longer exists
      const getAfterDelete = await request(app)
        .get(`/api/jobs/${jobId}`)
        .set('Authorization', `Bearer ${userAToken}`);
      expect(getAfterDelete.status).toBe(404);
    });
  });
});
