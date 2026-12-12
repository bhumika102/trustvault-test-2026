import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import {
  listDocumentShares,
  revokeShare,
  shareDocument,
  updateSharePermission,
} from '../services/shareService.js';

const docParamSchema = z.object({
  id: z.string().uuid('Invalid document ID'),
});

const shareParamSchema = z.object({
  id: z.string().uuid('Invalid document ID'),
  shareId: z.string().uuid('Invalid share ID'),
});

const createShareSchema = z.object({
  recipientEmail: z.string().trim().email('Valid recipient email is required').max(254),
  permission: z.enum(['VIEW', 'DOWNLOAD']),
});

const updateShareSchema = z.object({
  permission: z.enum(['VIEW', 'DOWNLOAD']),
});

export function createSharesRouter(): Router {
  const router = Router();

  router.use(requireAuth);

  router.get('/:id/shares', async (req, res, next) => {
    try {
      const { id } = docParamSchema.parse(req.params);
      const result = await listDocumentShares({
        documentId: id,
        actorId: req.auth!.user.id,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/shares', requireCsrf, async (req, res, next) => {
    try {
      const { id } = docParamSchema.parse(req.params);
      const body = createShareSchema.parse(req.body);
      const idempotencyKey = req.header('X-Idempotency-Key') ?? undefined;

      const result = await shareDocument({
        documentId: id,
        actorId: req.auth!.user.id,
        recipientEmail: body.recipientEmail,
        permission: body.permission,
        idempotencyKey,
      });

      const statusCode = result.status === 'created' ? 201 : 200;
      res.status(statusCode).json({
        share: result.share,
        status: result.status,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/shares/:shareId', requireCsrf, async (req, res, next) => {
    try {
      const { id, shareId } = shareParamSchema.parse(req.params);
      const body = updateShareSchema.parse(req.body);
      const idempotencyKey = req.header('X-Idempotency-Key') ?? undefined;

      const share = await updateSharePermission({
        documentId: id,
        shareId,
        actorId: req.auth!.user.id,
        permission: body.permission,
        idempotencyKey,
      });

      res.status(200).json({ share });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/shares/:shareId', requireCsrf, async (req, res, next) => {
    try {
      const { id, shareId } = shareParamSchema.parse(req.params);
      const idempotencyKey = req.header('X-Idempotency-Key') ?? undefined;

      const result = await revokeShare({
        documentId: id,
        shareId,
        actorId: req.auth!.user.id,
        idempotencyKey,
      });

      res.status(200).json({
        message: 'Access revoked immediately',
        ...result,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
