import { CheckCircle2, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiClient, getErrorMessage } from '../api/client';
import { AuditActionBadge } from '../components/StatusBadge';
import type {
  AuditAction,
  AuditEventItem,
  AuditVerificationResult,
} from '../types/api';
import { formatDateTime } from '../utils/format';

const ACTION_OPTIONS: Array<{ value: '' | AuditAction; label: string }> = [
  { value: '', label: 'All Actions' },
  { value: 'AUTH_REGISTER', label: 'AUTH_REGISTER' },
  { value: 'AUTH_LOGIN_SUCCESS', label: 'AUTH_LOGIN_SUCCESS' },
  { value: 'AUTH_LOGIN_FAILURE', label: 'AUTH_LOGIN_FAILURE' },
  { value: 'AUTH_LOGOUT', label: 'AUTH_LOGOUT' },
  { value: 'AUTH_PASSWORD_CHANGE', label: 'AUTH_PASSWORD_CHANGE' },
  { value: 'AUTH_SESSION_REVOKE', label: 'AUTH_SESSION_REVOKE' },
  { value: 'DOCUMENT_UPLOAD', label: 'DOCUMENT_UPLOAD' },
  { value: 'DOCUMENT_VIEW', label: 'DOCUMENT_VIEW' },
  { value: 'DOCUMENT_DOWNLOAD', label: 'DOCUMENT_DOWNLOAD' },
  { value: 'DOCUMENT_DELETE', label: 'DOCUMENT_DELETE' },
  { value: 'SHARE_CREATE', label: 'SHARE_CREATE' },
  { value: 'SHARE_UPDATE', label: 'SHARE_UPDATE' },
  { value: 'SHARE_REVOKE', label: 'SHARE_REVOKE' },
  { value: 'ACCESS_DENIED', label: 'ACCESS_DENIED' },
];

