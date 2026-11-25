import { Router } from 'express';
import { healthRoutes } from './health.routes';

const router = Router();

// Mount health routes under /health as well as /api/health for flexibility
router.use('/health', healthRoutes);

// Base API index info
router.get('/api', (_req, res) => {
  res.json({
    name: 'DevFlow API',
    version: '1.0.0',
    description: 'Distributed Job Processing and Workflow Orchestration Platform',
    endpoints: {
      health: '/health',
      jobs: '/api/jobs (Available in Day 2)',
    },
  });
});

export const appRouter = router;
