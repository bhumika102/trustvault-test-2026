import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getEnv } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/csrf.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  deleteDocument,
  getDashboardSummary,
  getDocumentMetadata,
  listOwnedDocuments,
  listSharedWithMe,
  openDocumentStream,
  uploadDocument,
} from '../services/documentService.js';

const documentIdParamSchema = z.object({
  id: z.string().uuid('Invalid document ID'),
});

function buildContentDisposition(
  disposition: 'inline' | 'attachment',
  filename: string,
): string {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export function createDocumentsRouter(): Router {
  const router = Router();
  const env = getEnv();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: env.MAX_FILE_SIZE_BYTES,
      files: 1,
    },
  });

  router.use(requireAuth);

  router.get('/stats', async (req, res, next) => {
    try {
      const stats = await getDashboardSummary(req.auth!.user.id);
      res.status(200).json(stats);
    } catch (err) {
      next(err);
    }
  });

  router.get('/mine', async (req, res, next) => {
    try {
      const documents = await listOwnedDocuments(req.auth!.user.id);
      res.status(200).json({ documents });
    } catch (err) {
      next(err);
    }
  });

  router.get('/shared', async (req, res, next) => {
    try {
      const documents = await listSharedWithMe(req.auth!.user.id);
      res.status(200).json({ documents });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/',
    requireCsrf,
    upload.single('file'),
    async (req, res, next) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'FILE_REQUIRED', 'A document file is required');
        }

        const idempotencyKey = req.header('X-Idempotency-Key') ?? undefined;
        const document = await uploadDocument({
          ownerId: req.auth!.user.id,
          originalFilename: req.file.originalname,
          claimedMimeType: req.file.mimetype,
          buffer: req.file.buffer,
          idempotencyKey,
        });

        res.status(201).json({ document });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:id', async (req, res, next) => {
    try {
      const { id } = documentIdParamSchema.parse(req.params);
      const document = await getDocumentMetadata({
        documentId: id,
        userId: req.auth!.user.id,
      });
      res.status(200).json({ document });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/view', async (req, res, next) => {
    try {
      const { id } = documentIdParamSchema.parse(req.params);
      const idempotencyKey = req.header('X-Idempotency-Key') ?? undefined;
      const result = await openDocumentStream({
        documentId: id,
        userId: req.auth!.user.id,
        mode: 'view',
        idempotencyKey,
      });

      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('Content-Length', String(result.size));
      res.setHeader(
        'Content-Disposition',
        buildContentDisposition('inline', result.originalFilename),
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
      );
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');

      result.stream.on('error', (err) => {
        if (!res.headersSent) {
          next(err);
        } else {
          res.destroy(err);
        }
      });

      result.stream.pipe(res);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/download', async (req, res, next) => {
    try {
      const { id } = documentIdParamSchema.parse(req.params);
      const idempotencyKey = req.header('X-Idempotency-Key') ?? undefined;
      const result = await openDocumentStream({
        documentId: id,
        userId: req.auth!.user.id,
        mode: 'download',
        idempotencyKey,
      });

      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('Content-Length', String(result.size));
      res.setHeader(
        'Content-Disposition',
        buildContentDisposition('attachment', result.originalFilename),
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');

      result.stream.on('error', (err) => {
        if (!res.headersSent) {
          next(err);
        } else {
          res.destroy(err);
        }
      });

      result.stream.pipe(res);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireCsrf, async (req, res, next) => {
    try {
      const { id } = documentIdParamSchema.parse(req.params);
      const idempotencyKey = req.header('X-Idempotency-Key') ?? undefined;
      await deleteDocument({
        documentId: id,
        actorId: req.auth!.user.id,
        actorRole: req.auth!.user.role,
        idempotencyKey,
      });

      res.status(200).json({ message: 'Document deleted successfully' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
