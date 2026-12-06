import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { env } from './config/env';
import { requestIdMiddleware } from './middleware/requestId.middleware';
import { securityHeaders } from './middleware/security.middleware';
import { requestLogger } from './middleware/requestLogger.middleware';
import { errorHandler } from './middleware/error.middleware';
import { appRouter } from './routes';
import { NotFoundError } from './utils/errors';

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

export function isOriginAllowed(requestOrigin: string | undefined, rawCorsOrigin: string): boolean {
  if (!requestOrigin) return true;

  const trimmedRaw = rawCorsOrigin.trim();
  if (!trimmedRaw || trimmedRaw === '*') return true;

  const normalizedRequest = normalizeOrigin(requestOrigin);
  const allowedOrigins = trimmedRaw
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  return allowedOrigins.some((origin) => {
    if (origin === '*' || origin === normalizedRequest) return true;
    if (origin.includes('*')) {
      const regex = new RegExp('^' + origin.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$');
      return regex.test(normalizedRequest);
    }
    return false;
  });
}

export function createApp(): express.Application {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(requestIdMiddleware);

  // Middleware: Flexible CORS for production (supports comma-separated origins, wildcards, trailing slashes, or *)
  const rawCorsOrigin = env.CORS_ORIGIN || '*';

  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        callback(null, isOriginAllowed(requestOrigin, rawCorsOrigin));
      },
      credentials: true,
    })
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);

  // Routes
  app.use(appRouter);

  // Catch-all 404 handler
  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
  });

  // Centralized Error Handling Middleware
  app.use(errorHandler);

  return app;
}

export const app = createApp();
