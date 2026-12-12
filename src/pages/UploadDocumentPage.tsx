import { FileCheck2, Shield, Upload } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, getErrorMessage } from '../api/client';
import type { DocumentSummary } from '../types/api';
import { formatBytes } from '../utils/format';

const ACCEPTED_EXTENSIONS = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md,.csv';

export function UploadDocumentPage() {
  const navigate = useNavigate();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a document to upload');
      return;
    }

    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await apiClient.post<{ document: DocumentSummary }>('/documents', formData, {
        headers: {
          'X-Idempotency-Key': crypto.randomUUID(),
        },
      });
      navigate(`/documents/${res.data.document.id}/share`, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to upload document'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="border-b border-[#D9D2C6] pb-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#5B5850]">
          Private Ingestion
        </p>
        <h1 className="mt-1 font-serif text-3xl font-medium text-[#20201E]">
          Upload Confidential Document
        </h1>
        <p className="mt-1 text-sm text-[#5B5850]">
          Uploaded files are validated on the server, checksummed with SHA-256, and stored
          under generated private keys.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-sm border border-[#D9D2C6] bg-[#FAF7F0] p-6 space-y-6"
      >
        {error && (
          <div
            role="alert"
            className="rounded-sm border border-[#A43B2E]/35 bg-[#A43B2E]/10 px-4 py-3 text-sm text-[#8F3025]"
          >
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="file-upload"
            className="flex cursor-pointer flex-col items-center justify-center rounded-sm border border-dashed border-[#B9B1A2] bg-[#F5F1E8] px-6 py-12 text-center hover:border-[#C56842] transition-colors duration-150"
          >
            {selectedFile ? (
              <>
                <FileCheck2 className="h-9 w-9 text-[#89917A]" />
                <p className="mt-3 text-sm font-semibold text-[#20201E] break-all">
                  {selectedFile.name}
                </p>
                <p className="mt-1 text-xs text-[#5B5850]">
                  {formatBytes(selectedFile.size)} · Click to select a different file
                </p>
              </>
            ) : (
              <>
                <Upload className="h-9 w-9 text-[#C56842]" />
                <p className="mt-3 text-sm font-medium text-[#20201E]">
                  Choose a document from your device
                </p>
                <p className="mt-1 text-xs text-[#5B5850]">
                  Allowed: PDF, PNG, JPG, WEBP, DOCX, TXT, MD, CSV (up to 10 MB)
                </p>
              </>
            )}
            <input
              id="file-upload"
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        <div className="rounded-sm border border-[#89917A]/35 bg-[#89917A]/10 p-4 flex items-start gap-3 text-xs text-[#3F4635]">
          <Shield className="h-4 w-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            The backend inspects file magic bytes and UTF-8 text integrity before saving.
            Executables, HTML, SVG, and mismatched file extensions are rejected.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#D9D2C6] pt-4">
          <button
            type="button"
            onClick={() => navigate('/documents')}
            className="rounded-sm border border-[#D9D2C6] bg-[#F5F1E8] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#20201E] hover:bg-[#EDE7DA] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!selectedFile || uploading}
            className="rounded-sm bg-[#C56842] px-5 py-2 text-xs font-semibold uppercase tracking-wider text-[#FAF7F0] hover:bg-[#AF5834] disabled:opacity-50 transition-colors"
          >
            {uploading ? 'Uploading & Hashing...' : 'Upload Privately'}
          </button>
        </div>
      </form>
    </div>
  );
}
