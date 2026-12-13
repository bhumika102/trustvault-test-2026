# TrustVault — Secure Document-Sharing Application

TrustVault is a security-focused document-sharing web application built with React, TypeScript, Express, PostgreSQL (Prisma ORM), and a private storage abstraction supporting local disk storage in development and PostgreSQL-backed private binary storage (`DocumentBlob`) in production.

---

## Project Overview

TrustVault enforces document access control, permission boundaries (`VIEW` vs `DOWNLOAD`), immediate access revocation, and tamper-evident audit logging strictly on the server:

- **Argon2id Password Hashing**: `memoryCost: 65536`, `timeCost: 3`, `parallelism: 4`, plus constant-time dummy verification on unknown emails.
- **Server-Side Sessions & Cookies**: 256-bit CSPRNG opaque session tokens stored in PostgreSQL as HMAC-SHA256 digests (`SESSION_SECRET`) and delivered in `HttpOnly`, `SameSite`, `Secure` (production) cookies.
- **Session-Bound CSRF Protection**: Synchronizer token bound to each server-side session and verified via `crypto.timingSafeEqual` on all state-changing requests (`X-CSRF-Token`).
- **Private Document Storage**: Uploaded files are validated by magic bytes (`file-type`) or strict UTF-8 checks, renamed to generated UUID storage keys, hashed with SHA-256, and streamed only through authenticated endpoints with `Cache-Control: no-store`.
- **Immediate Revocation**: Every document metadata, view, and download request checks live PostgreSQL state (`revokedAt IS NULL`, `deletedAt IS NULL`). No public URLs or long-lived presigned URLs are ever issued.
- **Tamper-Evident Audit Chain**: Security events are appended inside database transactions serialized via `pg_advisory_xact_lock`, linked via SHA-256 hash chaining (`previousHash` -> `eventHash`), protected from `UPDATE`/`DELETE` by a PostgreSQL trigger, and verifiable via `/api/audit/verify`.

---

## Architecture

```
┌───────────────────────────┐        HTTPS + Cookies + X-CSRF-Token        ┌─────────────────────────────────┐
│  React + Vite Frontend    │ ───────────────────────────────────────────► │  Express + TypeScript API       │
│  (Vercel / localhost:5173)│                                              │  (Render / localhost:4000)      │
└───────────────────────────┘                                              │                                 │
                                                                           │  • Auth & Session Middleware    │
                                                                           │  • CSRF & Rate Limit Middleware │
                                                                           │  • Document & Share Services    │
                                                                           │  • Audit Hash-Chain Service     │
                                                                           └──────────┬─────────────┬────────┘
                                                                                      │             │
                                                                    Prisma ORM        │             │ StorageProvider
                                                                                      ▼             ▼
                                                                           ┌──────────────┐  ┌─────────────────────────┐
                                                                           │  PostgreSQL  │  │ Private Storage         │
                                                                           │  (App + Log) │  │ Local FS / PG Bytea     │
                                                                           └──────────────┘  └─────────────────────────┘
```

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Axios, Lucide Icons
- **Backend**: Node.js, Express, TypeScript, Zod, Helmet, CORS, Express Rate Limit, Multer v2, `file-type`, Argon2
- **Database**: PostgreSQL, Prisma ORM
- **Storage**: Private local disk (`STORAGE_DRIVER=local`) or PostgreSQL private binary storage (`STORAGE_DRIVER=postgres` via `DocumentBlob` `BYTEA`)
- **Testing**: Vitest, Supertest

---

## Installation

1. Install frontend dependencies from the repository root:
   ```bash
   npm install
   ```
2. Install backend dependencies in `server/`:
   ```bash
   npm --prefix server install
   ```

---

## Environment Configuration

1. **Frontend** (optional locally because `vite.config.ts` proxies `/api` to `http://localhost:4000`):
   Copy `.env.example` to `.env` if you need to override `VITE_API_BASE_URL`.
2. **Backend**:
   Copy `server/.env.example` to `server/.env` and configure:
   - `DATABASE_URL`: PostgreSQL connection string
   - `SESSION_SECRET`: at least 32 random bytes (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `APP_ORIGIN`: allowed frontend origin(s), e.g. `http://localhost:5173`
   - `STORAGE_DRIVER`: `local` (development) or `postgres` (PostgreSQL-backed private production storage)

Never commit `.env` or `server/.env` files.

---

## Database Setup

1. Generate the Prisma client:
   ```bash
   npm --prefix server run prisma:generate
   ```
2. Apply migrations to PostgreSQL:
   ```bash
   npm --prefix server run prisma:deploy
   ```

---

## Running Frontend and Backend

In two separate terminals:

```bash
# Terminal 1: Backend API (http://localhost:4000)
npm --prefix server run dev

# Terminal 2: Frontend Vite dev server (http://localhost:5173)
npm run dev
```

---

## Testing Instructions

Ensure `server/.env` points to a PostgreSQL database with migrations applied (`prisma:deploy`):

```bash
# Backend typecheck, build, and Vitest security/integration suite
npm --prefix server run typecheck
npm --prefix server run build
npm --prefix server test

# Frontend TypeScript + Vite build and ESLint
npm run build
npm run lint
```

Note: The integration tests truncate application tables in `NODE_ENV=test` between test cases; point `DATABASE_URL` to a dedicated development/test database rather than production data.

---

## Deployment Instructions

Deployment configuration templates are provided in `vercel.json` (frontend SPA routing) and `render.yaml` (backend service blueprint).

1. **Managed PostgreSQL**: Provision a managed PostgreSQL instance (`trustvault-db`) — Prisma runs migrations (`0001_init`, `0002_add_auth_audit_actions`, `0003_add_postgres_document_blob`) on startup via `npm run prisma:deploy`.
2. **Backend on Render**:
   - Use `render.yaml` or configure a Node Web Service from repository root:
     - Build: `cd server && npm install --include=dev && npm run prisma:generate && npm run build`
     - Start: `cd server && npm run prisma:deploy && npm start`
     - Health check: `/api/health`
   - Set production environment variables in Render:
     - `NODE_ENV=production`
     - `APP_ORIGIN=https://<your-vercel-domain>` (no trailing slash)
     - `DATABASE_URL=<managed-postgres-internal-url>`
     - `SESSION_SECRET=<strong-random-64-hex>` (auto-generated in `render.yaml`)
     - `COOKIE_SAME_SITE=none` (required when frontend and backend are on different domains)
     - `COOKIE_SECURE=true`
     - `STORAGE_DRIVER=postgres`
3. **Frontend on Vercel**:
   - Connect the repository root, build command `npm run build`, output directory `dist`.
   - Set `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api`.
4. **Post-Deploy Verification**:
   - Verify `/api/health` returns `200 OK`, register/login sets `HttpOnly; Secure; SameSite=None` cookies over HTTPS, upload/share/revoke works end-to-end, and `/api/audit/verify` reports `valid: true`.

> **Operational Note on PostgreSQL Blob Storage**: Storing files in PostgreSQL (`DocumentBlob.data` `BYTEA`) keeps private documents isolated from public URLs without external object-storage billing, while counting file sizes (up to 10 MB per file) toward the managed PostgreSQL database disk quota.
