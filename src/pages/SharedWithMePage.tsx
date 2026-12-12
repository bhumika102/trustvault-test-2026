import { Download, Eye, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, getErrorMessage } from '../api/client';
import { PermissionBadge } from '../components/StatusBadge';
import type { SharedDocumentSummary } from '../types/api';
import { formatBytes, formatDateTime } from '../utils/format';

export function SharedWithMePage() {
  const [documents, setDocuments] = useState<SharedDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await apiClient.get<{ documents: SharedDocumentSummary[] }>(
          '/documents/shared',
        );
        if (active) {
          setDocuments(res.data.documents);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Failed to load shared documents'));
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

  async function handleDownload(doc: SharedDocumentSummary) {
    try {
      const res = await apiClient.get<Blob>(`/documents/${doc.id}/download`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(getErrorMessage(err, 'Download denied'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D9D2C6] pb-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#5B5850]">
          Incoming Grants
        </p>
        <h1 className="mt-1 font-serif text-3xl font-medium text-[#20201E]">
          Shared With Me
        </h1>
        <p className="mt-1 text-sm text-[#5B5850]">
          Documents shared with your account. Permissions are checked on every server request.
        </p>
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
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-16 animate-pulse rounded-sm border border-[#D9D2C6] bg-[#EDE7DA]/70"
            />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[#D9D2C6] bg-[#FAF7F0] px-6 py-14 text-center">
          <Share2 className="mx-auto h-9 w-9 text-[#8E897F]" />
          <h2 className="mt-3 font-serif text-xl font-medium text-[#20201E]">
            No shared documents
          </h2>
          <p className="mt-1 text-sm text-[#5B5850]">
            Documents shared with your email address will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="space-y-3 md:hidden">
            {documents.map((doc) => (
              <article
                key={doc.id}
                className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-medium text-[#20201E] break-all">
                      {doc.originalFilename}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5B5850]">{formatBytes(doc.size)}</p>
                  </div>
                  <PermissionBadge permission={doc.permission} />
                </div>
                <div className="text-xs text-[#5B5850]">
                  <span className="font-medium text-[#20201E]">{doc.owner.name}</span> ·{' '}
                  {doc.owner.email}
                  <div className="mt-0.5">Shared {formatDateTime(doc.sharedAt)}</div>
                </div>
                <div className="flex gap-2 pt-1">
                  <Link
                    to={`/documents/${doc.id}/view`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-2 text-xs font-medium text-[#20201E]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View</span>
                  </Link>
                  {doc.permission === 'DOWNLOAD' && (
                    <button
                      type="button"
                      onClick={() => void handleDownload(doc)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#89917A]/45 bg-[#89917A]/15 px-3 py-2 text-xs font-medium text-[#3F4635]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </button>
                  )}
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
                    <th className="px-5 py-3.5">Document</th>
                    <th className="px-5 py-3.5">Owner</th>
                    <th className="px-5 py-3.5">Permission</th>
                    <th className="px-5 py-3.5">Shared</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9D2C6]">
                  {documents.map((doc) => (
                    <tr
                      key={doc.id}
                      className="hover:bg-[#EDE7DA]/45 transition-colors duration-150"
                    >
                      <td className="px-5 py-4">
                        <div className="font-medium text-[#20201E]">{doc.originalFilename}</div>
                        <div className="mt-0.5 text-xs text-[#5B5850]">
                          {formatBytes(doc.size)}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-[#20201E]">{doc.owner.name}</div>
                        <div className="text-xs text-[#5B5850]">{doc.owner.email}</div>
                      </td>
                      <td className="px-5 py-4">
                        <PermissionBadge permission={doc.permission} />
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-[#5B5850]">
                        {formatDateTime(doc.sharedAt)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            to={`/documents/${doc.id}/view`}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-1.5 text-xs font-medium text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </Link>
                          {doc.permission === 'DOWNLOAD' && (
                            <button
                              type="button"
                              onClick={() => void handleDownload(doc)}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#89917A]/45 bg-[#89917A]/15 px-3 py-1.5 text-xs font-medium text-[#3F4635] hover:bg-[#89917A]/25 transition-colors"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>Download</span>
                            </button>
                          )}
                        </div>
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
