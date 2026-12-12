import type { UserRole } from '@prisma/client';
import {
  hashPassword,
  verifyDummyPassword,
  verifyPassword,
} from '../lib/crypto.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { appendAuditEventTx, recordAuditEvent } from './auditService.js';
import { createSessionTx } from './sessionService.js';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface AuthSessionResult {
  user: PublicUser;
  rawToken: string;
  csrfToken: string;
  expiresAt: Date;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<AuthSessionResult> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists');
  }

  const passwordHash = await hashPassword(input.password);

  const result = await prisma.$transaction(async (tx) => {
    // Always assign USER role; never accept role from client input
    const user = await tx.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: 'USER',
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    const { session, rawToken } = await createSessionTx(tx, {
      userId: user.id,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    await appendAuditEventTx(tx, {
      actorId: user.id,
      action: 'AUTH_REGISTER',
      targetUserId: user.id,
      metadata: {
        ipAddress: input.ipAddress ?? null,
      },
    });

    return {
      user,
      rawToken,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    };
  });

  return result;
}

export async function loginUser(input: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<AuthSessionResult> {
  const email = normalizeEmail(input.email);

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    await verifyDummyPassword(input.password);
    await recordAuditEvent({
      actorId: null,
      action: 'AUTH_LOGIN_FAILURE',
      metadata: {
        reason: 'INVALID_CREDENTIALS',
        ipAddress: input.ipAddress ?? null,
      },
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    await recordAuditEvent({
      actorId: user.id,
      action: 'AUTH_LOGIN_FAILURE',
      targetUserId: user.id,
      metadata: {
        reason: 'INVALID_CREDENTIALS',
        ipAddress: input.ipAddress ?? null,
      },
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  return prisma.$transaction(async (tx) => {
    const { session, rawToken } = await createSessionTx(tx, {
      userId: user.id,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    await appendAuditEventTx(tx, {
      actorId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      targetUserId: user.id,
      metadata: {
        sessionId: session.id,
        ipAddress: input.ipAddress ?? null,
      },
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
      rawToken,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    };
  });
}

export async function logoutSession(params: {
  sessionId: string;
  userId: string;
  ipAddress?: string;
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.session.updateMany({
      where: {
        id: params.sessionId,
        userId: params.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    await appendAuditEventTx(tx, {
      actorId: params.userId,
      action: 'AUTH_LOGOUT',
      targetUserId: params.userId,
      idempotencyKey: `logout:${params.sessionId}`,
      metadata: {
        sessionId: params.sessionId,
        ipAddress: params.ipAddress ?? null,
      },
    });
  });
}

export async function changePassword(params: {
  userId: string;
  currentSessionId: string;
  currentPassword: string;
  newPassword: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ rawToken: string; csrfToken: string; expiresAt: Date }> {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
  });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const valid = await verifyPassword(user.passwordHash, params.currentPassword);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect');
  }

  const newHash = await hashPassword(params.newPassword);

  return prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    // Revoke all existing sessions for this user and issue a fresh session
    await tx.session.updateMany({
      where: {
        userId: user.id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    const { session, rawToken } = await createSessionTx(tx, {
      userId: user.id,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    await appendAuditEventTx(tx, {
      actorId: user.id,
      action: 'AUTH_PASSWORD_CHANGE',
      targetUserId: user.id,
      metadata: {
        previousSessionId: params.currentSessionId,
        newSessionId: session.id,
        ipAddress: params.ipAddress ?? null,
      },
    });

    return {
      rawToken,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    };
  });
}

export async function listUserSessions(userId: string) {
  return prisma.session.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { lastAccessedAt: 'desc' },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      lastAccessedAt: true,
      expiresAt: true,
    },
  });
}

export async function revokeUserSession(
  userId: string,
  targetSessionId: string,
  ipAddress?: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.session.updateMany({
      where: {
        id: targetSessionId,
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    if (updated.count === 0) {
      throw new AppError(404, 'SESSION_NOT_FOUND', 'Active session not found');
    }

    await appendAuditEventTx(tx, {
      actorId: userId,
      action: 'AUTH_SESSION_REVOKE',
      targetUserId: userId,
      idempotencyKey: `session-revoke:${targetSessionId}`,
      metadata: {
        revokedSessionId: targetSessionId,
        ipAddress: ipAddress ?? null,
      },
    });
  });
}
