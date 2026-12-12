import { ArrowLeft, Search, ShieldAlert, UserPlus, UserX } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiClient, getErrorMessage } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PermissionBadge } from '../components/StatusBadge';
import type { DocumentMetadata, SharePermission, ShareRecord } from '../types/api';
import { formatBytes, formatDateTime } from '../utils/format';

export function ShareDocumentPage() {
  const { id } = useParams<{ id: string }>();

  const [doc, setDoc] = useState<DocumentMetadata | null>(null);
  const [activeShares, setActiveShares] = useState<ShareRecord[]>([]);
  const [revokedShares, setRevokedShares] = useState<ShareRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [emailInput, setEmailInput] = useState('');
  const [lookupUser, setLookupUser] = useState<{
    name: string;
    email: string;
  } | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [permission, setPermission] = useState<SharePermission>('VIEW');
  const [sharing, setSharing] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<ShareRecord | null>(null);
  const [revoking, setRevoking] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [docRes, sharesRes] = await Promise.all([
        apiClient.get<{ document: DocumentMetadata }>(`/documents/${id}`),
        apiClient.get<{ activeShares: ShareRecord[]; revokedShares: ShareRecord[] }>(
          `/documents/${id}/shares`,
        ),
      ]);
      setDoc(docRes.data.document);
      setActiveShares(sharesRes.data.activeShares);
      setRevokedShares(sharesRes.data.revokedShares);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load sharing settings'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    async function init() {
      if (!id) return;
      try {
        const [docRes, sharesRes] = await Promise.all([
          apiClient.get<{ document: DocumentMetadata }>(`/documents/${id}`),
          apiClient.get<{ activeShares: ShareRecord[]; revokedShares: ShareRecord[] }>(
            `/documents/${id}/shares`,
          ),
        ]);
        if (active) {
          setDoc(docRes.data.document);
          setActiveShares(sharesRes.data.activeShares);
          setRevokedShares(sharesRes.data.revokedShares);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Unable to load sharing settings'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [id]);

  async function handleLookup() {
    setError(null);
    setNotice(null);
    setLookupUser(null);
    if (!emailInput.trim()) return;

    setLookingUp(true);
    try {
      const res = await apiClient.get<{
        user: { name: string; email: string };
      }>('/users/lookup', {
        params: { email: emailInput.trim() },
      });
      setLookupUser(res.data.user);
    } catch (err) {
      setError(getErrorMessage(err, 'Registered user not found'));
    } finally {
      setLookingUp(false);
    }
  }

  async function handleShareSubmit(e: FormEvent) {
    e.preventDefault();
    if (!id || !emailInput.trim()) return;

    setError(null);
    setNotice(null);
    setSharing(true);
    try {
      await apiClient.post(`/documents/${id}/shares`, {
        recipientEmail: emailInput.trim(),
        permission,
      });
      setEmailInput('');
      setLookupUser(null);
      setNotice('Document access granted and recorded in the audit ledger.');
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to grant access'));
    } finally {
      setSharing(false);
    }
  }

  async function handleChangePermission(share: ShareRecord, nextPerm: SharePermission) {
    if (!id || share.permission === nextPerm) return;
    setError(null);
    setNotice(null);
    try {
      await apiClient.patch(`/documents/${id}/shares/${share.id}`, {
        permission: nextPerm,
      });
      setNotice(`Updated ${share.recipient.email} to ${nextPerm}.`);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update permission'));
    }
  }

  async function confirmRevoke() {
    if (!id || !revokeTarget) return;
    setRevoking(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.delete(`/documents/${id}/shares/${revokeTarget.id}`);
      setNotice(`Access for ${revokeTarget.recipient.email} has been revoked immediately.`);
      setRevokeTarget(null);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to revoke access'));
    } finally {
      setRevoking(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 animate-pulse rounded-sm bg-[#EDE7DA]" />
        <div className="h-64 animate-pulse rounded-sm bg-[#EDE7DA]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 border-b border-[#D9D2C6] pb-5">
        <Link
          to="/documents"
          className="mt-1 rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-2 text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
          aria-label="Back to My Documents"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#5B5850]">
            Access Control
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-[#20201E]">
            Manage Sharing &amp; Revocation
          </h1>
          {doc && (
            <p className="mt-1 text-sm text-[#5B5850] break-all">
              Document:{' '}
              <span className="font-medium text-[#20201E]">{doc.originalFilename}</span>
            </p>
          )}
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

      {notice && (
        <div className="rounded-sm border border-[#89917A]/45 bg-[#89917A]/15 px-4 py-3 text-sm text-[#3F4635]">
          {notice}
        </div>
      )}

      {doc && (
        <>
          {/* Document Trust Panel (real backend metadata) */}
          <section className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-5">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5B5850]">
              Document Verification Record
            </h2>
            <dl className="mt-3 grid gap-4 sm:grid-cols-4 text-xs">
              <div>
                <dt className="text-[#5B5850]">SHA-256 Checksum</dt>
                <dd
                  className="mt-0.5 truncate font-mono text-[#20201E]"
                  title={doc.checksum}
                >
                  {doc.checksum}
                </dd>
              </div>
              <div>
                <dt className="text-[#5B5850]">Verified MIME / Size</dt>
                <dd className="mt-0.5 text-[#20201E]">
                  {doc.mimeType} ({formatBytes(doc.size)})
                </dd>
              </div>
              <div>
                <dt className="text-[#5B5850]">Active Grants</dt>
                <dd className="mt-0.5 font-medium text-[#20201E]">
                  {activeShares.length} recipient{activeShares.length === 1 ? '' : 's'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5B5850]">Uploaded</dt>
                <dd className="mt-0.5 font-mono text-[#20201E]">
                  {formatDateTime(doc.createdAt)}
                </dd>
              </div>
            </dl>
          </section>

          <form
            onSubmit={handleShareSubmit}
            className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 space-y-5"
          >
            <h2 className="font-serif text-xl font-medium text-[#20201E]">
              Share with Registered User
            </h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="recipient-email"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
                >
                  Recipient Email
                </label>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="recipient-email"
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => {
                      setEmailInput(e.target.value);
                      setLookupUser(null);
                    }}
                    placeholder="colleague@company.com"
                    className="w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2 text-sm text-[#20201E] placeholder-[#8E897F] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleLookup()}
                    disabled={lookingUp || !emailInput.trim()}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#20201E] hover:bg-[#EDE7DA] disabled:opacity-50 transition-colors"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>{lookingUp ? 'Checking...' : 'Verify User'}</span>
                  </button>
                </div>
                {lookupUser && (
                  <p className="mt-2 text-xs font-medium text-[#3F4635]">
                    Verified registered user: {lookupUser.name} ({lookupUser.email})
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="share-permission"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#20201E]"
                >
                  Permission
                </label>
                <select
                  id="share-permission"
                  value={permission}
                  onChange={(e) => setPermission(e.target.value as SharePermission)}
                  className="mt-2 w-full rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3.5 py-2 text-sm text-[#20201E] focus:border-[#C56842] focus:bg-[#FAF7F0] focus:outline-none"
                >
                  <option value="VIEW">VIEW (View Only)</option>
                  <option value="DOWNLOAD">DOWNLOAD (View &amp; Download)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-[#D9D2C6] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-[#5B5850]">
                Limitation: Recipients with DOWNLOAD permission retain any files already saved
                locally prior to revocation.
              </p>
              <button
                type="submit"
                disabled={sharing || !emailInput.trim()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] disabled:opacity-50 transition-colors"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{sharing ? 'Granting...' : 'Grant Access'}</span>
              </button>
            </div>
          </form>

          <div className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] overflow-hidden">
            <div className="border-b border-[#D9D2C6] px-5 py-4 sm:px-6">
              <h2 className="font-serif text-xl font-medium text-[#20201E]">
                Active Access ({activeShares.length})
              </h2>
            </div>

            {activeShares.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-[#5B5850]">
                This document is private and not currently shared with any user.
              </div>
            ) : (
              <>
                {/* Mobile Share Cards */}
                <div className="divide-y divide-[#D9D2C6] md:hidden">
                  {activeShares.map((share) => (
                    <div key={share.id} className="p-4 space-y-3">
                      <div>
                        <div className="font-medium text-[#20201E]">{share.recipient.name}</div>
                        <div className="text-xs text-[#5B5850]">{share.recipient.email}</div>
                        <div className="mt-1 font-mono text-[11px] text-[#5B5850]">
                          Granted {formatDateTime(share.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Permission for ${share.recipient.email}`}
                          value={share.permission}
                          onChange={(e) =>
                            void handleChangePermission(
                              share,
                              e.target.value as SharePermission,
                            )
                          }
                          className="flex-1 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-2 text-xs font-medium text-[#20201E]"
                        >
                          <option value="VIEW">VIEW</option>
                          <option value="DOWNLOAD">DOWNLOAD</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setRevokeTarget(share)}
                          className="inline-flex items-center gap-1.5 rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-3 py-2 text-xs font-medium text-[#8F3025]"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          <span>Revoke</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#D9D2C6] bg-[#EDE7DA] text-[11px] font-semibold uppercase tracking-wider text-[#5B5850]">
                      <tr>
                        <th className="px-6 py-3">Recipient</th>
                        <th className="px-6 py-3">Permission</th>
                        <th className="px-6 py-3">Granted</th>
                        <th className="px-6 py-3 text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D9D2C6]">
                      {activeShares.map((share) => (
                        <tr key={share.id}>
                          <td className="px-6 py-4">
                            <div className="font-medium text-[#20201E]">
                              {share.recipient.name}
                            </div>
                            <div className="text-xs text-[#5B5850]">
                              {share.recipient.email}
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <select
                              aria-label={`Permission for ${share.recipient.email}`}
                              value={share.permission}
                              onChange={(e) =>
                                void handleChangePermission(
                                  share,
                                  e.target.value as SharePermission,
                                )
                              }
                              className="rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-2.5 py-1.5 text-xs font-medium text-[#20201E] focus:border-[#C56842] focus:outline-none"
                            >
                              <option value="VIEW">VIEW</option>
                              <option value="DOWNLOAD">DOWNLOAD</option>
                            </select>
                          </td>
                          <td className="px-6 py-4 font-mono text-xs text-[#5B5850]">
                            {formatDateTime(share.createdAt)}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(share)}
                              className="inline-flex items-center gap-1.5 rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-3 py-1.5 text-xs font-medium text-[#8F3025] hover:bg-[#A43B2E]/20 transition-colors"
                            >
                              <UserX className="h-3.5 w-3.5" />
                              <span>Revoke Now</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {revokedShares.length > 0 && (
            <div className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] overflow-hidden">
              <div className="flex items-center gap-2 border-b border-[#D9D2C6] bg-[#EDE7DA]/60 px-6 py-3.5">
                <ShieldAlert className="h-4 w-4 text-[#5B5850]" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#5B5850]">
                  Revoked Shares ({revokedShares.length})
                </h2>
              </div>
              <ul className="divide-y divide-[#D9D2C6]">
                {revokedShares.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs text-[#5B5850]"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[#20201E] font-medium">{s.recipient.name}</span>
                      <span>({s.recipient.email})</span>
                      <span>— prior</span>
                      <PermissionBadge permission={s.permission} />
                    </span>
                    <span className="font-mono">
                      Revoked {s.revokedAt ? formatDateTime(s.revokedAt) : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Document Access"
        description={
          revokeTarget
            ? `Immediately revoke access for ${revokeTarget.recipient.name} (${revokeTarget.recipient.email})? All subsequent view and download API requests will fail immediately.`
            : ''
        }
        confirmLabel="Revoke Immediately"
        busy={revoking}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => void confirmRevoke()}
      />
    </div>
  );
}
