# Security Policy & Architecture Assumptions — TrustVault

## Supported Security Controls

- **Authentication**: Argon2id (`m=65536, t=3, p=4`), constant-time verification, dummy hash check on unknown emails, and login/registration rate limiting.
- **Session Management**: Server-side PostgreSQL sessions with 256-bit CSPRNG tokens stored as HMAC-SHA256 digests (`SESSION_SECRET`). Cookies are `HttpOnly`, `SameSite`, and `Secure` in production.
- **CSRF Protection**: State-changing authenticated endpoints require `X-CSRF-Token` matching the session's `csrfToken` via `crypto.timingSafeEqual`. No authentication or CSRF tokens are stored in `localStorage`.
- **Authorization & Isolation**: Every document, share, session, and audit endpoint enforces database-backed ownership or active share permissions on the server.
- **Immediate Revocation**: No public object URLs or long-lived presigned URLs are generated. Stream responses include `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **Tamper-Evident Audit Logging**: Append-only `AuditEvent` table with SHA-256 hash chaining, advisory-lock transaction serialization, `idempotencyKey` deduplication, and PostgreSQL row triggers blocking `UPDATE`/`DELETE`.

---

## Security Assumptions

1. `SESSION_SECRET` is a high-entropy secret (>= 32 bytes) kept strictly on the backend and rotated if compromised.
2. Production traffic runs exclusively over HTTPS with `COOKIE_SECURE=true`.
3. Production document storage (`STORAGE_DRIVER=postgres`) stores file bytes in the private PostgreSQL `DocumentBlob` table (`BYTEA`) and never exposes public URLs.
4. PostgreSQL credentials used by the application belong to a least-privilege role rather than a DBA superuser in production.

---

## Known Limitations

- **Client-Side Capture**: `VIEW`-only permissions cannot prevent screenshots or camera capture on the recipient's device.
- **Downloaded Files**: Files already downloaded by a `DOWNLOAD`-permitted user cannot be remotely deleted after access is revoked.
- **Privileged DBA Threat**: Database triggers and hash chaining detect application-level or unprivileged tampering, but a privileged DBA who can disable triggers and rewrite the entire chain suffix could forge history unless hashes are externally anchored (e.g., WORM log sink or HSM signing).

---

## Reporting Vulnerabilities

If you discover a security issue in this codebase:
1. Do not exploit the issue against live user data or publish exploit details prematurely.
2. Document the affected endpoint, reproduction steps, and security impact clearly.
3. Rotate any potentially exposed secrets (`SESSION_SECRET`, `DATABASE_URL`) immediately.
