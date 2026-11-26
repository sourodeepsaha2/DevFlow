import { Router } from 'express';
import { monitoringController } from '../controllers/monitoring.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

// Protect monitoring stats with JWT authentication
router.use(authenticate);

// GET /api/monitoring/stats
router.get('/stats', (req, res, next) =>
  monitoringController.getMonitoringStats(req, res, next)
);

export const monitoringRoutes = router;
