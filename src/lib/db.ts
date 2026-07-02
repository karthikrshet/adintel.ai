import { PrismaClient } from "@prisma/client";

// Standard Next.js-safe Prisma singleton: avoids exhausting connections
// during dev hot-reload, where each file edit would otherwise create a
// brand new PrismaClient.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

console.log("Next.js DATABASE_URL:", process.env.DATABASE_URL);

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
