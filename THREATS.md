# Threat Model — TrustVault

## 1. Protected Assets

1. **Confidential Documents**: File contents, checksums, and filenames stored in private storage (`local` disk in dev or PostgreSQL `DocumentBlob` `BYTEA` in production).
2. **User Credentials**: Email addresses and Argon2id password hashes.
3. **Session & CSRF Secrets**: Active session tokens (`tv_session` cookies), DB `tokenHash` digests, `csrfToken` values, and `SESSION_SECRET`.
4. **Authorization & Sharing State**: `Document.ownerId` and `Share` records (`VIEW` / `DOWNLOAD` / `revokedAt`).
5. **Audit Ledger (`AuditEvent`)**: Security event history and SHA-256 hash chain (`previousHash`, `eventHash`).

---

## 2. Threat Actors

- **Unauthenticated External Attacker**: Probes public endpoints, attempts brute-force login, CSRF, XSS, or path traversal.
- **Authenticated Malicious User (Horizontal/IDOR Attacker)**: Holds a valid account and attempts to enumerate or access other users' documents, shares, sessions, or audit records by manipulating UUIDs or request payloads.
- **Over-Privileged / Revoked Recipient**: Holds (or previously held) a `VIEW` or `DOWNLOAD` share and attempts to download a `VIEW`-only document, re-share it to third parties, delete it, or continue accessing it after revocation.
- **Privileged Database Administrator / Host Operator (Insider)**: Has direct superuser/SQL access to PostgreSQL or host storage outside the application layer.

---

## 3. Attack Surfaces & Trust Boundaries

- **Browser ↔ API Boundary**: Untrusted client input (headers, cookies, JSON bodies, URL parameters, multipart file uploads). All inputs are validated with Zod; auth/ownership/share permissions are re-checked in PostgreSQL on every request.
- **API ↔ Private Storage Boundary**: Untrusted original filenames and MIME headers. Storage keys are server-generated UUIDs (`docs/<ownerId>/<uuid><ext>`), and local paths are canonicalized against the storage root.
- **API ↔ PostgreSQL Boundary**: Transactional integrity between business mutations and `AuditEvent` writes using `prisma.$transaction` and `pg_advisory_xact_lock`.

---

## 4. Threat Scenarios & Mitigations

| Threat Scenario | Mitigation Implemented | Hard Gate |
|---|---|---|
| **IDOR / Direct API Bypass** (user guesses UUID or modifies URL/body) | Every document/share/session endpoint checks `req.auth.user.id` against PostgreSQL ownership/active shares; unauthorized requests return uniform `404` for non-accessible documents to prevent existence discovery. | G1, G4 |
| **Privilege Escalation via Mass Assignment** (sending `role: "ADMIN"` on register) | `registerUser` ignores client fields and hardcodes `role: 'USER'` via explicit Zod schemas. | G1 |
| **Post-Revocation Access** (cached URLs, presigned URLs, browser cache) | Zero public/presigned URLs issued; streams go through authenticated backend endpoints checking `revokedAt IS NULL` on every call; responses enforce `Cache-Control: no-store, no-cache, must-revalidate, private`. | G2 |
| **VIEW-only User Downloading via Direct API** | `GET /api/documents/:id/download` explicitly checks `accessLevel === 'OWNER' \|\| accessLevel === 'DOWNLOAD'`, returning `403 DOWNLOAD_FORBIDDEN` and logging `ACCESS_DENIED` for `VIEW` shares. | G3 |
| **Recipient Re-Sharing or Deleting Owner's Document** | Share creation, updates, revocation, and deletion verify `document.ownerId === req.auth.user.id` (with `ADMIN` permitted on delete). Recipients receive `403 FORBIDDEN`. | G4 |
| **CSRF on State-Changing Requests** | Session-bound `csrfToken` required in `X-CSRF-Token` header and verified via `crypto.timingSafeEqual`; `Origin` validated on auth endpoints; `SameSite` cookies. | Auth |
| **Malicious File Upload (XSS / Executable Disguise / Path Traversal)** | Magic-byte inspection (`file-type`), UTF-8/NUL validation for text, extension+MIME allowlist (blocking `.html`, `.svg`, `.exe`, scripts), `path.basename` + character sanitization, and generated UUID keys. | Storage |
| **Audit Log Tampering or Duplicate Events** | SHA-256 hash chaining (`previousHash` -> `eventHash`), PostgreSQL `BEFORE UPDATE OR DELETE` trigger on `AuditEvent`, `idempotencyKey` deduplication, and no update/delete API routes. | G5 |

---

## 5. Residual Risks & Honest Security Limitations

1. **Client-Side Capture After Viewing (`VIEW` Limitation)**: Once a `VIEW`-only user renders a document in their browser, TrustVault cannot prevent the user from taking screenshots, photographing the screen, or extracting rendered pixels/text from browser memory.
2. **Downloaded Copies Cannot Be Remotely Erased (`DOWNLOAD` Limitation)**: If a user legitimately downloads a document while holding `DOWNLOAD` permission, revoking their share later blocks all future server access, **but cannot delete or recall the file already saved on their local device**.
3. **Privileged Database Administrator Limitation (Hash-Chaining)**: PostgreSQL triggers (`AuditEvent_append_only_trigger`) and SHA-256 hash chaining detect post-hoc row modifications by the application or standard DB roles, **but a PostgreSQL superuser or compromised host DBA could disable the trigger, rewrite a suffix of the table, and recompute the hash chain**. Mitigating a malicious DBA requires off-host WORM storage (e.g., S3 Object Lock), periodic external hash-tip anchoring, or cryptographic signing keys held in an HSM outside the database host.
4. **Private Storage & Database Capacity**: In local dev (`STORAGE_DRIVER=local`), files are stored on the developer's disk inside `server/storage/`. In production (`STORAGE_DRIVER=postgres`), file bytes are stored privately inside PostgreSQL (`DocumentBlob.data` `BYTEA`) over TLS connections; this eliminates external object-storage public exposure risks, while meaning cumulative uploaded files count toward PostgreSQL disk quota and remain accessible to a privileged PostgreSQL DBA.
5. **Single-Process In-Memory Rate Limiting**: `express-rate-limit` uses memory store by default; horizontally scaled production deployments across multiple instances require a shared store (e.g., Redis).
