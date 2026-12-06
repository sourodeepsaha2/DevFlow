import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,128}$/;

/**
 * Attaches a unique correlation ID to every incoming HTTP request.
 * Preserves a valid client-supplied X-Request-Id header or generates a UUIDv4.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingHeader = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;

  const requestId =
    candidate && SAFE_REQUEST_ID_PATTERN.test(candidate.trim())
      ? candidate.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  next();
}