export function AuditHistoryPage() {
  const [events, setEvents] = useState<AuditEventItem[]>([]);
  const [verification, setVerification] = useState<AuditVerificationResult | null>(null);
  const [actionFilter, setActionFilter] = useState<'' | AuditAction>('');
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function initAudit() {
      try {
        const res = await apiClient.get<{ events: AuditEventItem[] }>('/audit', {
          params: {
            ...(actionFilter ? { action: actionFilter } : {}),
            limit: 100,
          },
        });
        if (active) {
          setEvents(res.data.events);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Failed to load audit events'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void initAudit();
    return () => {
      active = false;
    };
  }, [actionFilter]);

  useEffect(() => {
    let active = true;
    async function initVerify() {
      try {
        const res = await apiClient.get<AuditVerificationResult>('/audit/verify');
        if (active) {
          setVerification(res.data);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Failed to verify hash chain'));
        }
      }
    }
    void initVerify();
    return () => {
      active = false;
    };
  }, []);

  async function verifyChain() {
    setVerifying(true);
    try {
      const res = await apiClient.get<AuditVerificationResult>('/audit/verify');
      setVerification(res.data);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to verify hash chain'));
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#D9D2C6] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#5B5850]">
            Trust Timeline
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-[#20201E]">
            Audit History
          </h1>
          <p className="mt-1 text-sm text-[#5B5850]">
            Append-only SHA-256 hash-chained log scoped to your account and owned documents.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void verifyChain()}
          disabled={verifying}
          className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`} />
          <span>{verifying ? 'Verifying Chain...' : 'Verify Hash Chain'}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-4 py-3 text-sm text-[#8F3025]"
        >
          {error}
        </div>
      )}

      {verification && (
        <div
          className={`rounded-sm border p-5 ${
            verification.valid
              ? 'border-[#89917A]/45 bg-[#89917A]/12'
              : 'border-[#A43B2E]/40 bg-[#A43B2E]/10'
          }`}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              {verification.valid ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#3F4635] mt-0.5" />
              ) : (
                <ShieldAlert className="h-5 w-5 shrink-0 text-[#8F3025] mt-0.5" />
              )}
              <div>
                <h2
                  className={`text-sm font-semibold ${
                    verification.valid ? 'text-[#3F4635]' : 'text-[#8F3025]'
                  }`}
                >
                  {verification.valid
                    ? 'Hash Chain Integrity Verified'
                    : `Hash Chain Integrity Broken (${verification.reason ?? 'TAMPERED'})`}
                </h2>
                <p className="mt-0.5 text-xs text-[#5B5850]">
                  {verification.totalEvents !== undefined &&
                  verification.verifiedEvents !== undefined
                    ? `Verified ${verification.verifiedEvents} of ${verification.totalEvents} ledger events at ${formatDateTime(verification.checkedAt)}.`
                    : verification.valid
                      ? `Hash chain integrity verified at ${formatDateTime(verification.checkedAt)}.`
                      : `Hash chain integrity check failed at ${formatDateTime(verification.checkedAt)}.`}
                </p>
              </div>
            </div>
            {verification.latestEventHash && (
              <div className="font-mono text-xs text-[#20201E]">
                Tip: {verification.latestEventHash.slice(0, 18)}…
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-[#5B5850]">
          <ShieldCheck className="h-4 w-4 text-[#89917A]" />
          <span>Showing {events.length} scoped events</span>
        </div>

        <select
          aria-label="Filter by audit action"
          value={actionFilter}
          onChange={(e) => {
            setLoading(true);
            setActionFilter(e.target.value as '' | AuditAction);
          }}
          className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] px-3 py-2 text-xs font-medium text-[#20201E] focus:border-[#C56842] focus:outline-none"
        >
          {ACTION_OPTIONS.map((opt) => (
            <option key={opt.label} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-14 animate-pulse rounded-sm border border-[#D9D2C6] bg-[#EDE7DA]/70"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[#D9D2C6] bg-[#FAF7F0] px-6 py-12 text-center text-sm text-[#5B5850]">
          No audit events match the selected filter.
        </div>
      ) : (
        <>
          {/* Mobile Timeline Cards */}
          <div className="space-y-3 md:hidden">
            {events.map((evt) => (
              <article
                key={evt.id}
                className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-4 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <AuditActionBadge action={evt.action} />
                  <span className="font-mono text-[#5B5850]">#{evt.sequence}</span>
                </div>
                <div className="text-[#20201E]">
                  <span className="font-medium">
                    {evt.actor?.email ?? 'Anonymous / Unknown'}
                  </span>
                  {evt.targetUser && evt.targetUser.id !== evt.actor?.id && (
                    <div className="text-[#5B5850]">Target: {evt.targetUser.email}</div>
                  )}
                </div>
                {evt.document?.originalFilename && (
                  <div className="text-[#20201E] break-all">
                    Doc: {evt.document.originalFilename}
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[#D9D2C6] pt-2 font-mono text-[11px] text-[#5B5850]">
                  <span>{evt.eventHash ? `${evt.eventHash.slice(0, 14)}…` : '—'}</span>
                  <span>{formatDateTime(evt.timestamp)}</span>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Hairline Table */}
          <div className="hidden md:block overflow-hidden rounded-sm border border-[#D9D2C6] bg-[#FAF7F0]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#D9D2C6] bg-[#EDE7DA] text-[11px] font-semibold uppercase tracking-wider text-[#5B5850]">
                  <tr>
                    <th className="px-4 py-3">Seq</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Actor / Target</th>
                    <th className="px-4 py-3">Document</th>
                    <th className="px-4 py-3">Chain Hash</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9D2C6] text-xs">
                  {events.map((evt) => (
                    <tr
                      key={evt.id}
                      className="hover:bg-[#EDE7DA]/45 transition-colors duration-150"
                    >
                      <td className="px-4 py-3.5 font-mono text-[#5B5850]">
                        #{evt.sequence}
                      </td>
                      <td className="px-4 py-3.5">
                        <AuditActionBadge action={evt.action} />
                      </td>
                      <td className="px-4 py-3.5 text-[#20201E]">
                        <div>{evt.actor?.email ?? 'Anonymous / Unknown'}</div>
                        {evt.targetUser && evt.targetUser.id !== evt.actor?.id && (
                          <div className="text-[#5B5850]">
                            Target: {evt.targetUser.email}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-[#20201E]">
                        {evt.document?.originalFilename ?? '—'}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[#5B5850]">
                        <div title={evt.eventHash}>
                          {evt.eventHash ? `${evt.eventHash.slice(0, 14)}…` : '—'}
                        </div>
                        <div className="text-[11px] text-[#7B776E]" title={evt.previousHash}>
                          prev:{' '}
                          {evt.previousHash ? `${evt.previousHash.slice(0, 10)}…` : '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[#5B5850]">
                        {formatDateTime(evt.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
