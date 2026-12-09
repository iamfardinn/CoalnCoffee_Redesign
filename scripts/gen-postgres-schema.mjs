// Generates prisma/postgres/schema.prisma from prisma/schema.prisma (SQLite),
// so there is only one schema to maintain. Run with `npm run db:pg-schema`.
//
// Then create a PostgreSQL migration for the change with:
//   npx prisma migrate dev --schema prisma/postgres/schema.prisma --name <change>
// (against a PostgreSQL database), or deploy existing ones with `npm run db:deploy:pg`.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "prisma", "schema.prisma"), "utf8");

if (!/provider\s*=\s*"sqlite"/.test(source)) {
  console.error('prisma/schema.prisma must use provider = "sqlite"');
  process.exit(1);
}

const body = source
  // drop the explanatory header of the source file
  .replace(/^(\/\/.*\r?\n)+\r?\n/, "")
  .replace(/provider\s*=\s*"sqlite"/, 'provider = "postgresql"');

const header = [
  "// GENERATED FILE: do not edit by hand.",
  "// Source: prisma/schema.prisma. Regenerate with `npm run db:pg-schema`.",
  "",
  "",
].join("\n");

const target = join(root, "prisma", "postgres", "schema.prisma");
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, header + body);
console.log("Wrote", target);
