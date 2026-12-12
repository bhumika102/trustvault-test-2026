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

// Minimal valid 1x1 transparent PNG
const MINIMAL_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

/** Builds a valid stored (uncompressed) ZIP archive for synthetic OOXML/ZIP tests. */
function buildStoredZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.from(entry.content, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(0, 8); // stored (no compression)
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const localRecord = Buffer.concat([localHeader, nameBuf, dataBuf]);
    localParts.push(localRecord);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0); // PK\x01\x02
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0, 8);
    cdHeader.writeUInt16LE(0, 10);
    cdHeader.writeUInt16LE(0, 12);
    cdHeader.writeUInt16LE(0, 14);
    cdHeader.writeUInt32LE(0, 16);
    cdHeader.writeUInt32LE(dataBuf.length, 20);
    cdHeader.writeUInt32LE(dataBuf.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE(0, 38);
    cdHeader.writeUInt32LE(offset, 42);

    cdParts.push(Buffer.concat([cdHeader, nameBuf]));
    offset += localRecord.length;
  }

  const cdBuffer = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // PK\x05\x06
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuffer, eocd]);
}

const VALID_DOCX_ARCHIVE = buildStoredZip([
  { name: '[Content_Types].xml', content: '<Types></Types>' },
  { name: '_rels/.rels', content: '<Relationships></Relationships>' },
  { name: 'word/document.xml', content: '<w:document></w:document>' },
]);

const ARBITRARY_ZIP_AS_DOCX = buildStoredZip([
  { name: 'payload.txt', content: 'not a word document' },
]);

const PARTIAL_ZIP_AS_DOCX = buildStoredZip([
  { name: '[Content_Types].xml', content: '<Types></Types>' },
  { name: '_rels/.rels', content: '<Relationships></Relationships>' },
]);

const TEST_STORAGE_DIR = path.resolve(process.cwd(), 'storage-test-sec-audit');

