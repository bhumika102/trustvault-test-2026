import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetEnvCache } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { uploadDocument } from '../src/services/documentService.js';
import {
  getStorageProvider,
  resetStorageProviderCache,
} from '../src/services/storageService.js';
import { resetDatabaseForTests } from './helpers/db.js';

const SAMPLE_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'utf8',
);

describe('PostgreSQL Private Document Storage Provider (STORAGE_DRIVER=postgres)', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_DRIVER = 'postgres';
    resetEnvCache();
    resetStorageProviderCache();
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetDatabaseForTests();
  });

  afterAll(async () => {
    process.env.STORAGE_DRIVER = 'local';
    resetEnvCache();
    resetStorageProviderCache();
    await resetDatabaseForTests();
    await prisma.$disconnect();
  });

  async function createUser(name: string, email: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({
      name,
      email,
      password: 'StrongPassword!2026',
    });
    expect(res.status).toBe(201);
    return {
      agent,
      user: res.body.user as { id: string; email: string; name: string },
      csrfToken: res.body.csrfToken as string,
    };
  }

  it('stores bytes in DocumentBlob, streams view/download, and purges blob on deletion', async () => {
    const hari = await createUser('Hari', 'hari-pg@example.com');

    const uploadRes = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', SAMPLE_PDF, {
        filename: 'pg-report.pdf',
        contentType: 'application/pdf',
      });
    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.document.id as string;

    // Verify Document + DocumentBlob exist in PostgreSQL
    const dbDoc = await prisma.document.findUnique({ where: { id: docId } });
    expect(dbDoc).not.toBeNull();
    const blob = await prisma.documentBlob.findUnique({
      where: { storageKey: dbDoc!.storageKey },
    });
    expect(blob).not.toBeNull();
    expect(blob!.size).toBe(SAMPLE_PDF.length);
    expect(Buffer.compare(Buffer.from(blob!.data), SAMPLE_PDF)).toBe(0);

    // Retrieve via /view and /download
    const viewRes = await hari.agent.get(`/api/documents/${docId}/view`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers['cache-control']).toContain('no-store');
    expect(Buffer.compare(Buffer.from(viewRes.body), SAMPLE_PDF)).toBe(0);

    const dlRes = await hari.agent.get(`/api/documents/${docId}/download`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-disposition']).toContain('attachment');
    expect(Buffer.compare(Buffer.from(dlRes.body), SAMPLE_PDF)).toBe(0);

    // Delete document -> soft-deletes Document and permanently deletes DocumentBlob bytes
    const delRes = await hari.agent
      .delete(`/api/documents/${docId}`)
      .set('X-CSRF-Token', hari.csrfToken);
    expect(delRes.status).toBe(200);

    const deletedDoc = await prisma.document.findUnique({ where: { id: docId } });
    expect(deletedDoc?.deletedAt).not.toBeNull();
    const deletedBlob = await prisma.documentBlob.findUnique({
      where: { storageKey: dbDoc!.storageKey },
    });
    expect(deletedBlob).toBeNull();
  });

  it('enforces authorization, VIEW vs DOWNLOAD, and immediate revocation with PostgreSQL storage', async () => {
    const hari = await createUser('Hari', 'hari-pg-auth@example.com');
    const bhumi = await createUser('Bhumi', 'bhumi-pg-auth@example.com');
    const stranger = await createUser('Stranger', 'stranger-pg-auth@example.com');

    const uploadRes = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', SAMPLE_PDF, {
        filename: 'confidential.pdf',
        contentType: 'application/pdf',
      });
    const docId = uploadRes.body.document.id as string;

    // Stranger cannot view or download
    expect((await stranger.agent.get(`/api/documents/${docId}`)).status).toBe(404);
    expect((await stranger.agent.get(`/api/documents/${docId}/view`)).status).toBe(404);
    expect((await stranger.agent.get(`/api/documents/${docId}/download`)).status).toBe(404);

    // Share VIEW permission with Bhumi
    const shareRes = await hari.agent
      .post(`/api/documents/${docId}/shares`)
      .set('X-CSRF-Token', hari.csrfToken)
      .send({ recipientEmail: bhumi.user.email, permission: 'VIEW' });
    expect(shareRes.status).toBe(201);
    const shareId = shareRes.body.share.id as string;

    // Bhumi can view but cannot download
    expect((await bhumi.agent.get(`/api/documents/${docId}/view`)).status).toBe(200);
    expect((await bhumi.agent.get(`/api/documents/${docId}/download`)).status).toBe(403);

    // Revoke immediately -> Bhumi is blocked across all endpoints
    const revokeRes = await hari.agent
      .delete(`/api/documents/${docId}/shares/${shareId}`)
      .set('X-CSRF-Token', hari.csrfToken);
    expect(revokeRes.status).toBe(200);

    expect((await bhumi.agent.get(`/api/documents/${docId}`)).status).toBe(404);
    expect((await bhumi.agent.get(`/api/documents/${docId}/view`)).status).toBe(404);
    expect((await bhumi.agent.get(`/api/documents/${docId}/download`)).status).toBe(404);
  });

  it('cleans up DocumentBlob with zero orphaned bytes when DB transaction fails during upload', async () => {
    // Nonexistent ownerId passes file validation and putObject, then fails PostgreSQL FK constraint inside $transaction
    await expect(
      uploadDocument({
        ownerId: '00000000-0000-0000-0000-000000000000',
        originalFilename: 'rollback.pdf',
        claimedMimeType: 'application/pdf',
        buffer: SAMPLE_PDF,
      }),
    ).rejects.toThrow();

    // Neither Document nor DocumentBlob may remain
    expect(await prisma.document.count()).toBe(0);
    expect(await prisma.documentBlob.count()).toBe(0);
  });

  it('rejects oversized uploads (>10 MB) and returns 404 OBJECT_NOT_FOUND for missing blobs', async () => {
    const hari = await createUser('Hari', 'hari-pg-limits@example.com');

    const overBuf = Buffer.alloc(10 * 1024 * 1024 + 512, 0x41);
    const overRes = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', overBuf, { filename: 'too-big.txt', contentType: 'text/plain' });
    expect(overRes.status).toBe(400);

    const provider = getStorageProvider();
    await expect(provider.getObjectStream('docs/u1/missing.pdf')).rejects.toMatchObject({
      statusCode: 404,
      code: 'OBJECT_NOT_FOUND',
    });
  });
});
