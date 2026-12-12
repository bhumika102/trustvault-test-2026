import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetEnvCache } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { getStorageProvider, resetStorageProviderCache } from '../src/services/storageService.js';
import { resetDatabaseForTests } from './helpers/db.js';

const VALID_TEXT = Buffer.from('Confidential quarterly review notes.', 'utf8');
const TEST_STORAGE_DIR = path.resolve(process.cwd(), 'storage-test-edge');

describe('Security Edge Cases, IDOR, Session Expiry & Storage Hardening', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_STORAGE_PATH = './storage-test-edge';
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

  it('rejects unauthenticated access across all protected API routes with 401', async () => {
    const fakeId = '11111111-1111-4111-8111-111111111111';
    const routes: Array<[string, 'get' | 'post' | 'patch' | 'delete']> = [
      ['/api/documents/stats', 'get'],
      ['/api/documents/mine', 'get'],
      ['/api/documents/shared', 'get'],
      [`/api/documents/${fakeId}`, 'get'],
      [`/api/documents/${fakeId}/view`, 'get'],
      [`/api/documents/${fakeId}/download`, 'get'],
      [`/api/documents/${fakeId}/shares`, 'get'],
      ['/api/users/lookup?email=a@b.com', 'get'],
      ['/api/audit', 'get'],
      ['/api/audit/verify', 'get'],
      ['/api/documents', 'post'],
      [`/api/documents/${fakeId}/shares`, 'post'],
      [`/api/documents/${fakeId}`, 'delete'],
    ];

    for (const [url, method] of routes) {
      const res = await request(app)[method](url);
      expect(res.status, `Expected 401 for ${method.toUpperCase()} ${url}`).toBe(401);
    }
  });

  it('prevents cross-document shareId IDOR and cross-user session revocation IDOR', async () => {
    const alice = await createUser('Alice', 'alice-idor@example.com');
    const bob = await createUser('Bob', 'bob-idor@example.com');
    const carol = await createUser('Carol', 'carol-idor@example.com');

    // Alice uploads Doc A and shares with Bob
    const docARes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', VALID_TEXT, { filename: 'docA.txt', contentType: 'text/plain' });
    const docAId = docARes.body.document.id as string;

    const shareARes = await alice.agent
      .post(`/api/documents/${docAId}/shares`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: bob.user.email, permission: 'VIEW' });
    const shareAId = shareARes.body.share.id as string;

    // Carol uploads Doc B and tries to revoke/patch Alice's shareAId via Doc B's URL
    const docBRes = await carol.agent
      .post('/api/documents')
      .set('X-CSRF-Token', carol.csrfToken)
      .attach('file', VALID_TEXT, { filename: 'docB.txt', contentType: 'text/plain' });
    const docBId = docBRes.body.document.id as string;

    const crossDocPatch = await carol.agent
      .patch(`/api/documents/${docBId}/shares/${shareAId}`)
      .set('X-CSRF-Token', carol.csrfToken)
      .send({ permission: 'DOWNLOAD' });
    expect(crossDocPatch.status).toBe(404);

    const crossDocDelete = await carol.agent
      .delete(`/api/documents/${docBId}/shares/${shareAId}`)
      .set('X-CSRF-Token', carol.csrfToken);
    expect(crossDocDelete.status).toBe(404);

    // Carol tries to revoke Alice's active session ID
    const aliceSessions = await alice.agent.get('/api/auth/sessions');
    const aliceSessionId = aliceSessions.body.sessions[0].id as string;

    const hijackSession = await carol.agent
      .delete(`/api/auth/sessions/${aliceSessionId}`)
      .set('X-CSRF-Token', carol.csrfToken);
    expect(hijackSession.status).toBe(404);

    // Alice's session must still be active
    expect((await alice.agent.get('/api/auth/me')).status).toBe(200);
  });

  it('rejects expired sessions and revokes other sessions on password change', async () => {
    const alice1 = await createUser('Alice', 'alice-exp@example.com');

    // Second login creates a second session
    const alice2 = request.agent(app);
    const login2 = await alice2.post('/api/auth/login').send({
      email: alice1.user.email,
      password: 'StrongPassword!2026',
    });
    expect(login2.status).toBe(200);
    const csrf2 = login2.body.csrfToken as string;

    // Changing password via session 2 must revoke session 1
    const pwRes = await alice2
      .post('/api/auth/change-password')
      .set('X-CSRF-Token', csrf2)
      .send({
        currentPassword: 'StrongPassword!2026',
        newPassword: 'NewStrongPassword!2026',
      });
    expect(pwRes.status).toBe(200);

    expect((await alice1.agent.get('/api/auth/me')).status).toBe(401);
    expect((await alice2.get('/api/auth/me')).status).toBe(200);

    // Force-expire session 2 in DB and verify immediate rejection
    await prisma.session.updateMany({
      where: { userId: alice1.user.id },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });
    expect((await alice2.get('/api/auth/me')).status).toBe(401);
  });

  it('rejects empty files and prevents path traversal in storage layer', async () => {
    const alice = await createUser('Alice', 'alice-storage@example.com');

    const emptyRes = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', Buffer.alloc(0), { filename: 'empty.txt', contentType: 'text/plain' });
    expect(emptyRes.status).toBe(400);

    const storage = getStorageProvider();
    await expect(
      storage.putObject({
        key: '../../outside-root.txt',
        body: VALID_TEXT,
        contentType: 'text/plain',
      }),
    ).rejects.toThrow();

    await expect(storage.getObjectStream('../server.js')).rejects.toThrow();
  });

  it('isolates dashboard statistics strictly per user', async () => {
    const alice = await createUser('Alice', 'alice-stats@example.com');
    const bob = await createUser('Bob', 'bob-stats@example.com');

    const upload = await alice.agent
      .post('/api/documents')
      .set('X-CSRF-Token', alice.csrfToken)
      .attach('file', VALID_TEXT, { filename: 'notes.txt', contentType: 'text/plain' });
    const docId = upload.body.document.id as string;

    await alice.agent
      .post(`/api/documents/${docId}/shares`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: bob.user.email, permission: 'VIEW' });

    const aliceStats = await alice.agent.get('/api/documents/stats');
    expect(aliceStats.body).toMatchObject({
      ownedCount: 1,
      sharedByMeCount: 1,
      sharedWithMeCount: 0,
    });

    const bobStats = await bob.agent.get('/api/documents/stats');
    expect(bobStats.body).toMatchObject({
      ownedCount: 0,
      sharedByMeCount: 0,
      sharedWithMeCount: 1,
    });
  });
});
