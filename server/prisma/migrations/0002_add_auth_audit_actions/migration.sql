-- Add authentication auditing actions additively without resetting data
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AUTH_PASSWORD_CHANGE';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AUTH_SESSION_REVOKE';
