// Build for Vercel (or any host that builds with PostgreSQL): `npm run vercel-build`.
//
//  1. Checks the settings a live café needs.
//  2. Builds the PostgreSQL Prisma client from prisma/postgres/schema.prisma.
//  3. Production deploys only: applies the migrations in prisma/postgres/migrations,
//     then, while the database is still empty, adds the café, tables and menu.
//     Preview deploys skip this, so a preview never changes the live database.
//  4. Runs `next build`.

import { spawnSync } from "node:child_process";

const env = process.env;
const isProduction = !env.VERCEL_ENV || env.VERCEL_ENV === "production";
const PG_SCHEMA = "prisma/postgres/schema.prisma";

function fail(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

function run(command, extraEnv = {}) {
  console.log(`\n▶ ${command}`);
  const result = spawnSync(command, { stdio: "inherit", shell: true, env: { ...env, ...extraEnv } });
  if (result.status !== 0) fail(`"${command}" failed.`);
}

// 1. Settings
const databaseUrl = env.DATABASE_URL ?? "";
if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
  fail(
    "DATABASE_URL must be a PostgreSQL connection string (postgresql://...). " +
      "Vercel can't keep a SQLite file: add a Postgres database and set DATABASE_URL in the project's settings."
  );
}
if (isProduction && (env.SESSION_SECRET ?? "").length < 32) {
  fail(
    "SESSION_SECRET is missing or shorter than 32 characters. Make one with:\n" +
      "  node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\""
  );
}
if (!env.REDIS_URL) {
  console.warn(
    "\n⚠ REDIS_URL is not set. On Vercel the app runs as several copies at once: without Redis, " +
      "live updates miss screens served by another copy, and table-code lockouts don't hold. Add a Redis database."
  );
}

// 2. Prisma client for PostgreSQL (the default one is for local SQLite)
run(`npx prisma generate --schema ${PG_SCHEMA}`);

// 3. Database: production deploys only
if (isProduction) {
  // Migrations need a direct connection; DIRECT_URL is the unpooled one, when the host gives two
  run(`npx prisma migrate deploy --schema ${PG_SCHEMA}`, { DATABASE_URL: env.DIRECT_URL || databaseUrl });
  run("node scripts/seed-if-empty.mjs");
} else {
  console.log("\nPreview deploy: database migrations and first-time setup skipped.");
}

// 4. The site
run("npx next build");
