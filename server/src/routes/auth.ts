import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { requireAllowedOriginIfPresent, requireCsrf } from '../middleware/csrf.js';
import { AppError } from '../middleware/errorHandler.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.js';
import {
  changePassword,
  listUserSessions,
  loginUser,
  logoutSession,
  registerUser,
  revokeUserSession,
} from '../services/authService.js';
import { clearSessionCookie, setSessionCookie } from '../services/sessionService.js';

const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long')
  .max(128, 'Password must be at most 128 characters long')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[0-9]/, 'Password must contain at least one digit')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email address is required').max(254),
  password: passwordSchema,
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(254),
  password: z.string().min(1, 'Password is required').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

const sessionParamSchema = z.object({
  sessionId: z.string().uuid('Invalid session ID'),
});

export function createAuthRouter(): Router {
  const router = Router();
  const authLimiter = createAuthRateLimiter();

  router.post(
    '/register',
    authLimiter,
    requireAllowedOriginIfPresent,
    async (req, res, next) => {
      try {
        const body = registerSchema.parse(req.body);
        const result = await registerUser({
          ...body,
          ipAddress: req.ip,
          userAgent: req.header('User-Agent'),
        });

        setSessionCookie(res, result.rawToken, result.expiresAt);
        res.status(201).json({
          user: result.user,
          csrfToken: result.csrfToken,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/login',
    authLimiter,
    requireAllowedOriginIfPresent,
    async (req, res, next) => {
      try {
        const body = loginSchema.parse(req.body);
        const result = await loginUser({
          ...body,
          ipAddress: req.ip,
          userAgent: req.header('User-Agent'),
        });

        setSessionCookie(res, result.rawToken, result.expiresAt);
        res.status(200).json({
          user: result.user,
          csrfToken: result.csrfToken,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/logout', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      await logoutSession({
        sessionId: req.auth!.sessionId,
        userId: req.auth!.user.id,
        ipAddress: req.ip,
      });

      clearSessionCookie(res);
      res.status(200).json({ message: 'Logged out successfully' });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json({
      user: req.auth!.user,
      csrfToken: req.auth!.csrfToken,
    });
  });

  router.post('/change-password', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const body = changePasswordSchema.parse(req.body);
      if (body.currentPassword === body.newPassword) {
        throw new AppError(
          400,
          'PASSWORD_UNCHANGED',
          'New password must differ from current password',
        );
      }

      const rotated = await changePassword({
        userId: req.auth!.user.id,
        currentSessionId: req.auth!.sessionId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        ipAddress: req.ip,
        userAgent: req.header('User-Agent'),
      });

      setSessionCookie(res, rotated.rawToken, rotated.expiresAt);
      res.status(200).json({
        message: 'Password updated and other sessions revoked',
        csrfToken: rotated.csrfToken,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/sessions', requireAuth, async (req, res, next) => {
    try {
      const sessions = await listUserSessions(req.auth!.user.id);
      res.status(200).json({
        sessions: sessions.map((s) => ({
          ...s,
          isCurrent: s.id === req.auth!.sessionId,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/sessions/:sessionId',
    requireAuth,
    requireCsrf,
    async (req, res, next) => {
      try {
        const { sessionId } = sessionParamSchema.parse(req.params);
        await revokeUserSession(req.auth!.user.id, sessionId, req.ip);
        if (sessionId === req.auth!.sessionId) {
          clearSessionCookie(res);
        }
        res.status(200).json({ message: 'Session revoked' });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
