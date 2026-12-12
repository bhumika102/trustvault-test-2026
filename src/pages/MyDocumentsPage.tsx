import { Download, Eye, FileText, Share2, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, getErrorMessage } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { DocumentSummary } from '../types/api';
import { formatBytes, formatDateTime } from '../utils/format';

export function MyDocumentsPage() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await apiClient.get<{ documents: DocumentSummary[] }>('/documents/mine');
        if (active) {
          setDocuments(res.data.documents);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Failed to load documents'));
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

  async function handleDownload(doc: DocumentSummary) {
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
      setError(getErrorMessage(err, 'Download failed'));
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/documents/${deleteTarget.id}`);
      setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete document'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#D9D2C6] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#5B5850]">
            Document Repository
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium text-[#20201E]">
            My Documents
          </h1>
          <p className="mt-1 text-sm text-[#5B5850]">
            Private files owned by your account. Manage sharing permissions or revoke access.
          </p>
        </div>
        <Link
          to="/upload"
          className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] transition-colors"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload Document</span>
        </Link>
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
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-16 animate-pulse rounded-sm border border-[#D9D2C6] bg-[#EDE7DA]/70"
            />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[#D9D2C6] bg-[#FAF7F0] px-6 py-14 text-center">
          <FileText className="mx-auto h-9 w-9 text-[#8E897F]" />
          <h2 className="mt-3 font-serif text-xl font-medium text-[#20201E]">
            No documents uploaded
          </h2>
          <p className="mt-1 text-sm text-[#5B5850]">
            Upload your first confidential document to store and share it securely.
          </p>
          <Link
            to="/upload"
            className="mt-5 inline-flex items-center gap-2 rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Document</span>
          </Link>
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
                <div>
                  <h2 className="font-medium text-[#20201E] break-all">
                    {doc.originalFilename}
                  </h2>
                  <p className="mt-1 font-mono text-[11px] text-[#5B5850]">
                    SHA-256: {doc.checksum.slice(0, 16)}…
                  </p>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5B5850]">
                  <span>{formatBytes(doc.size)}</span>
                  <span>{doc.activeShareCount ?? 0} active shares</span>
                  <span>{formatDateTime(doc.createdAt)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    to={`/documents/${doc.id}/view`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-2 text-xs font-medium text-[#20201E]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View</span>
                  </Link>
                  <Link
                    to={`/documents/${doc.id}/share`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#C56842]/40 bg-[#C56842]/10 px-3 py-2 text-xs font-medium text-[#9D4A29]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDownload(doc)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-3 py-2 text-xs font-medium text-[#20201E]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(doc)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-3 py-2 text-xs font-medium text-[#8F3025]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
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
                    <th className="px-5 py-3.5">Size</th>
                    <th className="px-5 py-3.5">Shares</th>
                    <th className="px-5 py-3.5">Uploaded</th>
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
                        <div className="mt-0.5 font-mono text-xs text-[#5B5850]">
                          SHA-256: {doc.checksum.slice(0, 16)}…
                        </div>
                      </td>
                      <td className="px-5 py-4 text-[#5B5850] tabular-nums">
                        {formatBytes(doc.size)}
                      </td>
                      <td className="px-5 py-4 text-[#5B5850] tabular-nums">
                        {doc.activeShareCount ?? 0} active
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-[#5B5850]">
                        {formatDateTime(doc.createdAt)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            to={`/documents/${doc.id}/view`}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-2.5 py-1.5 text-xs font-medium text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </Link>
                          <Link
                            to={`/documents/${doc.id}/share`}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#C56842]/40 bg-[#C56842]/10 px-2.5 py-1.5 text-xs font-medium text-[#9D4A29] hover:bg-[#C56842]/20 transition-colors"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            <span>Share</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleDownload(doc)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-2.5 py-1.5 text-xs font-medium text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Download</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(doc)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-2.5 py-1.5 text-xs font-medium text-[#8F3025] hover:bg-[#A43B2E]/20 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Document"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.originalFilename}"? All active shares will be immediately revoked and the stored file will be removed.`
            : ''
        }
        confirmLabel="Delete Document"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
