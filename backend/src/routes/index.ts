import { Router } from 'express';
import { healthRoutes } from './health.routes';
import { authRoutes } from './auth.routes';
import { jobRoutes } from './job.routes';

const router = Router();

// Health routes
router.use('/health', healthRoutes);

// Auth routes
router.use('/api/auth', authRoutes);

// Job routes
router.use('/api/jobs', jobRoutes);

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
      },
      jobs: {
        create: 'POST /api/jobs',
        list: 'GET /api/jobs',
        getById: 'GET /api/jobs/:id',
        getLogs: 'GET /api/jobs/:id/logs',
        retry: 'POST /api/jobs/:id/retry',
      },
    },
  });
});

export const appRouter = router;
