import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetEnvCache } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { GENESIS_HASH } from '../src/services/auditService.js';
import { resetStorageProviderCache } from '../src/services/storageService.js';
import { resetDatabaseForTests } from './helpers/db.js';

const MINIMAL_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'utf8',
);

const TEST_STORAGE_DIR = path.resolve(process.cwd(), 'storage-test-audit');

describe('Audit Logging, Hash-Chain Integrity & Scope Isolation (G5)', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_STORAGE_PATH = './storage-test-audit';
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

  it('G5: records exact hash-chained audit events and passes /api/audit/verify', async () => {
    const alice = await createUser('Alice', 'alice-g5@example.com');
    const bob = await createUser('Bob', 'bob-g5@example.com');

    // Failed login attempt must produce AUTH_LOGIN_FAILURE
    const badLogin = await request(app).post('/api/auth/login').send({
      email: bob.user.email,
      password: 'WrongPassword!2026',
    });
    expect(badLogin.status).toBe(401);

    // Upload document with idempotency key
    const uploadRes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .set('X-Idempotency-Key', 'upload-key-1')
      .attach('file', MINIMAL_PDF, {
        filename: 'audit-doc.pdf',
        contentType: 'application/pdf',
      });
    expect(uploadRes.status).toBe(201);
    const docId = uploadRes.body.document.id as string;

    // Share -> View -> Denied Download -> Revoke -> Delete
    const shareRes = await alice.agent
      .post(`/api/documents/${docId}/shares`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: bob.user.email, permission: 'VIEW' });
    const shareId = shareRes.body.share.id as string;

    await bob.agent
      .get(`/api/documents/${docId}/view`)
      .set('X-Idempotency-Key', 'view-1');
    // Retry with same idempotency key must NOT create a duplicate DOCUMENT_VIEW
    await bob.agent
      .get(`/api/documents/${docId}/view`)
      .set('X-Idempotency-Key', 'view-1');

    await bob.agent.get(`/api/documents/${docId}/download`);

    await alice.agent
      .delete(`/api/documents/${docId}/shares/${shareId}`)
      .set('X-CSRF-Token', alice.csrfToken);
    // Idempotent second revoke must NOT duplicate SHARE_REVOKE
    await alice.agent
      .delete(`/api/documents/${docId}/shares/${shareId}`)
      .set('X-CSRF-Token', alice.csrfToken);

    await alice.agent
      .delete(`/api/documents/${docId}`)
      .set('X-CSRF-Token', alice.csrfToken);

    // Verify hash chain via API (non-admin receives safe verification status only)
    const verifyRes = await alice.agent.get('/api/audit/verify');
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);
    expect(verifyRes.body.scope).toBe('ledger');
    expect(verifyRes.body.totalEvents).toBeUndefined();
    expect(verifyRes.body.latestEventHash).toBeUndefined();

    // Admin receives full verification telemetry
    const admin = await createUser('Admin', 'admin-g5@example.com');
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'ADMIN' },
    });
    const adminVerifyRes = await admin.agent.get('/api/audit/verify');
    expect(adminVerifyRes.status).toBe(200);
    expect(adminVerifyRes.body.valid).toBe(true);
    expect(adminVerifyRes.body.scope).toBe('global');
    expect(adminVerifyRes.body.totalEvents).toBe(adminVerifyRes.body.verifiedEvents);
    expect(adminVerifyRes.body.totalEvents).toBeGreaterThan(0);
    expect(typeof adminVerifyRes.body.latestEventHash).toBe('string');

    // Verify exact counts in DB
    const events = await prisma.auditEvent.findMany({
      orderBy: { sequence: 'asc' },
    });
    expect(events[0]?.previousHash).toBe(GENESIS_HASH);
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i]?.previousHash).toBe(events[i - 1]?.eventHash);
    }

    const viewEvents = events.filter((e) => e.action === 'DOCUMENT_VIEW');
    expect(viewEvents).toHaveLength(1);

    const revokeEvents = events.filter((e) => e.action === 'SHARE_REVOKE');
    expect(revokeEvents).toHaveLength(1);

    const deniedEvents = events.filter((e) => e.action === 'ACCESS_DENIED');
    expect(deniedEvents).toHaveLength(1);

    const deleteEvents = events.filter((e) => e.action === 'DOCUMENT_DELETE');
    expect(deleteEvents).toHaveLength(1);
  });

  it('G5: enforces append-only AuditEvent at PostgreSQL trigger level', async () => {
    await createUser('Alice', 'alice-append@example.com');

    const latest = await prisma.auditEvent.findFirst({
      orderBy: { sequence: 'desc' },
    });
    expect(latest).not.toBeNull();

    // Direct SQL UPDATE must be rejected by PostgreSQL trigger
    await expect(
      prisma.$executeRaw`UPDATE "AuditEvent" SET "previousHash" = ${'a'.repeat(64)} WHERE "id" = ${latest!.id}::uuid`,
    ).rejects.toThrow(/append-only/i);

    // Direct SQL DELETE must be rejected by PostgreSQL trigger
    await expect(
      prisma.$executeRaw`DELETE FROM "AuditEvent" WHERE "id" = ${latest!.id}::uuid`,
    ).rejects.toThrow(/append-only/i);
  });

  it('isolates scoped audit history between unrelated users', async () => {
    const alice = await createUser('Alice', 'alice-scope@example.com');
    const bob = await createUser('Bob', 'bob-scope@example.com');

    await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', MINIMAL_PDF, {
        filename: 'alice-private.pdf',
        contentType: 'application/pdf',
      });

    // Bob's audit view must NOT contain Alice's registration or Alice's private upload
    const bobAuditRes = await bob.agent.get('/api/audit');
    expect(bobAuditRes.status).toBe(200);
    const bobEvents = bobAuditRes.body.events as Array<{
      actorId: string | null;
      action: string;
    }>;

    expect(bobEvents.every((e) => e.actorId === bob.user.id)).toBe(true);
    expect(bobEvents.some((e) => e.action === 'DOCUMENT_UPLOAD')).toBe(false);
  });

  it('does not expose PATCH or DELETE endpoints on /api/audit', async () => {
    const alice = await createUser('Alice', 'alice-ro@example.com');

    const delRes = await alice.agent
      .delete('/api/audit/00000000-0000-0000-0000-000000000000')
      .set('X-CSRF-Token', alice.csrfToken);
    expect(delRes.status).toBe(404);

    const patchRes = await alice.agent
      .patch('/api/audit/00000000-0000-0000-0000-000000000000')
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ action: 'AUTH_LOGOUT' });
    expect(patchRes.status).toBe(404);
  });
});
