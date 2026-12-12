import type { SharePermission } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { appendAuditEventTx, recordAuditEvent } from './auditService.js';
import { normalizeEmail } from './authService.js';

export interface ShareRecordView {
  id: string;
  documentId: string;
  permission: SharePermission;
  createdAt: Date;
  updatedAt: Date;
  revokedAt: Date | null;
  recipient: {
    id: string;
    name: string;
    email: string;
  };
}

async function assertDocumentOwnerForSharing(params: {
  documentId: string;
  actorId: string;
  endpoint: string;
}) {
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

  if (doc.ownerId !== params.actorId) {
    await recordAuditEvent({
      actorId: params.actorId,
      action: 'ACCESS_DENIED',
      documentId: doc.id,
      metadata: {
        endpoint: params.endpoint,
        reason: 'ONLY_OWNER_CAN_MANAGE_SHARES',
      },
    });

    if (doc.shares.length > 0) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only the document owner can manage sharing permissions',
      );
    }
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');
  }

  return doc;
}

export async function findRegisteredUserByEmail(emailInput: string) {
  const email = normalizeEmail(emailInput);
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'No registered user found with that email');
  }

  return user;
}

export async function listDocumentShares(params: {
  documentId: string;
  actorId: string;
}) {
  await assertDocumentOwnerForSharing({
    documentId: params.documentId,
    actorId: params.actorId,
    endpoint: 'GET /documents/:id/shares',
  });

  const shares = await prisma.share.findMany({
    where: { documentId: params.documentId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      documentId: true,
      permission: true,
      createdAt: true,
      updatedAt: true,
      revokedAt: true,
      recipient: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  return {
    activeShares: shares.filter((s) => s.revokedAt === null),
    revokedShares: shares.filter((s) => s.revokedAt !== null),
  };
}

export async function shareDocument(params: {
  documentId: string;
  actorId: string;
  recipientEmail: string;
  permission: SharePermission;
  idempotencyKey?: string;
}): Promise<{ share: ShareRecordView; status: 'created' | 'updated' | 'unchanged' }> {
  const doc = await assertDocumentOwnerForSharing({
    documentId: params.documentId,
    actorId: params.actorId,
    endpoint: 'POST /documents/:id/shares',
  });

  const recipient = await findRegisteredUserByEmail(params.recipientEmail);
  if (recipient.id === doc.ownerId) {
    throw new AppError(400, 'SELF_SHARE_NOT_ALLOWED', 'You cannot share a document with yourself');
  }

  return prisma.$transaction(async (tx) => {
    const existingActive = await tx.share.findFirst({
      where: {
        documentId: doc.id,
        recipientId: recipient.id,
        revokedAt: null,
      },
      include: {
        recipient: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (existingActive) {
      if (existingActive.permission === params.permission) {
        return {
          share: {
            id: existingActive.id,
            documentId: existingActive.documentId,
            permission: existingActive.permission,
            createdAt: existingActive.createdAt,
            updatedAt: existingActive.updatedAt,
            revokedAt: existingActive.revokedAt,
            recipient: existingActive.recipient,
          },
          status: 'unchanged' as const,
        };
      }

      const updated = await tx.share.update({
        where: { id: existingActive.id },
        data: { permission: params.permission },
        include: {
          recipient: {
            select: { id: true, name: true, email: true },
          },
        },
      });

      await appendAuditEventTx(tx, {
        actorId: params.actorId,
        action: 'SHARE_UPDATE',
        documentId: doc.id,
        targetUserId: recipient.id,
        idempotencyKey: params.idempotencyKey
          ? `share-update:${params.actorId}:${params.idempotencyKey}`
          : null,
        metadata: {
          shareId: updated.id,
          previousPermission: existingActive.permission,
          newPermission: params.permission,
          recipientEmail: recipient.email,
        },
      });

      return {
        share: {
          id: updated.id,
          documentId: updated.documentId,
          permission: updated.permission,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          revokedAt: updated.revokedAt,
          recipient: updated.recipient,
        },
        status: 'updated' as const,
      };
    }

    const created = await tx.share.create({
      data: {
        documentId: doc.id,
        ownerId: doc.ownerId,
        recipientId: recipient.id,
        permission: params.permission,
      },
      include: {
        recipient: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    await appendAuditEventTx(tx, {
      actorId: params.actorId,
      action: 'SHARE_CREATE',
      documentId: doc.id,
      targetUserId: recipient.id,
      idempotencyKey: params.idempotencyKey
        ? `share-create:${params.actorId}:${params.idempotencyKey}`
        : `share-create:${created.id}`,
      metadata: {
        shareId: created.id,
        permission: params.permission,
        recipientEmail: recipient.email,
      },
    });

    return {
      share: {
        id: created.id,
        documentId: created.documentId,
        permission: created.permission,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        revokedAt: created.revokedAt,
        recipient: created.recipient,
      },
      status: 'created' as const,
    };
  });
}

export async function updateSharePermission(params: {
  documentId: string;
  shareId: string;
  actorId: string;
  permission: SharePermission;
  idempotencyKey?: string;
}): Promise<ShareRecordView> {
  await assertDocumentOwnerForSharing({
    documentId: params.documentId,
    actorId: params.actorId,
    endpoint: 'PATCH /documents/:id/shares/:shareId',
  });

  return prisma.$transaction(async (tx) => {
    const share = await tx.share.findUnique({
      where: { id: params.shareId },
      include: {
        recipient: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (!share || share.documentId !== params.documentId || share.revokedAt !== null) {
      throw new AppError(404, 'SHARE_NOT_FOUND', 'Active share not found');
    }

    if (share.permission === params.permission) {
      return {
        id: share.id,
        documentId: share.documentId,
        permission: share.permission,
        createdAt: share.createdAt,
        updatedAt: share.updatedAt,
        revokedAt: share.revokedAt,
        recipient: share.recipient,
      };
    }

    const updated = await tx.share.update({
      where: { id: share.id },
      data: { permission: params.permission },
      include: {
        recipient: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    await appendAuditEventTx(tx, {
      actorId: params.actorId,
      action: 'SHARE_UPDATE',
      documentId: params.documentId,
      targetUserId: share.recipientId,
      idempotencyKey: params.idempotencyKey
        ? `share-patch:${params.actorId}:${params.idempotencyKey}`
        : null,
      metadata: {
        shareId: updated.id,
        previousPermission: share.permission,
        newPermission: params.permission,
        recipientEmail: updated.recipient.email,
      },
    });

    return {
      id: updated.id,
      documentId: updated.documentId,
      permission: updated.permission,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      revokedAt: updated.revokedAt,
      recipient: updated.recipient,
    };
  });
}

export async function revokeShare(params: {
  documentId: string;
  shareId: string;
  actorId: string;
  idempotencyKey?: string;
}): Promise<{ revoked: boolean; alreadyRevoked: boolean }> {
  await assertDocumentOwnerForSharing({
    documentId: params.documentId,
    actorId: params.actorId,
    endpoint: 'DELETE /documents/:id/shares/:shareId',
  });

  return prisma.$transaction(async (tx) => {
    const share = await tx.share.findUnique({
      where: { id: params.shareId },
      include: {
        recipient: {
          select: { id: true, email: true },
        },
      },
    });

    if (!share || share.documentId !== params.documentId) {
      throw new AppError(404, 'SHARE_NOT_FOUND', 'Share not found');
    }

    if (share.revokedAt !== null) {
      return { revoked: true, alreadyRevoked: true };
    }

    const now = new Date();
    await tx.share.update({
      where: { id: share.id },
      data: { revokedAt: now },
    });

    await appendAuditEventTx(tx, {
      actorId: params.actorId,
      action: 'SHARE_REVOKE',
      documentId: params.documentId,
      targetUserId: share.recipientId,
      idempotencyKey: params.idempotencyKey
        ? `share-revoke:${params.actorId}:${params.idempotencyKey}`
        : `share-revoke:${share.id}`,
      metadata: {
        shareId: share.id,
        previousPermission: share.permission,
        recipientEmail: share.recipient.email,
      },
    });

    return { revoked: true, alreadyRevoked: false };
  });
}
