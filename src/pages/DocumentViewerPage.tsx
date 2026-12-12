import { ArrowLeft, Download, Lock, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiClient, getErrorMessage } from '../api/client';
import { PermissionBadge } from '../components/StatusBadge';
import type { DocumentMetadata } from '../types/api';
import { formatBytes, formatDateTime } from '../utils/format';

export function DocumentViewerPage() {
  const { id } = useParams<{ id: string }>();
  const viewKeyRef = useRef<string>(crypto.randomUUID());

  const [doc, setDoc] = useState<DocumentMetadata | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function loadDocument() {
      if (!id) return;
      setLoading(true);
      setError(null);
      setTextPreview(null);
      setBlobUrl(null);

      try {
        const metaRes = await apiClient.get<{ document: DocumentMetadata }>(`/documents/${id}`);
        if (!active) return;
        const meta = metaRes.data.document;
        setDoc(meta);

        const viewRes = await apiClient.get<Blob>(`/documents/${id}/view`, {
          responseType: 'blob',
          headers: {
            'X-Idempotency-Key': viewKeyRef.current,
          },
        });
        if (!active) return;

        if (meta.mimeType.startsWith('text/')) {
          const text = await viewRes.data.text();
          if (active) setTextPreview(text);
        } else {
          createdUrl = URL.createObjectURL(viewRes.data);
          if (active) setBlobUrl(createdUrl);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err, 'Unable to load document or access was revoked'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadDocument();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [id]);

  async function handleDownload() {
    if (!doc || !doc.canDownload) return;
    setDownloading(true);
    setError(null);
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
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#D9D2C6] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <Link
            to={doc?.canShare ? '/documents' : '/shared'}
            className="mt-1 shrink-0 rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-2 text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
            aria-label="Back to document list"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-serif text-2xl font-medium text-[#20201E] break-all">
              {doc ? doc.originalFilename : 'Document Viewer'}
            </h1>
            {doc && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#5B5850]">
                <PermissionBadge permission={doc.accessLevel} />
                <span>· {formatBytes(doc.size)}</span>
                <span>· Owner: {doc.owner.name}</span>
                <span>· {formatDateTime(doc.createdAt)}</span>
              </div>
            )}
          </div>
        </div>

        {doc && (
          <div className="flex flex-wrap items-center gap-2">
            {doc.canShare && (
              <Link
                to={`/documents/${doc.id}/share`}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
              >
                <Share2 className="h-3.5 w-3.5 text-[#C56842]" />
                <span>Manage Shares</span>
              </Link>
            )}
            {doc.canDownload ? (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#C56842] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] disabled:opacity-50 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloading ? 'Downloading...' : 'Download'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#9E6520]/35 bg-[#9E6520]/10 px-3 py-2 text-xs font-medium text-[#7A4C14]">
                <Lock className="h-3.5 w-3.5" />
                <span>Download Disabled (View Only)</span>
              </span>
            )}
          </div>
        )}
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
        <div className="h-[60vh] animate-pulse rounded-sm border border-[#D9D2C6] bg-[#EDE7DA]/70 flex items-center justify-center text-sm text-[#5B5850]">
          Streaming authenticated document...
        </div>
      ) : (
        doc && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-sm border border-[#D9D2C6] bg-[#FAF7F0]">
              {textPreview !== null ? (
                <pre className="max-h-[65vh] sm:max-h-[72vh] overflow-auto p-5 sm:p-7 font-mono text-sm leading-relaxed text-[#20201E] whitespace-pre-wrap break-words">
                  {textPreview}
                </pre>
              ) : blobUrl && doc.mimeType === 'application/pdf' ? (
                <iframe
                  title={doc.originalFilename}
                  src={blobUrl}
                  className="h-[65vh] sm:h-[75vh] w-full bg-[#FAF7F0]"
                />
              ) : blobUrl && doc.mimeType.startsWith('image/') ? (
                <div className="flex max-h-[65vh] sm:max-h-[75vh] items-center justify-center overflow-auto bg-[#EDE7DA]/50 p-4 sm:p-8">
                  <img
                    src={blobUrl}
                    alt={doc.originalFilename}
                    className="max-h-[58vh] sm:max-h-[68vh] max-w-full rounded-sm border border-[#D9D2C6] object-contain"
                  />
                </div>
              ) : (
                <div className="px-6 py-16 text-center">
                  <p className="font-serif text-lg text-[#20201E]">
                    Inline browser preview is unavailable for {doc.mimeType}.
                  </p>
                  <p className="mt-1.5 text-xs text-[#5B5850]">
                    {doc.canDownload
                      ? 'Use the Download button above to open this document locally.'
                      : 'Your VIEW-only permission does not permit downloading this file format.'}
                  </p>
                </div>
              )}
            </div>

            {/* Document Trust Panel (real server-verified metadata) */}
            <section className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-5">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5B5850]">
                Document Trust Panel
              </h2>
              <dl className="mt-3 grid gap-4 sm:grid-cols-4 text-xs">
                <div>
                  <dt className="text-[#5B5850]">Server Access Level</dt>
                  <dd className="mt-1">
                    <PermissionBadge permission={doc.accessLevel} />
                  </dd>
                </div>
                <div>
                  <dt className="text-[#5B5850]">Owner</dt>
                  <dd className="mt-1 text-[#20201E]">
                    {doc.owner.name} ({doc.owner.email})
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[#5B5850]">SHA-256 Digest</dt>
                  <dd className="mt-1 font-mono text-[#20201E] break-all">
                    {doc.checksum}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        )
      )}
    </div>
  );
}
