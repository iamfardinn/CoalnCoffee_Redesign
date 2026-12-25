#!/usr/bin/env node
/**
 * One-step setup for running the café on your own computer (Windows, Mac or Linux):
 *
 *   npm run setup
 *
 * 1. Creates .env from .env.example if it's missing, and fills in a random
 *    SESSION_SECRET if it's empty (`npm start` refuses to run without one).
 * 2. Creates or updates the local SQLite database (prisma db push).
 * 3. Adds the café, tables, menu and the local test accounts (prisma/seed.ts).
 *
 * Safe to run again: it never replaces a secret you already have, and the seed
 * leaves existing data alone. It only works on a local SQLite database, so it can
 * never touch a live Postgres server.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const ENV = ".env";

function step(message) {
  console.log(`\n▸ ${message}`);
}

function run(command) {
  // shell: true so npx resolves to npx.cmd on Windows
  const result = spawnSync(command, { stdio: "inherit", shell: true, env: { ...process.env, NODE_ENV: "development" } });
  if (result.status !== 0) {
    console.error(`\n✖ "${command}" failed. Read the message above, fix it, then run "npm run setup" again.`);
    process.exit(result.status ?? 1);
  }
}

// 1. Settings file
step("Settings (.env)");
if (!existsSync(ENV)) {
  copyFileSync(".env.example", ENV);
  console.log("  Created .env from .env.example");
}
let env = readFileSync(ENV, "utf8");
const secretLine = /^SESSION_SECRET=\s*(?:""|'')?\s*$/m;
if (secretLine.test(env) || !/^SESSION_SECRET=/m.test(env)) {
  const secret = randomBytes(48).toString("base64url");
  env = secretLine.test(env)
    ? env.replace(secretLine, `SESSION_SECRET="${secret}"`)
    : `${env.trimEnd()}\nSESSION_SECRET="${secret}"\n`;
  writeFileSync(ENV, env);
  console.log("  Added a random SESSION_SECRET");
} else {
  console.log("  SESSION_SECRET already set, left as it is");
}

const dbUrl = /^DATABASE_URL=\s*["']?([^"'\r\n]*)/m.exec(env)?.[1] ?? "";
if (!dbUrl.startsWith("file:")) {
  console.error(
    `\n✖ DATABASE_URL in .env is not a local SQLite file (${dbUrl || "empty"}).\n` +
      '  This setup is for running on your own computer. Set DATABASE_URL="file:./dev.db" and run it again.'
  );
  process.exit(1);
}

// 2. Database tables
step("Database");
run("npx prisma db push --skip-generate");
run("npx prisma generate");

// 3. Café, menu and test accounts
step("Café, tables, menu and test accounts");
run("npx tsx prisma/seed.ts");

console.log(`
✔ Setup done. Now run:

    npm run build
    npm start

then open http://localhost:3000
  Staff: manager / waiter / kitchen, password coffee1234 (at /admin, /waiter, /kitchen)
  Guests: open a table link printed above
`);
