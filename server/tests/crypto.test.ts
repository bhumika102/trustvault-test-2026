import { beforeAll, describe, expect, it } from 'vitest';
import {
  generateOpaqueToken,
  hashPassword,
  hashSessionToken,
  sha256Hex,
  timingSafeEqualHex,
  verifyPassword,
} from '../src/lib/crypto.js';
import {
  computeAuditEventHash,
  GENESIS_HASH,
  verifyAuditEventsList,
} from '../src/services/auditService.js';

describe('Crypto & Hashing Security Primitives', () => {
  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5432/trustvault?schema=public';
    process.env.SESSION_SECRET =
      'test-session-secret-at-least-32-characters-long-12345';
  });

  it('hashes and verifies passwords with Argon2id', async () => {
    const plain = 'Str0ng!Vault#Pass2026';
    const hash = await hashPassword(plain);

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, plain)).toBe(true);
    expect(await verifyPassword(hash, 'WrongPassword!123')).toBe(false);
  });

  it('produces unique HMAC-SHA256 hashes for session tokens', () => {
    const tokenA = generateOpaqueToken(32);
    const tokenB = generateOpaqueToken(32);

    expect(tokenA).toHaveLength(64);
    expect(tokenA).not.toBe(tokenB);
    expect(hashSessionToken(tokenA)).toHaveLength(64);
    expect(hashSessionToken(tokenA)).not.toBe(tokenA);
    expect(hashSessionToken(tokenA)).not.toBe(hashSessionToken(tokenB));
  });

  it('compares tokens using timing-safe comparison', () => {
    const token = generateOpaqueToken(16);
    expect(timingSafeEqualHex(token, token)).toBe(true);
    expect(timingSafeEqualHex(token, '0'.repeat(32))).toBe(false);
    expect(timingSafeEqualHex(token, 'short')).toBe(false);
  });

  it('computes deterministic SHA-256 audit event hashes and detects metadata tampering', () => {
    const timestamp = new Date('2026-12-12T10:00:00.000Z');
    const h1 = computeAuditEventHash({
      actorId: '11111111-1111-4111-8111-111111111111',
      action: 'AUTH_LOGIN_SUCCESS',
      documentId: null,
      targetUserId: '11111111-1111-4111-8111-111111111111',
      timestamp,
      metadata: { b: 2, a: 1 },
      previousHash: GENESIS_HASH,
    });

    const h2 = computeAuditEventHash({
      actorId: '11111111-1111-4111-8111-111111111111',
      action: 'AUTH_LOGIN_SUCCESS',
      documentId: null,
      targetUserId: '11111111-1111-4111-8111-111111111111',
      timestamp,
      metadata: { a: 1, b: 2 },
      previousHash: GENESIS_HASH,
    });

    const hTampered = computeAuditEventHash({
      actorId: '11111111-1111-4111-8111-111111111111',
      action: 'AUTH_LOGIN_SUCCESS',
      documentId: null,
      targetUserId: '11111111-1111-4111-8111-111111111111',
      timestamp,
      metadata: { a: 1, b: 999 },
      previousHash: GENESIS_HASH,
    });

    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(hTampered);
    expect(sha256Hex('test')).toHaveLength(64);
  });

  it('verifyAuditEventsList detects tampered eventHash and broken previousHash', () => {
    const t1 = new Date('2026-12-12T10:00:00.000Z');
    const t2 = new Date('2026-12-12T10:01:00.000Z');

    const h1 = computeAuditEventHash({
      actorId: null,
      action: 'AUTH_LOGIN_FAILURE',
      documentId: null,
      targetUserId: null,
      timestamp: t1,
      metadata: { attempt: 1 },
      previousHash: GENESIS_HASH,
    });

    const h2 = computeAuditEventHash({
      actorId: null,
      action: 'AUTH_LOGIN_FAILURE',
      documentId: null,
      targetUserId: null,
      timestamp: t2,
      metadata: { attempt: 2 },
      previousHash: h1,
    });

    const validChain = [
      {
        id: 'evt-1',
        sequence: 1n,
        actorId: null,
        action: 'AUTH_LOGIN_FAILURE' as const,
        documentId: null,
        targetUserId: null,
        timestamp: t1,
        metadata: { attempt: 1 },
        previousHash: GENESIS_HASH,
        eventHash: h1,
      },
      {
        id: 'evt-2',
        sequence: 2n,
        actorId: null,
        action: 'AUTH_LOGIN_FAILURE' as const,
        documentId: null,
        targetUserId: null,
        timestamp: t2,
        metadata: { attempt: 2 },
        previousHash: h1,
        eventHash: h2,
      },
    ];

    expect(verifyAuditEventsList(validChain)).toMatchObject({
      valid: true,
      totalEvents: 2,
      verifiedEvents: 2,
    });

    const tamperedPayload = [
      { ...validChain[0]!, metadata: { attempt: 99 } },
      validChain[1]!,
    ];
    expect(verifyAuditEventsList(tamperedPayload)).toMatchObject({
      valid: false,
      brokenAtEventId: 'evt-1',
      reason: 'EVENT_HASH_MISMATCH',
    });

    const brokenLink = [
      validChain[0]!,
      { ...validChain[1]!, previousHash: 'f'.repeat(64) },
    ];
    expect(verifyAuditEventsList(brokenLink)).toMatchObject({
      valid: false,
      brokenAtEventId: 'evt-2',
      reason: 'PREVIOUS_HASH_MISMATCH',
    });
  });
});
