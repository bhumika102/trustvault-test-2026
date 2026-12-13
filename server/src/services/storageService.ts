import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { getEnv } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { AppError } from '../middleware/errorHandler.js';

export interface StorageProvider {
  putObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<void>;
  getObjectStream(key: string): Promise<Readable>;
  deleteObject(key: string): Promise<void>;
}

function assertSafeStorageKey(key: string): string {
  const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    !normalized ||
    normalized.includes('..') ||
    normalized.includes('\0') ||
    !/^[a-zA-Z0-9/_.-]+$/.test(normalized)
  ) {
    throw new AppError(400, 'INVALID_STORAGE_KEY', 'Invalid storage key');
  }
  return normalized;
}

class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(basePath: string) {
    this.rootDir = path.resolve(process.cwd(), basePath);
  }

  private resolveSafePath(key: string): string {
    const safeKey = assertSafeStorageKey(key);
    const resolved = path.resolve(this.rootDir, safeKey);
    const rootWithSep = this.rootDir.endsWith(path.sep)
      ? this.rootDir
      : `${this.rootDir}${path.sep}`;

    if (!resolved.startsWith(rootWithSep)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Path traversal detected');
    }
    return resolved;
  }

  async putObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<void> {
    const targetPath = this.resolveSafePath(params.key);
    await fsPromises.mkdir(path.dirname(targetPath), { recursive: true });
    await fsPromises.writeFile(targetPath, params.body, { mode: 0o600 });
  }

  async getObjectStream(key: string): Promise<Readable> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fsPromises.access(targetPath, fs.constants.R_OK);
    } catch {
      throw new AppError(404, 'OBJECT_NOT_FOUND', 'Document file not found in storage');
    }
    return fs.createReadStream(targetPath);
  }

  async deleteObject(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fsPromises.unlink(targetPath);
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code !== 'ENOENT') {
        throw err;
      }
    }
  }
}

class PostgresStorageProvider implements StorageProvider {
  async putObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<void> {
    const safeKey = assertSafeStorageKey(params.key);
    // Pass a Uint8Array view directly to avoid duplicating the uploaded buffer in memory
    const dataView = new Uint8Array(
      params.body.buffer as ArrayBuffer,
      params.body.byteOffset,
      params.body.byteLength,
    );

    await prisma.documentBlob.create({
      data: {
        storageKey: safeKey,
        contentType: params.contentType,
        size: params.body.byteLength,
        data: dataView,
      },
    });
  }

  async getObjectStream(key: string): Promise<Readable> {
    const safeKey = assertSafeStorageKey(key);
    const blob = await prisma.documentBlob.findUnique({
      where: { storageKey: safeKey },
      select: { data: true },
    });

    if (!blob) {
      throw new AppError(404, 'OBJECT_NOT_FOUND', 'Document file not found in storage');
    }

    return Readable.from([blob.data]);
  }

  async deleteObject(key: string): Promise<void> {
    const safeKey = assertSafeStorageKey(key);
    await prisma.documentBlob.deleteMany({
      where: { storageKey: safeKey },
    });
  }
}

let cachedProvider: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (cachedProvider) {
    return cachedProvider;
  }

  const env = getEnv();
  if (env.STORAGE_DRIVER === 'postgres') {
    cachedProvider = new PostgresStorageProvider();
  } else {
    cachedProvider = new LocalStorageProvider(env.LOCAL_STORAGE_PATH);
  }

  return cachedProvider;
}

export function resetStorageProviderCache(): void {
  cachedProvider = null;
}
