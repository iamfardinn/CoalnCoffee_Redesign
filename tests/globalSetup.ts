import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

/**
 * Build an empty test database (prisma/test.db) before the tests run.
 * Only this throwaway test file is removed; prisma/dev.db is never touched.
 */
export default function setup() {
  for (const f of ["test.db", "test.db-journal"]) {
    rmSync(path.join(process.cwd(), "prisma", f), { force: true });
  }
  execSync("npx prisma db push --skip-generate", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: "file:./test.db", PRISMA_HIDE_UPDATE_MESSAGE: "1" },
  });
}
