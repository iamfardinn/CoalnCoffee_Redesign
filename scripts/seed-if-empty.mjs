// Adds the café, tables and menu (prisma/seed.ts), but only to an empty
// database. A live database is never re-seeded, so prices and stock a manager
// has changed are kept. Used by scripts/vercel-build.mjs.

import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
let cafes;
try {
  cafes = await prisma.restaurant.count();
} finally {
  await prisma.$disconnect();
}

if (cafes > 0) {
  console.log("The database already has a café: first-time setup skipped.");
} else {
  console.log("Empty database: adding the café, tables and menu.");
  const result = spawnSync("npx tsx prisma/seed.ts", { stdio: "inherit", shell: true });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
