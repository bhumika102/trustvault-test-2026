import { AuditAction } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  getLatestAuditHash,
  listScopedAuditEvents,
  verifyAuditChain,
} from '../services/auditService.js';

const auditQuerySchema = z.object({
  action: z.nativeEnum(AuditAction).optional(),
  documentId: z.string().uuid('Invalid document ID').optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export function createAuditRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const query = auditQuerySchema.parse(req.query);
      const events = await listScopedAuditEvents({
        requesterId: req.auth!.user.id,
        requesterRole: req.auth!.user.role,
        action: query.action,
        documentId: query.documentId,
        limit: query.limit,
      });

      res.status(200).json({ events });
    } catch (err) {
      next(err);
    }
  });

  router.get('/verify', async (req, res, next) => {
    try {
      const isAdmin = req.auth!.user.role === 'ADMIN';
      const verification = await verifyAuditChain();

      if (!isAdmin) {
        // Non-admin users receive verification status only, with no cross-tenant counts, hashes, or sequences
        res.status(200).json({
          valid: verification.valid,
          scope: 'ledger',
          checkedAt: new Date().toISOString(),
        });
        return;
      }

      const latestEventHash = await getLatestAuditHash();
      res.status(200).json({
        valid: verification.valid,
        scope: 'global',
        totalEvents: verification.totalEvents,
        verifiedEvents: verification.verifiedEvents,
        latestEventHash,
        checkedAt: new Date().toISOString(),
        ...(verification.brokenAtSequence
          ? { brokenAtSequence: verification.brokenAtSequence }
          : {}),
        ...(verification.reason ? { reason: verification.reason } : {}),
        ...(verification.brokenAtEventId
          ? { brokenAtEventId: verification.brokenAtEventId }
          : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
