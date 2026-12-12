import { fileTypeFromBuffer } from 'file-type';
import path from 'node:path';
import { AppError } from '../middleware/errorHandler.js';

export interface ValidatedFileInfo {
  sanitizedOriginalFilename: string;
  extension: string;
  verifiedMimeType: string;
}

interface AllowedTypeRule {
  canonicalMime: string;
  acceptedClaimedMimes: string[];
  kind: 'binary' | 'text';
}

const ALLOWED_EXTENSIONS: Record<string, AllowedTypeRule> = {
  '.pdf': {
    canonicalMime: 'application/pdf',
    acceptedClaimedMimes: ['application/pdf'],
    kind: 'binary',
  },
  '.png': {
    canonicalMime: 'image/png',
    acceptedClaimedMimes: ['image/png'],
    kind: 'binary',
  },
  '.jpg': {
    canonicalMime: 'image/jpeg',
    acceptedClaimedMimes: ['image/jpeg'],
    kind: 'binary',
  },
  '.jpeg': {
    canonicalMime: 'image/jpeg',
    acceptedClaimedMimes: ['image/jpeg'],
    kind: 'binary',
  },
  '.webp': {
    canonicalMime: 'image/webp',
    acceptedClaimedMimes: ['image/webp'],
    kind: 'binary',
  },
  '.docx': {
    canonicalMime:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    acceptedClaimedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/octet-stream',
    ],
    kind: 'binary',
  },
  '.txt': {
    canonicalMime: 'text/plain',
    acceptedClaimedMimes: ['text/plain', 'application/octet-stream'],
    kind: 'text',
  },
  '.md': {
    canonicalMime: 'text/markdown',
    acceptedClaimedMimes: ['text/markdown', 'text/plain', 'application/octet-stream'],
    kind: 'text',
  },
  '.csv': {
    canonicalMime: 'text/csv',
    acceptedClaimedMimes: [
      'text/csv',
      'application/csv',
      'text/plain',
      'application/vnd.ms-excel',
    ],
    kind: 'text',
  },
};

export function sanitizeFilename(rawName: string): string {
  // Strip path separators and null/control characters to prevent path traversal and header injection
  const baseName = path.posix.basename(rawName.replace(/\\/g, '/'));
  const cleaned = baseName
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new AppError(400, 'INVALID_FILENAME', 'Invalid filename');
  }

  return cleaned.slice(0, 200);
}

function isValidUtf8Text(buffer: Buffer): boolean {
  // Reject NUL bytes (strong signal of binary content disguised as text)
  if (buffer.includes(0x00)) {
    return false;
  }

  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decoder.decode(buffer);
    return true;
  } catch {
    return false;
  }
}

function hasValidDocxStructure(buffer: Buffer): boolean {
  if (buffer.length < 22) {
    return false;
  }

  // Locate ZIP End of Central Directory (PK\x05\x06) scanning from end
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buffer.length) {
        eocdOffset = i;
        break;
      }
    }
  }

  if (eocdOffset === -1) {
    return false;
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const cdDiskNumber = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (
    diskNumber !== 0 ||
    cdDiskNumber !== 0 ||
    entriesOnDisk !== totalEntries ||
    totalEntries === 0 ||
    totalEntries > 10000 ||
    cdOffset + cdSize > eocdOffset
  ) {
    return false;
  }

  const entries = new Set<string>();
  let pos = cdOffset;
  const cdEnd = cdOffset + cdSize;

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (pos + 46 > cdEnd || buffer.readUInt32LE(pos) !== 0x02014b50) {
      return false;
    }

    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const nextPos = pos + 46 + nameLen + extraLen + commentLen;

    if (nextPos > cdEnd) {
      return false;
    }

    const entryName = buffer.toString('utf8', pos + 46, pos + 46 + nameLen);
    if (
      !entryName ||
      entryName.includes('\0') ||
      entryName.startsWith('/') ||
      entryName.split('/').includes('..')
    ) {
      return false;
    }

    entries.add(entryName);
    pos = nextPos;
  }

  if (pos !== cdEnd) {
    return false;
  }

  return (
    entries.has('[Content_Types].xml') &&
    entries.has('_rels/.rels') &&
    entries.has('word/document.xml')
  );
}

export async function validateUploadedFile(params: {
  originalFilename: string;
  claimedMimeType: string;
  buffer: Buffer;
  maxBytes: number;
}): Promise<ValidatedFileInfo> {
  if (!params.buffer || params.buffer.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'Uploaded file cannot be empty');
  }

  if (params.buffer.length > params.maxBytes) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      `File exceeds maximum size of ${Math.floor(params.maxBytes / (1024 * 1024))} MB`,
    );
  }

  const sanitizedOriginalFilename = sanitizeFilename(params.originalFilename);
  const ext = path.extname(sanitizedOriginalFilename).toLowerCase();
  const rule = ALLOWED_EXTENSIONS[ext];

  if (!rule) {
    throw new AppError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      'File type is not allowed. Allowed types: PDF, PNG, JPG, WEBP, DOCX, TXT, MD, CSV',
    );
  }

  const claimedMime = params.claimedMimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (claimedMime && !rule.acceptedClaimedMimes.includes(claimedMime)) {
    throw new AppError(
      400,
      'MIME_MISMATCH',
      'Declared MIME type does not match file extension',
    );
  }

  const detected = await fileTypeFromBuffer(params.buffer);

  if (rule.kind === 'binary') {
    if (!detected) {
      throw new AppError(
        400,
        'FILE_SIGNATURE_INVALID',
        'File contents could not be verified as a valid binary document',
      );
    }

    if (ext === '.docx') {
      const isZipBased =
        detected.mime === rule.canonicalMime || detected.mime === 'application/zip';
      if (!isZipBased || !hasValidDocxStructure(params.buffer)) {
        throw new AppError(
          400,
          'FILE_SIGNATURE_MISMATCH',
          'Invalid DOCX archive structure; required Office Open XML entries are missing',
        );
      }
    } else if (detected.mime !== rule.canonicalMime) {
      throw new AppError(
        400,
        'FILE_SIGNATURE_MISMATCH',
        'File magic bytes do not match its extension',
      );
    }
  } else {
    // Text formats must NOT carry binary magic signatures (e.g., PE/ELF/PDF/ZIP disguised as .txt)
    if (detected) {
      throw new AppError(
        400,
        'FILE_SIGNATURE_MISMATCH',
        'Binary file content cannot be uploaded with a text extension',
      );
    }
    if (!isValidUtf8Text(params.buffer)) {
      throw new AppError(
        400,
        'INVALID_TEXT_ENCODING',
        'Text document must be valid UTF-8 without binary null bytes',
      );
    }
  }

  return {
    sanitizedOriginalFilename,
    extension: ext,
    verifiedMimeType: rule.canonicalMime,
  };
}
