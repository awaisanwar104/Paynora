import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? new PrismaClient({
    // Netlify Database exposes its URL as NETLIFY_DB_URL; locally we use DATABASE_URL.
    datasourceUrl: process.env.DATABASE_URL || process.env.NETLIFY_DB_URL,
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

export type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;
