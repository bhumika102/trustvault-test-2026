import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { resetEnvCache } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import { resetDatabaseForTests } from './helpers/db.js';

describe('Auth & Session Integration (PostgreSQL)', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    resetEnvCache();
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetDatabaseForTests();
  });

  afterAll(async () => {
    await resetDatabaseForTests();
    await prisma.$disconnect();
  });

  it('registers a user, forces USER role, sets HttpOnly cookie, and allows /api/auth/me', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({
      name: 'Alice Vance',
      email: 'Alice@Example.com ',
      password: 'StrongPassword!2026',
      role: 'ADMIN', // Attempt privilege escalation via mass assignment
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      name: 'Alice Vance',
      email: 'alice@example.com',
      role: 'USER',
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(typeof res.body.csrfToken).toBe('string');

    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('tv_session=');
    expect(cookies[0]).toContain('HttpOnly');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('alice@example.com');
  });

  it('rejects duplicate registration and wrong login credentials uniformly', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'StrongPassword!2026',
    });

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Bob 2',
      email: 'bob@example.com',
      password: 'StrongPassword!2026',
    });
    expect(dup.status).toBe(409);

    const badPass = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'WrongPassword!2026',
    });
    const unknownUser = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'WrongPassword!2026',
    });

    expect(badPass.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(badPass.body.error.message).toBe(unknownUser.body.error.message);
  });

  it('enforces CSRF token on state-changing routes and invalidates session on logout', async () => {
    const agent = request.agent(app);
    const reg = await agent.post('/api/auth/register').send({
      name: 'Carol',
      email: 'carol@example.com',
      password: 'StrongPassword!2026',
    });
    const csrfToken = reg.body.csrfToken as string;

    // Missing CSRF token must fail
    const noCsrf = await agent.post('/api/auth/logout');
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_INVALID');

    // Valid CSRF token logs out and revokes session in DB
    const okLogout = await agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', csrfToken);
    expect(okLogout.status).toBe(200);

    // Subsequent /me must fail
    const afterLogout = await agent.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
  });
});
