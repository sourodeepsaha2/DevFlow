import { Router } from 'express';
import { healthRoutes } from './health.routes';
import { authRoutes } from './auth.routes';
import { jobRoutes } from './job.routes';
import { monitoringRoutes } from './monitoring.routes';

const router = Router();

// Health routes
router.use('/health', healthRoutes);

// Auth routes
router.use('/api/auth', authRoutes);

// Job routes
router.use('/api/jobs', jobRoutes);

// Monitoring routes
router.use('/api/monitoring', monitoringRoutes);

// Base API index info
router.get('/api', (_req, res) => {
  res.json({
    name: 'DevFlow API',
    version: '1.0.0',
    description: 'Distributed Job Processing and Workflow Orchestration Platform',
    endpoints: {
      health: '/health',
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login',
        me: 'GET /api/auth/me',
      },
      jobs: {
        create: 'POST /api/jobs',
        list: 'GET /api/jobs',
        stats: 'GET /api/jobs/stats',
        getById: 'GET /api/jobs/:id',
        getLogs: 'GET /api/jobs/:id/logs',
        retry: 'POST /api/jobs/:id/retry',
        cancel: 'POST /api/jobs/:id/cancel',
        delete: 'DELETE /api/jobs/:id',
      },
      monitoring: {
        stats: 'GET /api/monitoring/stats',
      },
    },
  });
});

export const appRouter = router;
