import type { SharePermission, UserRole } from '@prisma/client';
import crypto from 'node:crypto';
import type { Readable } from 'node:stream';
import { getEnv } from '../config/env.js';
import { sha256Hex } from '../lib/crypto.js';
import { validateUploadedFile } from '../lib/fileValidation.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { appendAuditEventTx, recordAuditEvent } from './auditService.js';
import { getStorageProvider } from './storageService.js';

export type EffectiveAccessLevel = 'OWNER' | 'DOWNLOAD' | 'VIEW';

export interface DocumentSummary {
  id: string;
  originalFilename: string;
  mimeType: string;
  size: number;
  checksum: string;
  createdAt: Date;
  activeShareCount?: number;
}

export interface SharedDocumentSummary extends DocumentSummary {
  permission: SharePermission;
  sharedAt: Date;
  owner: {
    id: string;
    name: string;
    email: string;
  };
}

export async function uploadDocument(params: {
  ownerId: string;
  originalFilename: string;
  claimedMimeType: string;
  buffer: Buffer;
  idempotencyKey?: string;
}): Promise<DocumentSummary> {
  const env = getEnv();
  const validated = await validateUploadedFile({
    originalFilename: params.originalFilename,
    claimedMimeType: params.claimedMimeType,
    buffer: params.buffer,
    maxBytes: env.MAX_FILE_SIZE_BYTES,
  });

  const docUuid = crypto.randomUUID();
  const storedFilename = `${docUuid}${validated.extension}`;
  const storageKey = `docs/${params.ownerId}/${storedFilename}`;
  const checksum = sha256Hex(params.buffer);

  const storage = getStorageProvider();
  await storage.putObject({
    key: storageKey,
    body: params.buffer,
    contentType: validated.verifiedMimeType,
  });

  try {
    const created = await prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          id: docUuid,
          ownerId: params.ownerId,
          originalFilename: validated.sanitizedOriginalFilename,
          storedFilename,
          mimeType: validated.verifiedMimeType,
          size: params.buffer.length,
          storageKey,
          checksum,
        },
        select: {
          id: true,
          originalFilename: true,
          mimeType: true,
          size: true,
          checksum: true,
          createdAt: true,
        },
      });

      await appendAuditEventTx(tx, {
        actorId: params.ownerId,
        action: 'DOCUMENT_UPLOAD',
        documentId: doc.id,
        idempotencyKey: params.idempotencyKey
          ? `upload:${params.ownerId}:${params.idempotencyKey}`
          : `upload:${doc.id}`,
        metadata: {
          filename: doc.originalFilename,
          mimeType: doc.mimeType,
          size: doc.size,
          checksum: doc.checksum,
        },
      });

      return doc;
    });

    return created;
  } catch (err) {
    // Clean up orphaned object if DB commit failed
    await storage.deleteObject(storageKey).catch((cleanupErr) => {
      logger.error('Failed to clean up orphaned object after upload failure', {
        storageKey,
        error: cleanupErr instanceof Error ? cleanupErr.message : 'Unknown error',
      });
    });
    throw err;
  }
}

export async function listOwnedDocuments(ownerId: string): Promise<DocumentSummary[]> {
  const docs = await prisma.document.findMany({
    where: {
      ownerId,
      deletedAt: null,
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      originalFilename: true,
      mimeType: true,
      size: true,
      checksum: true,
      createdAt: true,
      _count: {
        select: {
          shares: {
            where: { revokedAt: null },
          },
        },
      },
    },
  });

  return docs.map((d) => ({
    id: d.id,
    originalFilename: d.originalFilename,
    mimeType: d.mimeType,
    size: d.size,
    checksum: d.checksum,
    createdAt: d.createdAt,
    activeShareCount: d._count.shares,
  }));
}

