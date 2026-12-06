import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  skipInTest?: boolean;
}

interface BucketEntry {
  timestamps: number[];
}

/**
 * Lightweight sliding-window in-memory rate limiter.
 * Sets standard X-RateLimit-* headers and returns HTTP 429 on limit exhaustion.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    maxRequests,
    message = 'Too many requests. Please try again later.',
    skipInTest = true,
  } = options;

  const buckets = new Map<string, BucketEntry>();

  // Periodic cleanup to prevent unbounded memory growth
  const cleanupInterval = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, entry] of buckets.entries()) {
      const active = entry.timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        buckets.delete(key);
      } else {
        entry.timestamps = active;
      }
    }
  }, Math.max(windowMs, 60_000));
  cleanupInterval.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (skipInTest && env.NODE_ENV === 'test') {
      next();
      return;
    }

    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;

    const existing = buckets.get(clientKey);
    const activeTimestamps = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

    res.setHeader('X-RateLimit-Limit', maxRequests.toString());

    if (activeTimestamps.length >= maxRequests) {
      const oldestTimestamp = activeTimestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestTimestamp + windowMs - now) / 1000));

      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', retryAfterSeconds.toString());
      res.status(429).json({
        success: false,
        error: {
          message,
          statusCode: 429,
          retryAfterSeconds,
        },
        ...(req.requestId ? { requestId: req.requestId } : {}),
      });
      return;
    }

    activeTimestamps.push(now);
    buckets.set(clientKey, { timestamps: activeTimestamps });

    res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - activeTimestamps.length).toString());
    next();
  };
}
