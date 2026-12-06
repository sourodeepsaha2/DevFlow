import { Router } from 'express';
import { jobController } from '../controllers/job.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createJobSchema,
  getJobsQuerySchema,
  jobIdParamSchema,
} from '../validators/job.validator';

const router = Router();

// Protect all job routes with JWT authentication
router.use(authenticate);

// POST /api/jobs — Create a job
router.post(
  '/',
  validate({ body: createJobSchema }),
  (req, res, next) => jobController.createJob(req, res, next)
);

// GET /api/jobs — List user's jobs with pagination and filters
router.get(
  '/',
  validate({ query: getJobsQuerySchema }),
  (req, res, next) => jobController.listJobs(req, res, next)
);

// GET /api/jobs/stats — Retrieve aggregated job counts by status for user
router.get(
  '/stats',
  (req, res, next) => jobController.getJobStats(req, res, next)
);

// GET /api/jobs/:id — Retrieve a specific job
router.get(
  '/:id',
  validate({ params: jobIdParamSchema }),
  (req, res, next) => jobController.getJobById(req, res, next)
);

// GET /api/jobs/:id/logs — Retrieve job execution logs
router.get(
  '/:id/logs',
  validate({ params: jobIdParamSchema }),
  (req, res, next) => jobController.getJobLogs(req, res, next)
);

// POST /api/jobs/:id/retry — Request retry for a failed job
router.post(
  '/:id/retry',
  validate({ params: jobIdParamSchema }),
  (req, res, next) => jobController.retryJob(req, res, next)
);

// POST /api/jobs/:id/cancel — Cancel a pending, queued, or retrying job
router.post(
  '/:id/cancel',
  validate({ params: jobIdParamSchema }),
  (req, res, next) => jobController.cancelJob(req, res, next)
);

// DELETE /api/jobs/:id — Permanently delete a terminal job
router.delete(
  '/:id',
  validate({ params: jobIdParamSchema }),
  (req, res, next) => jobController.deleteJob(req, res, next)
);

export const jobRoutes = router;
