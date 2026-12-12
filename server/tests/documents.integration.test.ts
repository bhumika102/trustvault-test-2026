import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetEnvCache } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { resetStorageProviderCache } from '../src/services/storageService.js';
import { resetDatabaseForTests } from './helpers/db.js';

const MINIMAL_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'utf8',
);

const TEST_STORAGE_DIR = path.resolve(process.cwd(), 'storage-test-docs');

describe('Private Documents & Storage Integration (Phase 3)', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_STORAGE_PATH = './storage-test-docs';
    resetEnvCache();
    resetStorageProviderCache();
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetDatabaseForTests();
    await fs.rm(TEST_STORAGE_DIR, { recursive: true, force: true });
  });

  afterAll(async () => {
    await resetDatabaseForTests();
    await fs.rm(TEST_STORAGE_DIR, { recursive: true, force: true });
    await prisma.$disconnect();
  });

  async function registerAndLogin(name: string, email: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({
      name,
      email,
      password: 'StrongPassword!2026',
    });
    expect(res.status).toBe(201);
    return {
      agent,
      user: res.body.user as { id: string; email: string },
      csrfToken: res.body.csrfToken as string,
    };
  }

  it('uploads a valid PDF privately, lists it, streams view/download, and deletes it', async () => {
    const alice = await registerAndLogin('Alice', 'alice-doc@example.com');

    const uploadRes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', MINIMAL_PDF, {
        filename: '../../etc/passwd/secret-report.pdf',
        contentType: 'application/pdf',
      });

    expect(uploadRes.status).toBe(201);
    const doc = uploadRes.body.document;
    expect(doc.originalFilename).toBe('secret-report.pdf');
    expect(doc.mimeType).toBe('application/pdf');
    expect(doc.storageKey).toBeUndefined();

    // Verify stored on disk under generated UUID key, never original filename
    const dbDoc = await prisma.document.findUnique({ where: { id: doc.id } });
    expect(dbDoc).not.toBeNull();
    expect(dbDoc!.storedFilename).toMatch(/^[0-9a-f-]+\.pdf$/);
    expect(dbDoc!.storageKey).toBe(`docs/${alice.user.id}/${dbDoc!.storedFilename}`);

    const listRes = await alice.agent.get('/api/documents/mine');
    expect(listRes.status).toBe(200);
    expect(listRes.body.documents).toHaveLength(1);

    const viewRes = await alice.agent.get(`/api/documents/${doc.id}/view`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers['content-disposition']).toContain('inline');
    expect(viewRes.headers['cache-control']).toContain('no-store');
    expect(viewRes.headers['x-content-type-options']).toBe('nosniff');

    const dlRes = await alice.agent.get(`/api/documents/${doc.id}/download`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-disposition']).toContain('attachment');

    const delRes = await alice.agent
      .delete(`/api/documents/${doc.id}`)
      .set('X-CSRF-Token', alice.csrfToken);
    expect(delRes.status).toBe(200);

    const afterDel = await alice.agent.get(`/api/documents/${doc.id}`);
    expect(afterDel.status).toBe(404);
  });

  it('rejects disguised executable/binary uploaded as .pdf or .txt and rejects .html/.svg', async () => {
    const alice = await registerAndLogin('Alice', 'alice-bad@example.com');

    // MZ executable bytes disguised as .pdf
    const fakePdf = Buffer.from('MZ\x90\x00\x03\x00\x00\x00disguised-exe', 'binary');
    const badPdfRes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', fakePdf, {
        filename: 'invoice.pdf',
        contentType: 'application/pdf',
      });
    expect(badPdfRes.status).toBe(400);

    // HTML file must be rejected
    const htmlRes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'xss.html',
        contentType: 'text/html',
      });
    expect(htmlRes.status).toBe(400);

    // Binary PDF disguised as .txt must be rejected
    const pdfAsTxtRes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', MINIMAL_PDF, {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });
    expect(pdfAsTxtRes.status).toBe(400);
  });

  it('isolates documents between users (G1 & G4): non-owner cannot view, download, or delete', async () => {
    const alice = await registerAndLogin('Alice', 'alice-iso@example.com');
    const bob = await registerAndLogin('Bob', 'bob-iso@example.com');

    const uploadRes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', MINIMAL_PDF, {
        filename: 'confidential.pdf',
        contentType: 'application/pdf',
      });
    const docId = uploadRes.body.document.id as string;

    const bobList = await bob.agent.get('/api/documents/mine');
    expect(bobList.body.documents).toHaveLength(0);

    const bobMeta = await bob.agent.get(`/api/documents/${docId}`);
    expect(bobMeta.status).toBe(404);

    const bobView = await bob.agent.get(`/api/documents/${docId}/view`);
    expect(bobView.status).toBe(404);

    const bobDownload = await bob.agent.get(`/api/documents/${docId}/download`);
    expect(bobDownload.status).toBe(404);

    const bobDelete = await bob.agent
      .delete(`/api/documents/${docId}`)
      .set('X-CSRF-Token', bob.csrfToken);
    expect(bobDelete.status).toBe(404);

    // Confirm document still exists for Alice
    const aliceMeta = await alice.agent.get(`/api/documents/${docId}`);
    expect(aliceMeta.status).toBe(200);
  });
});
