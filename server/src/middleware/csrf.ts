import type { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env.js';
import { timingSafeEqualHex } from '../lib/crypto.js';
import { AppError } from './errorHandler.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (!req.auth) {
    next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    return;
  }

  const headerToken = req.header('X-CSRF-Token');
  if (!headerToken || !timingSafeEqualHex(headerToken, req.auth.csrfToken)) {
    next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF token'));
    return;
  }

  next();
}

export function requireAllowedOriginIfPresent(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const origin = req.header('Origin');
  if (!origin) {
    next();
    return;
  }

  const env = getEnv();
  const allowedOrigins = env.APP_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (!allowedOrigins.includes(origin)) {
    next(new AppError(403, 'ORIGIN_FORBIDDEN', 'Origin not allowed'));
    return;
  }

  next();
}
