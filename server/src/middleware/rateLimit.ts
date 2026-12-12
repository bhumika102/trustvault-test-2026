import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { getEnv } from '../config/env.js';

export function createAuthRateLimiter(): RequestHandler {
  const env = getEnv();
  if (env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_TEST !== 'true') {
    return (_req, _res, next) => next();
  }

  return rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    max: env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    },
  });
}

export function createUserLookupRateLimiter(): RequestHandler {
  const env = getEnv();
  if (env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_TEST !== 'true') {
    return (_req, _res, next) => next();
  }

  return rateLimit({
    windowMs: env.USER_LOOKUP_RATE_LIMIT_WINDOW_MS,
    max: env.USER_LOOKUP_RATE_LIMIT_MAX,
    keyGenerator: (req) => req.auth?.user.id ?? req.ip ?? 'unknown',
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many user lookup requests. Please try again later.',
      },
    },
  });
}
