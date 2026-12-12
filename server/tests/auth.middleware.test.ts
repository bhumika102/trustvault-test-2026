import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('Auth & CSRF Middleware Guardrails', () => {
  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    process.env.APP_ORIGIN = 'http://localhost:5173';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ??
      'postgresql://postgres:postgres@localhost:5432/trustvault?schema=public';
    process.env.SESSION_SECRET =
      'test-session-secret-at-least-32-characters-long-12345';
  });

  it('rejects unauthenticated GET /api/auth/me with 401', async () => {
    const app = createApp();
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects unauthenticated POST /api/auth/logout with 401', async () => {
    const app = createApp();
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects unauthenticated GET /api/auth/sessions with 401', async () => {
    const app = createApp();
    const res = await request(app).get('/api/auth/sessions');
    expect(res.status).toBe(401);
  });

  it('rejects disallowed Origin on login/register', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'user@example.com', password: 'Password123!' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_FORBIDDEN');
  });

  it('validates registration password policy before hitting DB', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'weak',
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
