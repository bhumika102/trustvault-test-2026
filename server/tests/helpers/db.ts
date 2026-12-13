import { prisma } from '../../src/lib/prisma.js';

export async function resetDatabaseForTests(): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetDatabaseForTests may only be called in NODE_ENV=test');
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL must be set for tests');
  }

  const host = new URL(dbUrl).hostname.toLowerCase();
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1') {
    throw new Error(
      `Refusing to truncate non-local database host "${host}" during tests`,
    );
  }

  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditEvent", "Share", "DocumentBlob", "Document", "Session", "User" RESTART IDENTITY CASCADE',
  );
}
