import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { marketingPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.marketingPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.marketingPrisma = prisma;

export * from '@prisma/client';
export * from './agent-runs.js';
export * from './passwords.js';
