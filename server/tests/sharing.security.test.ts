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

const TEST_STORAGE_DIR = path.resolve(process.cwd(), 'storage-test-sharing');

describe('Sharing, Permissions & Immediate Revocation (G1, G2, G3, G4)', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_STORAGE_PATH = './storage-test-sharing';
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

  async function uploadPdf(
    owner: Awaited<ReturnType<typeof createUser>>,
    filename = 'policy.pdf',
  ) {
    const res = await owner.agent
      .post('/api/documents')
      .set('X-CSRF-Token', owner.csrfToken)
      .attach('file', MINIMAL_PDF, {
        filename,
        contentType: 'application/pdf',
      });
    expect(res.status).toBe(201);
    return res.body.document as { id: string; originalFilename: string };
  }

  it('G3: enforces VIEW vs DOWNLOAD permissions and dynamic permission changes', async () => {
    const alice = await createUser('Alice', 'alice-g3@example.com');
    const bob = await createUser('Bob', 'bob-g3@example.com');
    const doc = await uploadPdf(alice);

    // Owner looks up Bob by email (no internal user ID exposed)
    const lookup = await alice.agent.get('/api/users/lookup?email=BOB-G3@example.com');
    expect(lookup.status).toBe(200);
    expect(lookup.body.user).toEqual({
      name: 'Bob',
      email: bob.user.email,
    });
    expect(lookup.body.user.id).toBeUndefined();

    // Share with VIEW permission
    const shareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: bob.user.email, permission: 'VIEW' });
    expect(shareRes.status).toBe(201);
    const shareId = shareRes.body.share.id as string;

    // Bob sees document in Shared With Me
    const sharedList = await bob.agent.get('/api/documents/shared');
    expect(sharedList.status).toBe(200);
    expect(sharedList.body.documents).toHaveLength(1);
    expect(sharedList.body.documents[0].permission).toBe('VIEW');

    // Bob CAN view
    const bobView = await bob.agent.get(`/api/documents/${doc.id}/view`);
    expect(bobView.status).toBe(200);

    // Bob CANNOT download (G3)
    const bobDownloadDenied = await bob.agent.get(`/api/documents/${doc.id}/download`);
    expect(bobDownloadDenied.status).toBe(403);
    expect(bobDownloadDenied.body.error.code).toBe('DOWNLOAD_FORBIDDEN');

    // Alice upgrades Bob to DOWNLOAD
    const upgradeRes = await alice.agent
      .patch(`/api/documents/${doc.id}/shares/${shareId}`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ permission: 'DOWNLOAD' });
    expect(upgradeRes.status).toBe(200);
    expect(upgradeRes.body.share.permission).toBe('DOWNLOAD');

    // Bob CAN now download
    const bobDownloadOk = await bob.agent.get(`/api/documents/${doc.id}/download`);
    expect(bobDownloadOk.status).toBe(200);

    // Alice downgrades Bob back to VIEW
    const downgradeRes = await alice.agent
      .patch(`/api/documents/${doc.id}/shares/${shareId}`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ permission: 'VIEW' });
    expect(downgradeRes.status).toBe(200);

    // Bob is immediately blocked from downloading again
    const bobDownloadBlockedAgain = await bob.agent.get(
      `/api/documents/${doc.id}/download`,
    );
    expect(bobDownloadBlockedAgain.status).toBe(403);
  });

  it('G2: immediately revokes access across all endpoints without cached bypass', async () => {
    const alice = await createUser('Alice', 'alice-g2@example.com');
    const bob = await createUser('Bob', 'bob-g2@example.com');
    const doc = await uploadPdf(alice);

    const shareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: bob.user.email, permission: 'DOWNLOAD' });
    const shareId = shareRes.body.share.id as string;

    // Confirm Bob has access first
    expect((await bob.agent.get(`/api/documents/${doc.id}`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(200);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(200);

    // Revoke immediately
    const revokeRes = await alice.agent
      .delete(`/api/documents/${doc.id}/shares/${shareId}`)
      .set('X-CSRF-Token', alice.csrfToken);
    expect(revokeRes.status).toBe(200);

    // Every endpoint must immediately block Bob
    expect((await bob.agent.get(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await bob.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(404);
    expect((await bob.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(404);
    expect((await bob.agent.get('/api/documents/shared')).body.documents).toHaveLength(0);
  });

  it('G4 & G1: prevents recipients and strangers from sharing, escalating, revoking, or deleting', async () => {
    const alice = await createUser('Alice', 'alice-g4@example.com');
    const bob = await createUser('Bob', 'bob-g4@example.com');
    const eve = await createUser('Eve', 'eve-g4@example.com');
    const doc = await uploadPdf(alice);

    // Alice shares DOWNLOAD with Bob
    const shareRes = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: bob.user.email, permission: 'DOWNLOAD' });
    const bobShareId = shareRes.body.share.id as string;

    // Bob (a DOWNLOAD recipient) tries to list shares, re-share to Eve, revoke, or delete
    const bobListShares = await bob.agent.get(`/api/documents/${doc.id}/shares`);
    expect(bobListShares.status).toBe(403);

    const bobReshare = await bob.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', bob.csrfToken)
      .send({ recipientEmail: eve.user.email, permission: 'VIEW' });
    expect(bobReshare.status).toBe(403);

    const bobPatchShare = await bob.agent
      .patch(`/api/documents/${doc.id}/shares/${bobShareId}`)
      .set('X-CSRF-Token', bob.csrfToken)
      .send({ permission: 'VIEW' });
    expect(bobPatchShare.status).toBe(403);

    const bobRevoke = await bob.agent
      .delete(`/api/documents/${doc.id}/shares/${bobShareId}`)
      .set('X-CSRF-Token', bob.csrfToken);
    expect(bobRevoke.status).toBe(403);

    const bobDelete = await bob.agent
      .delete(`/api/documents/${doc.id}`)
      .set('X-CSRF-Token', bob.csrfToken);
    expect(bobDelete.status).toBe(403);

    // Eve (stranger) gets 404 (never discovers document existence)
    const eveShareAttempt = await eve.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', eve.csrfToken)
      .send({ recipientEmail: eve.user.email, permission: 'DOWNLOAD' });
    expect(eveShareAttempt.status).toBe(404);

    // Alice cannot self-share
    const selfShare = await alice.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientEmail: alice.user.email, permission: 'VIEW' });
    expect(selfShare.status).toBe(400);
  });
});
