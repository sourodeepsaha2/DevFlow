import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { createRateLimiter } from '../middleware/rateLimit.middleware';
import { registerSchema, loginSchema } from '../validators/auth.validator';

const router = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 50,
  message: 'Too many authentication attempts. Please wait before trying again.',
});

// POST /api/auth/register
router.post(
  '/register',
  authRateLimiter,
  validate({ body: registerSchema }),
  (req, res, next) => authController.register(req, res, next)
);

// POST /api/auth/login
router.post(
  '/login',
  authRateLimiter,
  validate({ body: loginSchema }),
  (req, res, next) => authController.login(req, res, next)
);

// GET /api/auth/me
router.get(
  '/me',
  authenticate,
  (req, res, next) => authController.me(req, res, next)
);

export const authRoutes = router;
