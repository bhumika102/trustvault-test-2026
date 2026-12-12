import {
  CheckCircle2,
  FileText,
  History,
  Share2,
  ShieldAlert,
  Upload,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, getErrorMessage } from '../api/client';
import { AuditActionBadge } from '../components/StatusBadge';
import { useAuth } from '../context/useAuth';
import type { AuditVerificationResult, DashboardStats } from '../types/api';
import { formatDateTime } from '../utils/format';

export function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [verification, setVerification] = useState<AuditVerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [statsRes, verifyRes] = await Promise.all([
          apiClient.get<DashboardStats>('/documents/stats'),
          apiClient.get<AuditVerificationResult>('/audit/verify'),
        ]);
        if (active) {
          setStats(statsRes.data);
          setVerification(verifyRes.data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Failed to load dashboard metrics'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-[#D9D2C6] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#5B5850]">
            Workspace Overview
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight text-[#20201E]">
            Welcome back, {user?.name}
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] transition-colors duration-150"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Document</span>
          </Link>
          <Link
            to="/audit"
            className="inline-flex items-center gap-2 rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#20201E] hover:bg-[#EDE7DA] transition-colors duration-150"
          >
            <History className="h-3.5 w-3.5" />
            <span>Audit History</span>
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-4 py-3 text-sm text-[#8F3025]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-sm border border-[#D9D2C6] bg-[#EDE7DA]/70"
            />
          ))}
        </div>
      ) : (
        stats && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Link
                to="/documents"
                className="group rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 hover:border-[#C56842] transition-colors duration-150"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#5B5850]">
                    Total Uploaded Documents
                  </span>
                  <FileText className="h-4 w-4 text-[#C56842]" />
                </div>
                <p className="mt-4 font-serif text-4xl font-medium tabular-nums text-[#20201E]">
                  {stats.ownedCount}
                </p>
                <p className="mt-2 text-xs text-[#5B5850] group-hover:text-[#20201E] transition-colors">
                  Owned by your account →
                </p>
              </Link>

              <Link
                to="/documents"
                className="group rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 hover:border-[#C56842] transition-colors duration-150"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#5B5850]">
                    Shared With Others
                  </span>
                  <Users className="h-4 w-4 text-[#C56842]" />
                </div>
                <p className="mt-4 font-serif text-4xl font-medium tabular-nums text-[#20201E]">
                  {stats.sharedByMeCount}
                </p>
                <p className="mt-2 text-xs text-[#5B5850] group-hover:text-[#20201E] transition-colors">
                  Active recipient grants →
                </p>
              </Link>

              <Link
                to="/shared"
                className="group rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 hover:border-[#C56842] transition-colors duration-150"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#5B5850]">
                    Shared With Me
                  </span>
                  <Share2 className="h-4 w-4 text-[#C56842]" />
                </div>
                <p className="mt-4 font-serif text-4xl font-medium tabular-nums text-[#20201E]">
                  {stats.sharedWithMeCount}
                </p>
                <p className="mt-2 text-xs text-[#5B5850] group-hover:text-[#20201E] transition-colors">
                  Accessible shared files →
                </p>
              </Link>
            </div>

            {verification && (
              <div
                className={`flex flex-col gap-3 rounded-sm border px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                  verification.valid
                    ? 'border-[#89917A]/45 bg-[#89917A]/12'
                    : 'border-[#A43B2E]/40 bg-[#A43B2E]/10'
                }`}
              >
                <div className="flex items-center gap-3">
                  {verification.valid ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#3F4635]" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#8F3025]" />
                  )}
                  <div className="text-xs">
                    <span
                      className={`font-semibold ${
                        verification.valid ? 'text-[#3F4635]' : 'text-[#8F3025]'
                      }`}
                    >
                      {verification.valid
                        ? 'Audit Ledger Verified'
                        : `Audit Chain Verification Failed (${verification.reason ?? 'TAMPERED'})`}
                    </span>
                    <span className="mx-2 text-[#5B5850]">·</span>
                    <span className="text-[#5B5850]">
                      {verification.totalEvents !== undefined &&
                      verification.verifiedEvents !== undefined
                        ? `${verification.verifiedEvents} of ${verification.totalEvents} events checked at ${formatDateTime(verification.checkedAt)}`
                        : `Hash chain checked at ${formatDateTime(verification.checkedAt)}`}
                    </span>
                  </div>
                </div>
                <Link
                  to="/audit"
                  className="text-xs font-semibold uppercase tracking-wider text-[#20201E] underline underline-offset-4 hover:text-[#C56842]"
                >
                  Inspect Ledger
                </Link>
              </div>
            )}

            <section className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0]">
              <div className="flex items-center justify-between border-b border-[#D9D2C6] px-5 py-4 sm:px-6">
                <h2 className="font-serif text-xl font-medium text-[#20201E]">
                  Recent Activity
                </h2>
                <Link
                  to="/audit"
                  className="text-xs font-semibold uppercase tracking-wider text-[#C56842] hover:text-[#AF5834]"
                >
                  Full History →
                </Link>
              </div>

              {stats.recentActivity.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-[#5B5850]">
                  No audit events recorded for your account yet.
                </div>
              ) : (
                <ul className="divide-y divide-[#D9D2C6]">
                  {stats.recentActivity.map((event) => (
                    <li
                      key={event.id}
                      className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                    >
                      <div className="flex flex-wrap items-center gap-3 min-w-0">
                        <AuditActionBadge action={event.action} />
                        <span className="truncate text-sm text-[#20201E]">
                          {event.document?.originalFilename
                            ? event.document.originalFilename
                            : event.targetUser?.email ||
                              event.actor?.email ||
                              'Account event'}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-[#5B5850]">
                        {formatDateTime(event.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
}