describe('Comprehensive Security Audit Suite (G1-G5 & Fixes 1-5)', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_DRIVER = 'local';
    process.env.LOCAL_STORAGE_PATH = './storage-test-sec-audit';
    resetEnvCache();
    resetStorageProviderCache();
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetDatabaseForTests();
    await fs.rm(TEST_STORAGE_DIR, { recursive: true, force: true });
  });

  afterAll(async () => {
    delete process.env.ENABLE_RATE_LIMIT_TEST;
    delete process.env.AUTH_RATE_LIMIT_MAX;
    delete process.env.USER_LOOKUP_RATE_LIMIT_MAX;
    resetEnvCache();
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
      user: res.body.user as { id: string; email: string; name: string; role: string },
      csrfToken: res.body.csrfToken as string,
      cookies: res.headers['set-cookie'] as string[],
    };
  }

  async function uploadPdf(
    owner: Awaited<ReturnType<typeof createUser>>,
    filename = 'audit-sample.pdf',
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

  it('G1: enforces server-side authorization across every document route and rejects malformed UUIDs', async () => {
    const hari = await createUser('Hari', 'hari-g1@example.com');
    const stranger = await createUser('Stranger', 'stranger-g1@example.com');
    const doc = await uploadPdf(hari, 'hari-secret.pdf');

    expect((await stranger.agent.get(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await stranger.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(404);
    expect((await stranger.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(404);
    expect((await stranger.agent.get(`/api/documents/${doc.id}/shares`)).status).toBe(404);
    expect(
      (
        await stranger.agent
          .post(`/api/documents/${doc.id}/shares`)
          .set('X-CSRF-Token', stranger.csrfToken)
          .send({ recipientEmail: stranger.user.email, permission: 'DOWNLOAD' })
      ).status,
    ).toBe(404);
    expect(
      (
        await stranger.agent
          .delete(`/api/documents/${doc.id}`)
          .set('X-CSRF-Token', stranger.csrfToken)
      ).status,
    ).toBe(404);

    expect((await stranger.agent.get('/api/documents/not-a-uuid/view')).status).toBe(400);
    expect((await stranger.agent.get('/api/documents/mine')).body.documents).toHaveLength(0);
    expect((await stranger.agent.get('/api/documents/shared')).body.documents).toHaveLength(0);
  });

  it('G2 & G3: blocks VIEW-only users on GET/HEAD download, query param tricks, and revokes immediately', async () => {
    const hari = await createUser('Hari', 'hari-g23@example.com');
    const bhumi = await createUser('Bhumi', 'bhumi-g23@example.com');
    const doc = await uploadPdf(hari, 'contract.pdf');

    const shareRes = await hari.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', hari.csrfToken)
      .send({ recipientEmail: bhumi.user.email, permission: 'VIEW' });
    expect(shareRes.status).toBe(201);
    const shareId = shareRes.body.share.id as string;

    const viewRes = await bhumi.agent.get(
      `/api/documents/${doc.id}/view?download=true&disposition=attachment`,
    );
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers['content-disposition']).toMatch(/^inline;/);
    expect(viewRes.headers['cache-control']).toContain('no-store');

    const dlGet = await bhumi.agent.get(`/api/documents/${doc.id}/download`);
    expect(dlGet.status).toBe(403);
    expect(dlGet.body.error.code).toBe('DOWNLOAD_FORBIDDEN');

    const dlHead = await bhumi.agent.head(`/api/documents/${doc.id}/download`);
    expect(dlHead.status).toBe(403);

    const dlPost = await bhumi.agent
      .post(`/api/documents/${doc.id}/download`)
      .set('X-CSRF-Token', bhumi.csrfToken);
    expect(dlPost.status).toBe(404);

    const revokeRes = await hari.agent
      .delete(`/api/documents/${doc.id}/shares/${shareId}`)
      .set('X-CSRF-Token', hari.csrfToken);
    expect(revokeRes.status).toBe(200);

    expect((await bhumi.agent.get(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await bhumi.agent.get(`/api/documents/${doc.id}/view`)).status).toBe(404);
    expect((await bhumi.agent.get(`/api/documents/${doc.id}/download`)).status).toBe(404);
  });

  it('G4: verifies ADMIN role can delete a document while recipients cannot share, revoke, or delete', async () => {
    const hari = await createUser('Hari', 'hari-g4@example.com');
    const bhumi = await createUser('Bhumi', 'bhumi-g4@example.com');
    const admin = await createUser('Admin', 'admin-g4@example.com');

    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'ADMIN' },
    });

    const doc = await uploadPdf(hari, 'admin-test.pdf');
    await hari.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', hari.csrfToken)
      .send({ recipientEmail: bhumi.user.email, permission: 'DOWNLOAD' });

    const bhumiDel = await bhumi.agent
      .delete(`/api/documents/${doc.id}`)
      .set('X-CSRF-Token', bhumi.csrfToken);
    expect(bhumiDel.status).toBe(403);

    const adminDel = await admin.agent
      .delete(`/api/documents/${doc.id}`)
      .set('X-CSRF-Token', admin.csrfToken);
    expect(adminDel.status).toBe(200);
  });

  it('CSRF: enforces X-CSRF-Token across all state-changing endpoints', async () => {
    const hari = await createUser('Hari', 'hari-csrf@example.com');
    const bhumi = await createUser('Bhumi', 'bhumi-csrf@example.com');
    const doc = await uploadPdf(hari);

    const shareRes = await hari.agent
      .post(`/api/documents/${doc.id}/shares`)
      .set('X-CSRF-Token', hari.csrfToken)
      .send({ recipientEmail: bhumi.user.email, permission: 'VIEW' });
    const shareId = shareRes.body.share.id as string;

    const sessionsRes = await hari.agent.get('/api/auth/sessions');
    const sessionId = sessionsRes.body.sessions[0].id as string;

    expect(
      (
        await hari.agent
          .post('/api/documents')
          .attach('file', MINIMAL_PDF, { filename: 'x.pdf', contentType: 'application/pdf' })
      ).status,
    ).toBe(403);
    expect((await hari.agent.delete(`/api/documents/${doc.id}`)).status).toBe(403);
    expect(
      (
        await hari.agent
          .post(`/api/documents/${doc.id}/shares`)
          .send({ recipientEmail: bhumi.user.email, permission: 'VIEW' })
      ).status,
    ).toBe(403);
    expect(
      (
        await hari.agent
          .patch(`/api/documents/${doc.id}/shares/${shareId}`)
          .send({ permission: 'DOWNLOAD' })
      ).status,
    ).toBe(403);
    expect(
      (await hari.agent.delete(`/api/documents/${doc.id}/shares/${shareId}`)).status,
    ).toBe(403);
    expect(
      (
        await hari.agent.post('/api/auth/change-password').send({
          currentPassword: 'StrongPassword!2026',
          newPassword: 'NewStrongPassword!2026',
        })
      ).status,
    ).toBe(403);
    expect((await hari.agent.delete(`/api/auth/sessions/${sessionId}`)).status).toBe(403);

    expect(
      (
        await hari.agent
          .delete(`/api/documents/${doc.id}`)
          .set('X-CSRF-Token', '0'.repeat(64))
      ).status,
    ).toBe(403);
  });

  it('Session & Cookies: rejects tampered session cookies and enforces cookie attributes', async () => {
    const hari = await createUser('Hari', 'hari-cookie@example.com');
    const cookieStr = hari.cookies[0]!;
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('SameSite=Lax');
    expect(cookieStr).toContain('Path=/');

    const tampered = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `tv_session=${'a'.repeat(64)}`);
    expect(tampered.status).toBe(401);
  });

  it('Fix 1 (DOCX Validation): rejects arbitrary/partial ZIPs as .docx and accepts valid OOXML DOCX', async () => {
    const hari = await createUser('Hari', 'hari-files@example.com');

    // Valid PNG succeeds
    const okPng = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', MINIMAL_PNG, { filename: 'diagram.png', contentType: 'image/png' });
    expect(okPng.status).toBe(201);

    // SVG and NUL-byte text and oversized files rejected
    const badSvg = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>'), {
        filename: 'icon.svg',
        contentType: 'image/svg+xml',
      });
    expect(badSvg.status).toBe(400);

    const badTxt = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', Buffer.from('hello\x00world'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });
    expect(badTxt.status).toBe(400);

    const overBuf = Buffer.alloc(10 * 1024 * 1024 + 1024, 0x41);
    const overRes = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', overBuf, { filename: 'huge.txt', contentType: 'text/plain' });
    expect(overRes.status).toBe(400);

    // Arbitrary ZIP renamed as .docx MUST be rejected
    const zipAsDocx = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', ARBITRARY_ZIP_AS_DOCX, {
        filename: 'arbitrary.docx',
        contentType: 'application/octet-stream',
      });
    expect(zipAsDocx.status).toBe(400);
    expect(zipAsDocx.body.error.code).toBe('FILE_SIGNATURE_MISMATCH');

    // Partial ZIP missing word/document.xml MUST be rejected
    const partialDocx = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', PARTIAL_ZIP_AS_DOCX, {
        filename: 'partial.docx',
        contentType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    expect(partialDocx.status).toBe(400);
    expect(partialDocx.body.error.code).toBe('FILE_SIGNATURE_MISMATCH');

    // Valid OOXML DOCX structure MUST succeed
    const validDocx = await hari.agent
      .post('/api/documents')
      .set('X-CSRF-Token', hari.csrfToken)
      .attach('file', VALID_DOCX_ARCHIVE, {
        filename: 'report.docx',
        contentType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    expect(validDocx.status).toBe(201);
    expect(validDocx.body.document.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
  });

  it('Fix 2 (User Lookup Hardening): omits internal IDs and enforces dedicated rate limit', async () => {
    process.env.ENABLE_RATE_LIMIT_TEST = 'true';
    process.env.USER_LOOKUP_RATE_LIMIT_MAX = '2';
    resetEnvCache();
    const limitedApp = createApp();

    const hariAgent = request.agent(limitedApp);
    await hariAgent.post('/api/auth/register').send({
      name: 'Hari',
      email: 'hari-lookup@example.com',
      password: 'StrongPassword!2026',
    });

    await request(limitedApp).post('/api/auth/register').send({
      name: 'Bhumi',
      email: 'bhumi-lookup@example.com',
      password: 'StrongPassword!2026',
    });

    // First lookup succeeds without exposing internal user ID
    const res1 = await hariAgent.get('/api/users/lookup?email=bhumi-lookup@example.com');
    expect(res1.status).toBe(200);
    expect(res1.body.user).toEqual({
      name: 'Bhumi',
      email: 'bhumi-lookup@example.com',
    });
    expect(res1.body.user.id).toBeUndefined();

    // Second lookup (unknown user) -> 404
    const res2 = await hariAgent.get('/api/users/lookup?email=unknown@example.com');
    expect(res2.status).toBe(404);

    // Third lookup exceeds dedicated USER_LOOKUP_RATE_LIMIT_MAX=2 -> 429
    const res3 = await hariAgent.get('/api/users/lookup?email=bhumi-lookup@example.com');
    expect(res3.status).toBe(429);
    expect(res3.body.error.code).toBe('RATE_LIMITED');

    delete process.env.ENABLE_RATE_LIMIT_TEST;
    delete process.env.USER_LOOKUP_RATE_LIMIT_MAX;
    resetEnvCache();
  });

  it('Rate limiting: enforces HTTP 429 on repeated /api/auth/login attempts when enabled', async () => {
    process.env.ENABLE_RATE_LIMIT_TEST = 'true';
    process.env.AUTH_RATE_LIMIT_MAX = '3';
    resetEnvCache();
    const rateLimitedApp = createApp();

    for (let i = 0; i < 3; i += 1) {
      const res = await request(rateLimitedApp).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword!2026',
      });
      expect(res.status).toBe(401);
    }

    const blocked = await request(rateLimitedApp).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'WrongPassword!2026',
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    delete process.env.ENABLE_RATE_LIMIT_TEST;
    delete process.env.AUTH_RATE_LIMIT_MAX;
    resetEnvCache();
  });

  it('Fix 3 & Fix 4 (Audit Telemetry & Viewer CSP): restricts /audit/verify telemetry to ADMIN and enforces CSP framing on /view', async () => {
    const hari = await createUser('Hari', 'hari-leak@example.com');
    const bhumi = await createUser('Bhumi', 'bhumi-leak@example.com');
    const admin = await createUser('Admin', 'admin-leak@example.com');
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'ADMIN' },
    });

    const doc = await uploadPdf(hari, 'internal.pdf');

    const mineRes = await hari.agent.get('/api/documents/mine');
    const rawMine = JSON.stringify(mineRes.body);
    expect(rawMine).not.toContain('storageKey');
    expect(rawMine).not.toContain('storedFilename');

    const meRes = await hari.agent.get('/api/auth/me');
    expect(JSON.stringify(meRes.body)).not.toContain('passwordHash');

    // Fix 4: /view preserves frame-ancestors 'self' alongside default-src 'none' and X-Frame-Options
    const viewRes = await hari.agent.get(`/api/documents/${doc.id}/view`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers['x-content-type-options']).toBe('nosniff');
    expect(viewRes.headers['x-frame-options']).toBe('SAMEORIGIN');
    const csp = viewRes.headers['content-security-policy'] as string;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'none'");

    // Helmet CSP on normal endpoints remains intact
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.headers['content-security-policy']).toContain("frame-ancestors 'self'");

    // Fix 3: Non-admin Bhumi receives ONLY safe verification status (no global counts/hashes/sequences)
    const verifyBhumi = await bhumi.agent.get('/api/audit/verify');
    expect(verifyBhumi.status).toBe(200);
    expect(verifyBhumi.body.valid).toBe(true);
    expect(verifyBhumi.body.scope).toBe('ledger');
    expect(verifyBhumi.body.totalEvents).toBeUndefined();
    expect(verifyBhumi.body.verifiedEvents).toBeUndefined();
    expect(verifyBhumi.body.latestEventHash).toBeUndefined();
    expect(verifyBhumi.body.brokenAtSequence).toBeUndefined();

    // ADMIN receives global verification telemetry
    const verifyAdmin = await admin.agent.get('/api/audit/verify');
    expect(verifyAdmin.status).toBe(200);
    expect(verifyAdmin.body.valid).toBe(true);
    expect(verifyAdmin.body.scope).toBe('global');
    expect(verifyAdmin.body.totalEvents).toBeGreaterThanOrEqual(4);
    expect(verifyAdmin.body.verifiedEvents).toBe(verifyAdmin.body.totalEvents);
    expect(typeof verifyAdmin.body.latestEventHash).toBe('string');
  });

  it('Fix 5 (Authentication Auditing): records AUTH_PASSWORD_CHANGE and AUTH_SESSION_REVOKE transactionally', async () => {
    const hari1 = await createUser('Hari', 'hari-auth-audit@example.com');

    // Second login creates a second session
    const hari2 = request.agent(app);
    const login2 = await hari2.post('/api/auth/login').send({
      email: hari1.user.email,
      password: 'StrongPassword!2026',
    });
    expect(login2.status).toBe(200);
    const csrf2 = login2.body.csrfToken as string;

    // Revoke session 1 from session 2 -> AUTH_SESSION_REVOKE
    const sessionsRes = await hari2.get('/api/auth/sessions');
    const session1 = (
      sessionsRes.body.sessions as Array<{ id: string; isCurrent: boolean }>
    ).find((s) => !s.isCurrent);
    expect(session1).toBeDefined();

    const revokeSessRes = await hari2
      .delete(`/api/auth/sessions/${session1!.id}`)
      .set('X-CSRF-Token', csrf2);
    expect(revokeSessRes.status).toBe(200);

    // Change password -> AUTH_PASSWORD_CHANGE
    const pwRes = await hari2
      .post('/api/auth/change-password')
      .set('X-CSRF-Token', csrf2)
      .send({
        currentPassword: 'StrongPassword!2026',
        newPassword: 'NewStrongPassword!2026',
      });
    expect(pwRes.status).toBe(200);

    const auditEvents = await prisma.auditEvent.findMany({
      where: { actorId: hari1.user.id },
      orderBy: { sequence: 'asc' },
    });
    const actions = auditEvents.map((e) => e.action);
    expect(actions).toContain('AUTH_SESSION_REVOKE');
    expect(actions).toContain('AUTH_PASSWORD_CHANGE');

    // Hash chain remains intact across the new enum events
    const admin = await createUser('Admin', 'admin-auth-audit@example.com');
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'ADMIN' },
    });
    const verifyRes = await admin.agent.get('/api/audit/verify');
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);
    expect(verifyRes.body.totalEvents).toBe(verifyRes.body.verifiedEvents);
  });
});
