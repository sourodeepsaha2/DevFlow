import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { env } from './config/env';
import { requestLogger } from './middleware/requestLogger.middleware';
import { errorHandler } from './middleware/error.middleware';
import { appRouter } from './routes';
import { NotFoundError } from './utils/errors';

export function createApp(): express.Application {
  const app = express();

  // Middleware: Flexible CORS for production (supports comma-separated origins, wildcards, or *)
  const rawCorsOrigin = env.CORS_ORIGIN || '*';
  const allowedOrigins = rawCorsOrigin.split(',').map((o) => o.trim());

  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        // Allow requests with no origin (e.g., server-to-server, curl, health probes)
        if (!requestOrigin || rawCorsOrigin === '*') {
          return callback(null, true);
        }

        // Direct match or wildcard pattern match (e.g., *.vercel.app)
        const isAllowed = allowedOrigins.some((origin) => {
          if (origin === '*' || origin === requestOrigin) return true;
          if (origin.includes('*')) {
            const regex = new RegExp('^' + origin.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$');
            return regex.test(requestOrigin);
          }
          return false;
        });

        if (isAllowed) {
          callback(null, true);
        } else {
          callback(null, false);
        }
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
