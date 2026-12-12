import type { Prisma, Session, UserRole } from '@prisma/client';
import type { CookieOptions, Response } from 'express';
import { getEnv } from '../config/env.js';
import { generateOpaqueToken, hashSessionToken } from '../lib/crypto.js';
import { prisma } from '../lib/prisma.js';

export const SESSION_COOKIE_NAME = 'tv_session';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface SessionContext {
  sessionId: string;
  csrfToken: string;
  expiresAt: Date;
  user: AuthenticatedUser;
}

export function getSessionCookieOptions(expiresAt?: Date): CookieOptions {
  const env = getEnv();
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}

export function setSessionCookie(res: Response, rawToken: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, getSessionCookieOptions(expiresAt));
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
}

export async function createSessionTx(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    ipAddress?: string;
    userAgent?: string;
  },
): Promise<{ session: Session; rawToken: string }> {
  const env = getEnv();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashSessionToken(rawToken);
  const csrfToken = generateOpaqueToken(32);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);

  const session = await tx.session.create({
    data: {
      tokenHash,
      csrfToken,
      userId: params.userId,
      ipAddress: params.ipAddress?.slice(0, 64) ?? null,
      userAgent: params.userAgent?.slice(0, 512) ?? null,
      expiresAt,
    },
  });

  return { session, rawToken };
}

export async function resolveActiveSession(rawToken: string): Promise<SessionContext | null> {
  if (!rawToken || rawToken.length < 32) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
        },
      },
    },
  });

  if (!session || session.revokedAt !== null || session.expiresAt <= now) {
    return null;
  }

  // Throttle lastAccessedAt DB updates to once per minute
  if (now.getTime() - session.lastAccessedAt.getTime() > 60_000) {
    await prisma.session
      .update({
        where: { id: session.id },
        data: { lastAccessedAt: now },
      })
      .catch(() => {
        // Non-critical timestamp update
      });
  }

  return {
    sessionId: session.id,
    csrfToken: session.csrfToken,
    expiresAt: session.expiresAt,
    user: session.user,
  };
}
