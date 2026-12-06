import { describe, it, expect, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { app, isOriginAllowed } from '../src/app';
import { createRateLimiter } from '../src/middleware/rateLimit.middleware';
import { disconnectDatabase } from '../src/config/database';
import { disconnectRedis } from '../src/config/redis';
import { closeJobQueue } from '../src/queues/job.queue';

describe('Security, Observability & CORS Middleware', () => {
  afterAll(async () => {
    await Promise.all([closeJobQueue(), disconnectDatabase(), disconnectRedis()]);
  });

  describe('Correlation Request IDs (X-Request-Id)', () => {
    it('should automatically generate an X-Request-Id header on responses', async () => {
      const res = await request(app).get('/api');
      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBeDefined();
      expect(res.headers['x-request-id'].length).toBeGreaterThanOrEqual(8);
    });

    it('should preserve a valid client-provided X-Request-Id header', async () => {
      const traceId = 'trace-devflow-12345';
      const res = await request(app).get('/api').set('X-Request-Id', traceId);
      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBe(traceId);
    });

    it('should include requestId in error responses for 404 routes', async () => {
      const traceId = 'err-trace-999';
      const res = await request(app)
        .get('/api/does-not-exist')
        .set('X-Request-Id', traceId);

      expect(res.status).toBe(404);
      expect(res.body.requestId).toBe(traceId);
    });
  });

  describe('HTTP Security Headers', () => {
    it('should set baseline security headers and omit X-Powered-By', async () => {
      const res = await request(app).get('/api');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('CORS Origin Normalization', () => {
    it('should allow origins matching regardless of trailing slashes', () => {
      expect(
        isOriginAllowed('https://devflow-app.vercel.app', 'https://devflow-app.vercel.app/')
      ).toBe(true);
      expect(
        isOriginAllowed('https://devflow-app.vercel.app/', 'https://devflow-app.vercel.app')
      ).toBe(true);
    });

    it('should support comma-separated origins and wildcards', () => {
      const config = 'http://localhost:5173, https://*.vercel.app/';
      expect(isOriginAllowed('http://localhost:5173', config)).toBe(true);
      expect(isOriginAllowed('https://preview-123.vercel.app', config)).toBe(true);
      expect(isOriginAllowed('https://evil.example.com', config)).toBe(false);
    });

    it('should allow requests with no Origin header', () => {
      expect(isOriginAllowed(undefined, 'https://devflow-app.vercel.app')).toBe(true);
    });
  });

  describe('Sliding-Window Rate Limiter', () => {
    it('should enforce request limits and return 429 with rate limit headers', async () => {
      const testApp = express();
      testApp.use(
        createRateLimiter({
          windowMs: 60_000,
          maxRequests: 2,
          skipInTest: false,
        })
      );
      testApp.get('/ping', (_req, res) => res.json({ ok: true }));

      const res1 = await request(testApp).get('/ping');
      expect(res1.status).toBe(200);
      expect(res1.headers['x-ratelimit-limit']).toBe('2');
      expect(res1.headers['x-ratelimit-remaining']).toBe('1');

      const res2 = await request(testApp).get('/ping');
      expect(res2.status).toBe(200);
      expect(res2.headers['x-ratelimit-remaining']).toBe('0');

      const res3 = await request(testApp).get('/ping');
      expect(res3.status).toBe(429);
      expect(res3.headers['retry-after']).toBeDefined();
      expect(res3.body.success).toBe(false);
    });
  });
});
