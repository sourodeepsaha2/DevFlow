import { describe, it, expect, vi, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app';
import { disconnectDatabase } from '../src/config/database';
import { disconnectRedis } from '../src/config/redis';

describe('Health and System Endpoints', () => {
  afterAll(async () => {
    await Promise.all([disconnectDatabase(), disconnectRedis()]);
  });

  describe('GET /health', () => {
    it('should return health check response structure', async () => {
      const response = await request(app).get('/health');

      // The status may be 200 (healthy/degraded) or 503 (if services are down)
      expect([200, 503]).toContain(response.status);
      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('uptime');
      expect(response.body).toHaveProperty('services');
      expect(response.body.services).toHaveProperty('api');
      expect(response.body.services.api.status).toBe('healthy');
      expect(response.body.services).toHaveProperty('database');
      expect(response.body.services).toHaveProperty('redis');
    });
  });

  describe('GET /api', () => {
    it('should return API metadata', async () => {
      const response = await request(app).get('/api');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('name', 'DevFlow API');
      expect(response.body).toHaveProperty('version');
      expect(response.body).toHaveProperty('endpoints');
    });
  });

  describe('404 Error Handling', () => {
    it('should return 404 for non-existent routes', async () => {
      const response = await request(app).get('/api/non-existent-endpoint');

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('success', false);
      expect(response.body.error).toHaveProperty('statusCode', 404);
      expect(response.body.error.message).toContain('not found');
    });
  });
});
