import type { UserRole } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import {
  clearSessionCookie,
  resolveActiveSession,
  SESSION_COOKIE_NAME,
} from '../services/sessionService.js';
import { AppError } from './errorHandler.js';

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== 'string' || !rawToken) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }

    const sessionCtx = await resolveActiveSession(rawToken);
    if (!sessionCtx) {
      clearSessionCookie(res);
      next(new AppError(401, 'UNAUTHENTICATED', 'Session is invalid or expired'));
      return;
    }

    req.auth = sessionCtx;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.auth.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
      return;
    }

    next();
  };
}
