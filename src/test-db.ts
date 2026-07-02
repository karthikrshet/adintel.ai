import { PrismaClient } from "@prisma/client";

const PASSWORDS = [
  "kartik@123",
  "kartik123",
  "kartikshet330",
  "kartikshet330D",
  "12345",
  "root123",
  "admin123",
  "password123",
  "Postgres123",
  "Postgres@123",
  "postgres123",
  "postgres@123",
];

const PORTS = [5432, 5433];

async function testConnection(url: string) {
  const prisma = new PrismaClient({
    datasources: {
      db: { url },
    },
  });
  try {
    await prisma.$connect();
    // Try a simple query
    await prisma.$executeRawUnsafe("SELECT 1");
    await prisma.$disconnect();
    return true;
  } catch (err) {
    await prisma.$disconnect();
    return false;
  }
}

async function main() {
  console.log("Testing database connections...");
  for (const port of PORTS) {
    for (const pwd of PASSWORDS) {
      const url = `postgresql://postgres:${pwd}@localhost:${port}/postgres?schema=public`;
      console.log(`Trying ${url.replace(pwd, "***")}...`);
      const ok = await testConnection(url);
      if (ok) {
        console.log(`\n🎉 SUCCESS! Working DATABASE_URL:`);
        console.log(`postgresql://postgres:${pwd}@localhost:${port}/adintel?schema=public`);
        return;
      }
    }
  }
  console.log("\n❌ No combination worked.");
}

main().catch(console.error);
