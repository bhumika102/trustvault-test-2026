import type { AuditAction, EffectiveAccessLevel, SharePermission } from '../types/api';

export function PermissionBadge({
  permission,
}: {
  permission: SharePermission | EffectiveAccessLevel;
}) {
  const styles: Record<string, string> = {
    OWNER: 'border-[#20201E]/30 bg-[#20201E]/8 text-[#20201E]',
    DOWNLOAD: 'border-[#89917A]/45 bg-[#89917A]/15 text-[#3F4635]',
    VIEW: 'border-[#9E6520]/35 bg-[#9E6520]/10 text-[#7A4C14]',
  };

  const labels: Record<string, string> = {
    OWNER: 'Owner',
    DOWNLOAD: 'View & Download',
    VIEW: 'View Only',
  };

  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-medium ${
        styles[permission] ?? 'border-[#D9D2C6] bg-[#EDE7DA] text-[#20201E]'
      }`}
    >
      {labels[permission] ?? permission}
    </span>
  );
}

export function AuditActionBadge({ action }: { action: AuditAction }) {
  const isDanger =
    action === 'ACCESS_DENIED' ||
    action === 'AUTH_LOGIN_FAILURE' ||
    action === 'DOCUMENT_DELETE' ||
    action === 'SHARE_REVOKE';
  const isWarn =
    action === 'SHARE_UPDATE' ||
    action === 'AUTH_LOGOUT' ||
    action === 'AUTH_PASSWORD_CHANGE' ||
    action === 'AUTH_SESSION_REVOKE';
  const isSuccess =
    action === 'DOCUMENT_UPLOAD' ||
    action === 'SHARE_CREATE' ||
    action === 'AUTH_LOGIN_SUCCESS' ||
    action === 'AUTH_REGISTER';

  const color = isDanger
    ? 'border-[#A43B2E]/35 bg-[#A43B2E]/10 text-[#8F3025]'
    : isWarn
      ? 'border-[#9E6520]/35 bg-[#9E6520]/10 text-[#7A4C14]'
      : isSuccess
        ? 'border-[#89917A]/45 bg-[#89917A]/15 text-[#3F4635]'
        : 'border-[#D9D2C6] bg-[#EDE7DA] text-[#20201E]';

  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-[11px] font-medium ${color}`}
    >
      {action}
    </span>
  );
}
