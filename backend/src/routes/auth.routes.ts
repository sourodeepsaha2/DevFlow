import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { validate } from '../middleware/validate.middleware';
import { registerSchema, loginSchema } from '../validators/auth.validator';

const router = Router();

// POST /api/auth/register
router.post(
  '/register',
  validate({ body: registerSchema }),
  (req, res, next) => authController.register(req, res, next)
);

// POST /api/auth/login
router.post(
  '/login',
  validate({ body: loginSchema }),
  (req, res, next) => authController.login(req, res, next)
);

export const authRoutes = router;
