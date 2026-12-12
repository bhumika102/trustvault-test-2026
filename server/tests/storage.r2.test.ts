import { S3Client } from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../src/config/env.js';
import { AppError } from '../src/middleware/errorHandler.js';
import {
  getStorageProvider,
  resetStorageProviderCache,
} from '../src/services/storageService.js';

describe('R2 Storage Provider Error Handling', () => {
  const originalDriver = process.env.STORAGE_DRIVER;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = originalDriver;
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET_NAME;
    resetEnvCache();
    resetStorageProviderCache();
  });

  it('maps Cloudflare R2 NoSuchKey errors to 404 OBJECT_NOT_FOUND', async () => {
    process.env.STORAGE_DRIVER = 'r2';
    process.env.R2_ACCOUNT_ID = 'acct123';
    process.env.R2_ACCESS_KEY_ID = 'key123';
    process.env.R2_SECRET_ACCESS_KEY = 'secret123';
    process.env.R2_BUCKET_NAME = 'trustvault-private';
    resetEnvCache();
    resetStorageProviderCache();

    const noSuchKeyErr = Object.assign(new Error('The specified key does not exist.'), {
      name: 'NoSuchKey',
      $metadata: { httpStatusCode: 404 },
    });

    vi.spyOn(S3Client.prototype, 'send').mockRejectedValueOnce(noSuchKeyErr);

    const provider = getStorageProvider();
    await expect(provider.getObjectStream('docs/u1/missing.pdf')).rejects.toMatchObject({
      statusCode: 404,
      code: 'OBJECT_NOT_FOUND',
    } satisfies Partial<AppError>);
  });
});
