# AI-Assisted Development Log (`PROMPTS.md`)

This log records the chronological AI-assisted development workflow for **TrustVault**, including prompts used, generated components, real errors encountered during builds/tests, corrections applied, human configuration steps, and verification runs.

---

## Session 1 — Phase 1 & Phase 2 (Foundations, Schema, Auth & Sessions)

### Prompt Summary
- Master development prompt specifying TrustVault requirements: React + TypeScript + Vite + Tailwind CSS + React Router + Axios frontend; Node.js + Express + TypeScript + PostgreSQL + Prisma backend; Argon2id + HttpOnly server-side sessions + CSRF; private local/R2 storage; sharing (`VIEW` / `DOWNLOAD`), immediate revocation; SHA-256 hash-chained audit logging; hard security gates G1–G5; Vitest + Supertest suite; documentation and deployment configs.

### What Was Generated
- Updated root Vite/Tailwind/ESLint configuration (`vite.config.ts`, `eslint.config.js`, `src/index.css`, `index.html`, `.gitignore`, `.env.example`).
- Created `server/` backend package (`package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`).
- Created Prisma schema (`server/prisma/schema.prisma`) and initial SQL migration (`server/prisma/migrations/0001_init/migration.sql`) with `User`, `Session`, `Document`, `Share`, `AuditEvent`, partial unique active-share index, check constraints, and append-only trigger on `AuditEvent`.
- Implemented backend foundations, Argon2id hashing, HMAC-SHA256 session tokens, session-bound CSRF middleware, rate limiting, auth routes, and core hash-chained audit writer.

### Errors Encountered & Corrections Made
1. **`npm install` warning on `multer@1.4.5-lts.2`**:
   - *Error/Warning*: npm reported `Multer 1.x is impacted by a number of vulnerabilities, which have been patched in 2.x.`
   - *Correction*: Upgraded `multer` in `server/package.json` to `^2.0.0`.
2. **ESLint unused-vars error on Express error middleware**:
   - *Error*: `server/src/middleware/errorHandler.ts` failed `eslint .` because `_next` was flagged under `@typescript-eslint/no-unused-vars`, and `eslint.config.js` applied browser globals to `server/`.
   - *Correction*: Updated `eslint.config.js` to configure `server/**/*.ts` with `globals.node` and `argsIgnorePattern: '^_'`, and changed CORS rejections in `server/src/app.ts` to throw `AppError(403, 'ORIGIN_FORBIDDEN', ...)` cleanly.
3. **Unused ESLint disable directive**:
   - *Warning*: `server/src/types/express.d.ts` had an unnecessary `eslint-disable-next-line @typescript-eslint/no-namespace`.
   - *Correction*: Removed the directive.

### Human Decisions & Manual Steps
- User provisioned local PostgreSQL, created `server/.env` with `DATABASE_URL` and `SESSION_SECRET`, and executed `npx prisma migrate deploy`, applying migration `0001_init`.

### Validation Run
- `npm --prefix server run typecheck`, `npm --prefix server run build`, `npm run lint`, and `npm --prefix server test` passed (3 test files, 11 tests: `health.test.ts`, `crypto.test.ts`, `auth.middleware.test.ts`).

---

## Session 2 — Phases 3–8 (Documents, Sharing, Revocation, Audit, Frontend UI, Security Tests & Docs)

### Prompt Summary
- Continue TrustVault implementation from current state after PostgreSQL setup: inspect existing files without overwriting working components, implement private document upload/storage, sharing, immediate revocation, audit query/verification endpoints, full frontend UI integration, security tests covering G1–G5, and documentation/deployment files without deploying or pushing.

### What Was Generated
- **Phase 2 DB Verification**: `server/tests/helpers/db.ts` and `server/tests/auth.integration.test.ts`.
- **Phase 3 (Documents & Storage)**: `server/src/lib/fileValidation.ts`, `server/src/services/storageService.ts` (Local + Cloudflare R2 drivers), `server/src/services/documentService.ts`, `server/src/routes/documents.ts`, and `server/tests/documents.integration.test.ts`.
- **Phase 4 (Sharing & Immediate Revocation)**: `server/src/services/shareService.ts`, `server/src/routes/shares.ts`, `server/src/routes/users.ts`, and `server/tests/sharing.security.test.ts`.
- **Phase 5 (Audit Query & Verification)**: Extended `server/src/services/auditService.ts` (`listScopedAuditEvents`, `verifyAuditEventsList`, `getLatestAuditHash`), created `server/src/routes/audit.ts`, wired all routes in `server/src/app.ts`, and created `server/tests/audit.integrity.test.ts`.
- **Phase 6 (Frontend UI)**: Created `src/types/api.ts`, `src/api/client.ts`, `src/utils/format.ts`, `src/context/useAuth.ts`, `src/context/AuthContext.tsx`, `src/components/*` (`AppLayout`, `ProtectedRoute`, `ConfirmDialog`, `StatusBadge`), `src/App.tsx`, and all 11 pages (`LandingPage`, `RegisterPage`, `LoginPage`, `DashboardPage`, `MyDocumentsPage`, `SharedWithMePage`, `UploadDocumentPage`, `ShareDocumentPage`, `DocumentViewerPage`, `AuditHistoryPage`, `AccountSettingsPage`).
- **Phase 7 (Security Edge-Case Tests)**: `server/tests/security.edgecases.test.ts` and tamper-detection unit tests in `server/tests/crypto.test.ts`.
- **Phase 8 (Documentation & Deployment Configs)**: `README.md`, `THREATS.md`, `PROMPTS.md`, `SECURITY.md`, `vercel.json`, and `render.yaml`.

### Errors Encountered & Corrections Made
1. **React 19 ESLint errors on Phase 6 frontend**:
   - *Error*: `eslint .` reported `react-refresh/only-export-components` in `StatusBadge.tsx` and `AuthContext.tsx`, and `react-hooks/set-state-in-effect` in `AuthContext.tsx`, `AccountSettingsPage.tsx`, `AuditHistoryPage.tsx`, `MyDocumentsPage.tsx`, and `ShareDocumentPage.tsx`.
   - *Correction*: Extracted pure formatting helpers into `src/utils/format.ts` and `useAuth` into `src/context/useAuth.ts`; refactored initial `useEffect` data loaders to async IIFEs setting state only after `await`.
2. **Test helper reference typo in `security.edgecases.test.ts`**:
   - *Error*: `TypeError: Cannot read properties of undefined (reading 'get')` at `alice2.agent.get('/api/auth/me')` because `alice2` was already a Supertest `TestAgent`.
   - *Correction*: Updated `alice2.agent.get(...)` to `alice2.get(...)`.

### Validation Run
- `npm --prefix server run typecheck` — passed.
- `npm --prefix server run build` — passed.
- `npm --prefix server test` — passed (**8 test files, 30 tests** against live local PostgreSQL).
- `npm run build` (`tsc -b && vite build`) — passed.
- `npm run lint` (`eslint .`) — passed with 0 errors and 0 warnings.
