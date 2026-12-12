export type UserRole = 'USER' | 'ADMIN';
export type SharePermission = 'VIEW' | 'DOWNLOAD';
export type EffectiveAccessLevel = 'OWNER' | 'VIEW' | 'DOWNLOAD';

export type AuditAction =
  | 'AUTH_REGISTER'
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILURE'
  | 'AUTH_LOGOUT'
  | 'AUTH_PASSWORD_CHANGE'
  | 'AUTH_SESSION_REVOKE'
  | 'DOCUMENT_UPLOAD'
  | 'DOCUMENT_VIEW'
  | 'DOCUMENT_DOWNLOAD'
  | 'DOCUMENT_DELETE'
  | 'SHARE_CREATE'
  | 'SHARE_UPDATE'
  | 'SHARE_REVOKE'
  | 'ACCESS_DENIED';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastAccessedAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface DocumentSummary {
  id: string;
  originalFilename: string;
  mimeType: string;
  size: number;
  checksum: string;
  createdAt: string;
  activeShareCount?: number;
}

export interface SharedDocumentSummary extends DocumentSummary {
  permission: SharePermission;
  sharedAt: string;
  owner: {
    id: string;
    name: string;
    email: string;
  };
}

export interface DocumentMetadata extends DocumentSummary {
  owner: {
    id: string;
    name: string;
    email: string;
  };
  accessLevel: EffectiveAccessLevel;
  canView: boolean;
  canDownload: boolean;
  canShare: boolean;
  canDelete: boolean;
}

export interface ShareRecord {
  id: string;
  documentId: string;
  permission: SharePermission;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
  recipient: {
    id: string;
    name: string;
    email: string;
  };
}

export interface AuditEventItem {
  id: string;
  sequence?: string;
  actorId?: string | null;
  action: AuditAction;
  documentId: string | null;
  targetUserId?: string | null;
  timestamp: string;
  metadata: Record<string, unknown>;
  previousHash?: string;
  eventHash?: string;
  actor: { id: string; name: string; email: string } | null;
  targetUser: { id: string; name: string; email: string } | null;
  document: { id: string; originalFilename: string } | null;
}

export interface AuditVerificationResult {
  valid: boolean;
  scope?: 'global' | 'ledger';
  totalEvents?: number;
  verifiedEvents?: number;
  latestEventHash?: string | null;
  checkedAt: string;
  brokenAtSequence?: string;
  reason?: string;
}

export interface DashboardStats {
  ownedCount: number;
  sharedByMeCount: number;
  sharedWithMeCount: number;
  recentActivity: AuditEventItem[];
}
