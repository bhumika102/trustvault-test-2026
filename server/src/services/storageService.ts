import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { getEnv } from '../config/env.js';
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

class R2StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(params: {
    endpoint: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
  }) {
    this.bucket = params.bucket;
    this.client = new S3Client({
      region: 'auto',
      endpoint: params.endpoint,
      credentials: {
        accessKeyId: params.accessKeyId,
        secretAccessKey: params.secretAccessKey,
      },
    });
  }

  async putObject(params: {
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<void> {
    const safeKey = assertSafeStorageKey(params.key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
        Body: params.body,
        ContentType: params.contentType,
      }),
    );
  }

  async getObjectStream(key: string): Promise<Readable> {
    const safeKey = assertSafeStorageKey(key);
    let result;
    try {
      result = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: safeKey,
        }),
      );
    } catch (err) {
      const s3Err = err as {
        name?: string;
        Code?: string;
        $metadata?: { httpStatusCode?: number };
      };
      if (
        s3Err?.name === 'NoSuchKey' ||
        s3Err?.Code === 'NoSuchKey' ||
        s3Err?.$metadata?.httpStatusCode === 404
      ) {
        throw new AppError(404, 'OBJECT_NOT_FOUND', 'Document file not found in storage');
      }
      throw err;
    }

    if (!result.Body) {
      throw new AppError(404, 'OBJECT_NOT_FOUND', 'Document file not found in storage');
    }

    if (result.Body instanceof Readable) {
      return result.Body;
    }

    // Handle Web ReadableStream or byte array transform in SDK v3
    const bodyWithTransform = result.Body as {
      transformToByteArray?: () => Promise<Uint8Array>;
    };
    if (typeof bodyWithTransform.transformToByteArray === 'function') {
      const bytes = await bodyWithTransform.transformToByteArray();
      return Readable.from(Buffer.from(bytes));
    }

    throw new AppError(500, 'STORAGE_STREAM_ERROR', 'Unable to read object stream');
  }

  async deleteObject(key: string): Promise<void> {
    const safeKey = assertSafeStorageKey(key);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    );
  }
}

let cachedProvider: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (cachedProvider) {
    return cachedProvider;
  }

  const env = getEnv();
  if (env.STORAGE_DRIVER === 'r2') {
    const endpoint =
      env.R2_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    cachedProvider = new R2StorageProvider({
      endpoint,
      accessKeyId: env.R2_ACCESS_KEY_ID!,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      bucket: env.R2_BUCKET_NAME!,
    });
  } else {
    cachedProvider = new LocalStorageProvider(env.LOCAL_STORAGE_PATH);
  }

  return cachedProvider;
}

export function resetStorageProviderCache(): void {
  cachedProvider = null;
}