export async function listSharedWithMe(
  recipientId: string,
): Promise<SharedDocumentSummary[]> {
  const shares = await prisma.share.findMany({
    where: {
      recipientId,
      revokedAt: null,
      document: {
        deletedAt: null,
      },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      permission: true,
      createdAt: true,
      document: {
        select: {
          id: true,
          originalFilename: true,
          mimeType: true,
          size: true,
          checksum: true,
          createdAt: true,
        },
      },
      owner: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  return shares.map((s) => ({
    id: s.document.id,
    originalFilename: s.document.originalFilename,
    mimeType: s.document.mimeType,
    size: s.document.size,
    checksum: s.document.checksum,
    createdAt: s.document.createdAt,
    permission: s.permission,
    sharedAt: s.createdAt,
    owner: s.owner,
  }));
}

async function resolveDocumentAccess(params: {
  documentId: string;
  userId: string;
  endpoint: string;
}) {
  const doc = await prisma.document.findUnique({
    where: { id: params.documentId },
    include: {
      owner: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      shares: {
        where: {
          recipientId: params.userId,
          revokedAt: null,
        },
        select: {
          id: true,
          permission: true,
        },
      },
    },
  });

  if (!doc || doc.deletedAt !== null) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }

  if (doc.ownerId === params.userId) {
    return {
      doc,
      accessLevel: 'OWNER' as EffectiveAccessLevel,
    };
  }

  const activeShare = doc.shares[0];
  if (!activeShare) {
    await recordAuditEvent({
      actorId: params.userId,
      action: 'ACCESS_DENIED',
      documentId: doc.id,
      metadata: {
        endpoint: params.endpoint,
        reason: 'NO_ACTIVE_ACCESS',
      },
    });
    // Return identical 404 to prevent unauthorized document existence discovery
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }

  return {
    doc,
    accessLevel: activeShare.permission as EffectiveAccessLevel,
  };
}

export async function getDocumentMetadata(params: {
  documentId: string;
  userId: string;
}) {
  const { doc, accessLevel } = await resolveDocumentAccess({
    documentId: params.documentId,
    userId: params.userId,
    endpoint: 'GET /documents/:id',
  });

  return {
    id: doc.id,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    size: doc.size,
    checksum: doc.checksum,
    createdAt: doc.createdAt,
    owner: doc.owner,
    accessLevel,
    canView: true,
    canDownload: accessLevel === 'OWNER' || accessLevel === 'DOWNLOAD',
    canShare: accessLevel === 'OWNER',
    canDelete: accessLevel === 'OWNER',
  };
}

export async function openDocumentStream(params: {
  documentId: string;
  userId: string;
  mode: 'view' | 'download';
  idempotencyKey?: string;
}): Promise<{
  stream: Readable;
  originalFilename: string;
  mimeType: string;
  size: number;
}> {
  const endpoint =
    params.mode === 'view'
      ? 'GET /documents/:id/view'
      : 'GET /documents/:id/download';

  const { doc, accessLevel } = await resolveDocumentAccess({
    documentId: params.documentId,
    userId: params.userId,
    endpoint,
  });

  if (params.mode === 'download' && accessLevel === 'VIEW') {
    await recordAuditEvent({
      actorId: params.userId,
      action: 'ACCESS_DENIED',
      documentId: doc.id,
      metadata: {
        endpoint,
        reason: 'DOWNLOAD_FORBIDDEN_FOR_VIEW_SHARE',
      },
    });
    throw new AppError(
      403,
      'DOWNLOAD_FORBIDDEN',
      'Your permission only allows viewing this document, not downloading it',
    );
  }

  const storage = getStorageProvider();
  const stream = await storage.getObjectStream(doc.storageKey);

  const action = params.mode === 'view' ? 'DOCUMENT_VIEW' : 'DOCUMENT_DOWNLOAD';
  await recordAuditEvent({
    actorId: params.userId,
    action,
    documentId: doc.id,
    idempotencyKey: params.idempotencyKey
      ? `${params.mode}:${params.userId}:${doc.id}:${params.idempotencyKey}`
      : null,
    metadata: {
      accessLevel,
      filename: doc.originalFilename,
    },
  });

  return {
    stream,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    size: doc.size,
  };
}

export async function deleteDocument(params: {
  documentId: string;
  actorId: string;
  actorRole: UserRole;
  idempotencyKey?: string;
}): Promise<void> {
  const doc = await prisma.document.findUnique({
    where: { id: params.documentId },
    include: {
      shares: {
        where: {
          recipientId: params.actorId,
          revokedAt: null,
        },
        select: { id: true },
      },
    },
  });

  if (!doc || doc.deletedAt !== null) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }

  const isAuthorized = doc.ownerId === params.actorId || params.actorRole === 'ADMIN';
  if (!isAuthorized) {
    await recordAuditEvent({
      actorId: params.actorId,
      action: 'ACCESS_DENIED',
      documentId: doc.id,
      metadata: {
        endpoint: 'DELETE /documents/:id',
        reason: 'NOT_DOCUMENT_OWNER',
      },
    });

    if (doc.shares.length > 0) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only the document owner can delete this document',
      );
    }
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const updated = await tx.document.updateMany({
      where: {
        id: doc.id,
        deletedAt: null,
      },
      data: {
        deletedAt: now,
      },
    });

    if (updated.count === 0) {
      throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
    }

    await tx.share.updateMany({
      where: {
        documentId: doc.id,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    await appendAuditEventTx(tx, {
      actorId: params.actorId,
      action: 'DOCUMENT_DELETE',
      documentId: doc.id,
      idempotencyKey: params.idempotencyKey
        ? `delete:${params.actorId}:${doc.id}:${params.idempotencyKey}`
        : `delete:${doc.id}`,
      metadata: {
        filename: doc.originalFilename,
        deletedByRole: params.actorRole,
      },
    });
  });

  const storage = getStorageProvider();
  await storage.deleteObject(doc.storageKey).catch((cleanupErr) => {
    logger.error('Failed to delete stored document bytes', {
      documentId: doc.id,
      error: cleanupErr instanceof Error ? cleanupErr.message : 'Unknown error',
    });
  });
}

export async function getDashboardSummary(userId: string) {
  const [ownedCount, sharedByMeCount, sharedWithMeCount, recentActivity] =
    await Promise.all([
      prisma.document.count({
        where: {
          ownerId: userId,
          deletedAt: null,
        },
      }),
      prisma.share.count({
        where: {
          ownerId: userId,
          revokedAt: null,
          document: { deletedAt: null },
        },
      }),
      prisma.share.count({
        where: {
          recipientId: userId,
          revokedAt: null,
          document: { deletedAt: null },
        },
      }),
      prisma.auditEvent.findMany({
        where: {
          OR: [
            { actorId: userId },
            { targetUserId: userId },
            { document: { ownerId: userId } },
          ],
        },
        orderBy: { sequence: 'desc' },
        take: 10,
        select: {
          id: true,
          action: true,
          timestamp: true,
          documentId: true,
          metadata: true,
          actor: { select: { id: true, name: true, email: true } },
          targetUser: { select: { id: true, name: true, email: true } },
          document: { select: { id: true, originalFilename: true } },
        },
      }),
    ]);

  return {
    ownedCount,
    sharedByMeCount,
    sharedWithMeCount,
    recentActivity,
  };
}
