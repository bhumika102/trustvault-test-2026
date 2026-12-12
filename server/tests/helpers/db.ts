import { prisma } from '../../src/lib/prisma.js';

export async function resetDatabaseForTests(): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetDatabaseForTests may only be called in NODE_ENV=test');
  }

  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditEvent", "Share", "Document", "Session", "User" RESTART IDENTITY CASCADE',
  );
}
