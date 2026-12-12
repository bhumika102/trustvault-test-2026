import type { AuditAction, AuditEvent, Prisma } from '@prisma/client';
import { sha256Hex } from '../lib/crypto.js';
import { prisma } from '../lib/prisma.js';

export const GENESIS_HASH = '0'.repeat(64);
const AUDIT_LOCK_KEY = 948271635;

export interface RecordAuditInput {
  actorId?: string | null;
  action: AuditAction;
  documentId?: string | null;
  targetUserId?: string | null;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string | null;
  timestamp?: Date;
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const val = (value as Record<string, unknown>)[key];
    if (val !== undefined) {
      sorted[key] = canonicalizeValue(val);
    }
  }
  return sorted;
}

export function computeAuditEventHash(params: {
  actorId: string | null;
  action: AuditAction;
  documentId: string | null;
  targetUserId: string | null;
  timestamp: Date;
  metadata: Prisma.JsonValue;
  previousHash: string;
}): string {
  const payload = canonicalizeValue({
    actorId: params.actorId,
    action: params.action,
    documentId: params.documentId,
    targetUserId: params.targetUserId,
    timestamp: params.timestamp.toISOString(),
    metadata: params.metadata ?? {},
    previousHash: params.previousHash,
  });

  return sha256Hex(JSON.stringify(payload));
}

export async function appendAuditEventTx(
  tx: Prisma.TransactionClient,
  input: RecordAuditInput,
): Promise<AuditEvent> {
  // Serialize chain tip reads/writes across concurrent transactions to prevent hash-chain forks
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`;

  if (input.idempotencyKey) {
    const existing = await tx.auditEvent.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) {
      return existing;
    }
  }

  const latest = await tx.auditEvent.findFirst({
    orderBy: { sequence: 'desc' },
    select: { eventHash: true },
  });

  const previousHash = latest?.eventHash ?? GENESIS_HASH;
  const timestamp = input.timestamp ?? new Date();
  const metadata = (canonicalizeValue(input.metadata ?? {}) ?? {}) as Prisma.InputJsonValue;

  const eventHash = computeAuditEventHash({
    actorId: input.actorId ?? null,
    action: input.action,
    documentId: input.documentId ?? null,
    targetUserId: input.targetUserId ?? null,
    timestamp,
    metadata: metadata as Prisma.JsonValue,
    previousHash,
  });

  return tx.auditEvent.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      documentId: input.documentId ?? null,
      targetUserId: input.targetUserId ?? null,
      timestamp,
      metadata,
      idempotencyKey: input.idempotencyKey ?? null,
      previousHash,
      eventHash,
    },
  });
}

export async function recordAuditEvent(input: RecordAuditInput): Promise<AuditEvent> {
  return prisma.$transaction((tx) => appendAuditEventTx(tx, input));
}

export interface AuditChainVerificationResult {
  valid: boolean;
  totalEvents: number;
  verifiedEvents: number;
  brokenAtEventId?: string;
  brokenAtSequence?: string;
  reason?: string;
}

export function verifyAuditEventsList(
  events: Array<
    Pick<
      AuditEvent,
      | 'id'
      | 'sequence'
      | 'actorId'
      | 'action'
      | 'documentId'
      | 'targetUserId'
      | 'timestamp'
      | 'metadata'
      | 'previousHash'
      | 'eventHash'
    >
  >,
): AuditChainVerificationResult {
  let expectedPreviousHash = GENESIS_HASH;
  let verifiedEvents = 0;

  for (const event of events) {
    if (event.previousHash !== expectedPreviousHash) {
      return {
        valid: false,
        totalEvents: events.length,
        verifiedEvents,
        brokenAtEventId: event.id,
        brokenAtSequence: event.sequence.toString(),
        reason: 'PREVIOUS_HASH_MISMATCH',
      };
    }

    const recomputedHash = computeAuditEventHash({
      actorId: event.actorId,
      action: event.action,
      documentId: event.documentId,
      targetUserId: event.targetUserId,
      timestamp: event.timestamp,
      metadata: event.metadata,
      previousHash: event.previousHash,
    });

    if (event.eventHash !== recomputedHash) {
      return {
        valid: false,
        totalEvents: events.length,
        verifiedEvents,
        brokenAtEventId: event.id,
        brokenAtSequence: event.sequence.toString(),
        reason: 'EVENT_HASH_MISMATCH',
      };
    }

    expectedPreviousHash = event.eventHash;
    verifiedEvents += 1;
  }

  return {
    valid: true,
    totalEvents: events.length,
    verifiedEvents,
  };
}

export async function verifyAuditChain(): Promise<AuditChainVerificationResult> {
  const events = await prisma.auditEvent.findMany({
    orderBy: { sequence: 'asc' },
  });
  return verifyAuditEventsList(events);
}

export interface AuditEventView {
  id: string;
  sequence: string;
  actorId: string | null;
  action: AuditAction;
  documentId: string | null;
  targetUserId: string | null;
  timestamp: Date;
  metadata: Prisma.JsonValue;
  previousHash: string;
  eventHash: string;
  actor: { id: string; name: string; email: string } | null;
  targetUser: { id: string; name: string; email: string } | null;
  document: { id: string; originalFilename: string } | null;
}

export async function listScopedAuditEvents(params: {
  requesterId: string;
  requesterRole: 'USER' | 'ADMIN';
  action?: AuditAction;
  documentId?: string;
  limit?: number;
}): Promise<AuditEventView[]> {
  const take = Math.min(Math.max(params.limit ?? 50, 1), 200);

  const scopeFilter: Prisma.AuditEventWhereInput =
    params.requesterRole === 'ADMIN'
      ? {}
      : {
          OR: [
            { actorId: params.requesterId },
            { targetUserId: params.requesterId },
            { document: { ownerId: params.requesterId } },
          ],
        };

  const where: Prisma.AuditEventWhereInput = {
    AND: [
      scopeFilter,
      ...(params.action ? [{ action: params.action }] : []),
      ...(params.documentId ? [{ documentId: params.documentId }] : []),
    ],
  };

  const events = await prisma.auditEvent.findMany({
    where,
    orderBy: { sequence: 'desc' },
    take,
    select: {
      id: true,
      sequence: true,
      actorId: true,
      action: true,
      documentId: true,
      targetUserId: true,
      timestamp: true,
      metadata: true,
      previousHash: true,
      eventHash: true,
      actor: { select: { id: true, name: true, email: true } },
      targetUser: { select: { id: true, name: true, email: true } },
      document: { select: { id: true, originalFilename: true } },
    },
  });

  return events.map((e) => ({
    ...e,
    sequence: e.sequence.toString(),
  }));
}

export async function getLatestAuditHash(): Promise<string | null> {
  const latest = await prisma.auditEvent.findFirst({
    orderBy: { sequence: 'desc' },
    select: { eventHash: true },
  });
  return latest?.eventHash ?? null;
}
