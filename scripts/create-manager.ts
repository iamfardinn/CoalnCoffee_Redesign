/**
 * Create a manager account (or reset a staff member's password) from the
 * server's command line. This is the safe way to make the first account on a
 * live server: nobody on the internet can reach it.
 *
 *   npm run create-manager
 *   npm run create-manager -- --username sam --name "Sam Rahman"
 *   npm run create-manager -- --username sam --reset     (new password for an existing account)
 *
 * The password is asked for without echoing it. For scripted use, pass it in
 * the STAFF_PASSWORD environment variable instead.
 */
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { PrismaClient } from "@prisma/client";
import { MIN_PASSWORD_LENGTH, USERNAME_PATTERN, hashPassword, normalizeUsername } from "../src/lib/password";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/** Read a line without echoing the typed characters. */
async function askHidden(question: string): Promise<string> {
  if (!stdin.isTTY) return ask(question);
  stdout.write(question);
  return new Promise((resolve) => {
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (ch: string) => {
      if (ch === "\r" || ch === "\n" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off("data", onData);
        stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        process.exit(130);
      } else if (ch === "\u007f" || ch === "\b") {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const prisma = new PrismaClient();
  try {
    const restaurant = await prisma.restaurant.findFirst({ orderBy: { id: "asc" } });
    if (!restaurant) throw new Error("No restaurant in the database yet. Run `npm run db:seed` first.");

    const reset = flag("reset");
    const username = normalizeUsername(arg("username") ?? (await ask("Username: ")));
    if (!USERNAME_PATTERN.test(username)) {
      throw new Error("Username: 3-40 characters, letters, numbers, dots, dashes or underscores.");
    }

    const existing = await prisma.staffUser.findUnique({ where: { username } });
    if (existing && !reset) throw new Error(`"${username}" already exists. Add --reset to give it a new password.`);
    if (!existing && reset) throw new Error(`There is no account called "${username}".`);

    const name = reset ? existing!.name : (arg("name") ?? (await ask("Full name: ")));
    if (!name) throw new Error("A name is needed.");

    let password = process.env.STAFF_PASSWORD ?? "";
    if (!password) {
      password = await askHidden("Password: ");
      const again = await askHidden("Password again: ");
      if (password !== again) throw new Error("The two passwords don't match.");
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`The password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
    }

    const passwordHash = await hashPassword(password);
    if (existing) {
      await prisma.$transaction([
        prisma.staffUser.update({ where: { id: existing.id }, data: { passwordHash, isActive: true } }),
        // Sign the account out everywhere: old sessions used the old password
        prisma.staffSession.deleteMany({ where: { staffId: existing.id } }),
      ]);
      console.log(`New password saved for "${username}". Their other sessions were signed out.`);
    } else {
      await prisma.staffUser.create({
        data: { restaurantId: restaurant.id, name, username, passwordHash, role: "MANAGER" },
      });
      console.log(`Manager "${username}" created for ${restaurant.name}. Sign in at /admin.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
