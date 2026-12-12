import { afterEach, describe, expect, it } from 'vitest';
import { getEnv, resetEnvCache } from '../src/config/env.js';

describe('Environment & APP_ORIGIN Validation', () => {
  const originalOrigin = process.env.APP_ORIGIN;
  const originalDb = process.env.DATABASE_URL;
  const originalSecret = process.env.SESSION_SECRET;

  afterEach(() => {
    if (originalOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = originalOrigin;

    if (originalDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDb;

    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;

    resetEnvCache();
  });

  it('normalizes trailing slashes and supports comma-separated origins', () => {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/trustvault';
    process.env.SESSION_SECRET = 'a'.repeat(32);
    process.env.APP_ORIGIN =
      'https://trustvault.vercel.app/, https://preview.trustvault.vercel.app/ , https://trustvault.vercel.app';
    resetEnvCache();

    const env = getEnv();
    expect(env.APP_ORIGIN).toBe(
      'https://trustvault.vercel.app,https://preview.trustvault.vercel.app',
    );
  });

  it('rejects invalid URLs, non-http protocols, and origins with paths', () => {
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/trustvault';
    process.env.SESSION_SECRET = 'a'.repeat(32);

    for (const bad of [
      'not-a-url',
      'javascript:alert(1)',
      'https://trustvault.vercel.app/subpath',
      ' , ',
    ]) {
      process.env.APP_ORIGIN = bad;
      resetEnvCache();
      expect(() => getEnv()).toThrow(/Invalid environment configuration/);
    }
  });
});
