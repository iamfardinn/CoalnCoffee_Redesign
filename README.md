# Coal & Coffee

**QR table ordering for a café in Dhaka: guests order from their phone, staff run the floor and the kitchen in real time, and there's a retro arcade to play while the food cooks.**

Guests scan the QR code on their table, browse the menu with a live estimate of how long each dish will take, and place their order with a 4-digit table code the waiter gives them. The order goes to the waiter to confirm, then to the kitchen display (and its ticket printer), and back to the guest's phone as a live countdown. Prices are in taka. Managers look after tables, QR codes, menu, stock, staff accounts and the day's takings from an admin panel.

Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Prisma**, **Tailwind CSS 4** and **Server-Sent Events**.

---

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Order lifecycle](#order-lifecycle)
- [Security model](#security-model)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Running on PostgreSQL](#running-on-postgresql)
- [Deploy to Vercel](#deploy-to-vercel)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Scripts](#scripts)
- [Deployment notes](#deployment-notes)
- [Not built yet](#not-built-yet)

---

## Features

### For guests
- **Scan to order:** each table has its own QR code with a random link, so there's no app to install and no account to create. A Bangladeshi mobile number (01XXXXXXXXX) identifies the phone.
- **Live ETAs:** every dish shows a time estimate that reacts to how busy each kitchen station is right now.
- **Table code check:** the first order needs the 4-digit code the waiter reads out, which proves the guest is really at that table.
- **Live order tracking:** a countdown on the phone updates the moment the kitchen starts, finishes or adjusts the order.
- **Big-screen arcade:** after ordering, a full-screen arcade opens with the order's progress strip on top. It pauses with a big alert when the food is ready.
- **Table vs table duels:** a guest challenges another booked table to 90 seconds of Rickshaw Rush (Dhaka traffic, coffee deliveries, a horn). Both tables drive the same seeded road, the rival's best driver shows as a ghost, and each table's best driver counts.
- **Solo arcade:** Rickshaw Rush, Night Grind, Snake, Brick Breaker and Space Invaders, with a daily leaderboard (Dhaka time).

### For the café
- **Café TV (`/tv`):** a full-screen board for a wall TV: live duels with big scores, open challenges, tonight's table standings and today's best runs. No sign-in; it only reads.
- **Duel prize (optional):** a manager can give the winning table a % off its bill, with a cap. It is **off (0%) by default**. The waiter sees the prize on the floor panel, and it comes off once, when the bill is closed (recorded as `Payment.discountPoisha`).

### For staff
- **Floor panel (`/waiter`):** table codes to read out, new orders to confirm, ready food to serve, and bills to close as cash, card or bKash. A warning shows when someone keeps typing wrong codes at a table.
- **Kitchen display (`/kitchen`):** confirmed orders by station (main kitchen, grill, fryer, beverage), start/ready buttons, ETA adjustments, rush mode, quick 86 / restock, and 80 mm kitchen tickets (print one, or auto-print each new order).
- **Admin panel (`/admin`):** tables and printable QR codes, menu and stock in taka, staff accounts with roles, table-code settings, the duel prize, today's paid takings and the arcade leaderboard.

---

## Architecture

One Next.js app serves the guest site, the three staff panels and the JSON/SSE API. Prisma talks to the database. Changes are published as events (through Redis pub/sub when Redis is set up) and pushed out to the open screens over Server-Sent Events. Each screen only receives the events it is allowed to see.

```mermaid
flowchart LR
    subgraph Clients
        G["Guest phone<br/>/t/[qrSlug]"]
        W["Waiter panel<br/>/waiter"]
        K["Kitchen display<br/>/kitchen"]
        A["Admin panel<br/>/admin"]
    end

    subgraph App["Next.js 16 app (Node.js runtime)"]
        P["proxy.ts<br/>staff route gate"]
        UI["App Router pages<br/>React 19 + Zustand"]
        API["Route handlers<br/>/api/*  (Zod-validated)"]
        LIB["Domain logic<br/>tableFlow · eta · staffAuth · security"]
        BUS(("Event bus<br/>local or Redis pub/sub"))
        SSE["SSE streams<br/>kitchen · guest session · order"]
    end

    DB[("Database<br/>SQLite (dev) / PostgreSQL")]
    KV[("Redis<br/>rate limits · code locks · leaderboard<br/>in-memory fallback")]

    G & W & K & A --> P --> UI
    UI -- fetch --> API
    API --> LIB
    LIB --> DB
    LIB --> KV
    LIB -- emit --> BUS
    BUS --> SSE
    SSE -- live updates --> G & W & K & A
```

### Main pieces

| Layer | Where | What it does |
|---|---|---|
| Route gate | `src/proxy.ts` | Fast first check that sends anyone without a staff cookie to that panel's sign-in page. Every page and API still checks the session, role and café on the server. |
| Pages | `src/app/**` | Guest table page and order tracker, the three staff panels, their sign-in pages, and the printable kitchen ticket. |
| API | `src/app/api/**` | Route handlers for sessions, menu, orders, ETAs, staff actions, admin settings and arcade scores. Inputs are validated with Zod. |
| Table and order rules | `src/lib/tableFlow.ts`, `src/lib/orderStatus.ts` | Table codes and lockouts, booking, bill closing with payments, and which role can move an order to which status. |
| ETA engine | `src/lib/eta.ts` | Works out each station's current load and turns it into a min–max ETA per dish and per order. |
| Auth | `src/lib/staffAuth.ts`, `src/lib/security.ts` | Staff sessions with scrypt password hashes, HMAC-signed guest sessions, rate limiting. |
| Realtime | `src/lib/events.ts`, `src/lib/sse.ts` + `*/stream` routes | Events tagged with café and guest session, filtered per viewer, sent over Server-Sent Events. |
| Money, phone, time | `src/lib/money.ts`, `phone.ts`, `time.ts` | Taka stored as whole poisha, Bangladeshi phone numbers, Dhaka-time days. |
| Key-value store | `src/lib/redis.ts` | Redis via ioredis when `REDIS_URL` is set, otherwise an in-memory store with the same interface. |
| Client state | `src/store/useCartStore.ts` | Zustand for the basket and the language choice. |

### Data model

```mermaid
erDiagram
    Restaurant ||--o{ Table : has
    Restaurant ||--o{ MenuItem : sells
    Restaurant ||--o{ Order : receives
    Restaurant ||--o{ StaffUser : employs
    Restaurant ||--o{ Payment : takes
    Restaurant ||--o{ ArcadeScore : records
    Restaurant ||--o{ ArcadeDuel : hosts
    Table ||--o{ ArcadeDuel : "challenges / is challenged"
    ArcadeDuel ||--o{ ArcadeDuelEntry : "one per phone"
    StaffUser ||--o{ StaffSession : "signs in with"
    StaffUser ||--o{ Payment : "closes bill"
    Table ||--o{ TableSession : "guest phones"
    Table ||--o{ Order : "is billed for"
    TableSession ||--o{ Order : places
    Payment ||--o{ Order : "pays for"
    Order ||--|{ OrderItem : contains
    MenuItem ||--o{ OrderItem : "ordered as"
```

All money is stored as whole **poisha** (৳1 = 100 poisha), so totals never pick up rounding errors. The schema is in [`prisma/schema.prisma`](prisma/schema.prisma); the PostgreSQL copy is generated from it (see [Running on PostgreSQL](#running-on-postgresql)).

### How ETAs are worked out

1. Each open order adds load to the stations its dishes are cooked on. Confirmed orders count fully, orders already cooking count a bit less.
2. A dish's ETA is its base prep time plus a queue delay for its station. Cook-to-order dishes feel the queue more than ready-made ones.
3. Rush mode stretches every ETA by 35%.
4. An order's ETA follows its slowest dish, plus a small buffer for plating and for large orders. It is worked out again when the waiter confirms the order.

---

## Order lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING: guest orders with the table code
    PENDING --> CONFIRMED: waiter confirms
    PENDING --> CANCELLED: waiter cancels
    CONFIRMED --> PREPARING: kitchen starts
    CONFIRMED --> CANCELLED: kitchen cancels
    PREPARING --> READY: kitchen marks ready
    PREPARING --> CANCELLED: kitchen cancels
    READY --> SERVED: waiter serves
    SERVED --> [*]: bill closed, table gets a new code
```

Managers can make every move. A cancelled order's portions go back into stock. A bill can only be closed when every order on the table is served or cancelled: the served orders are marked paid with one **Payment** record (amount, cash/card/bKash, and who took it), the guests' phones are signed out, and the table gets a new code for the next guests. All of this happens in one database transaction.

### Arcade duel lifecycle

```mermaid
stateDiagram-v2
    [*] --> INVITED: verified guest challenges a booked table
    INVITED --> LIVE: other table accepts (6 s countdown, 90 s round)
    INVITED --> DECLINED: other table says not now
    INVITED --> CANCELLED: challenger cancels
    INVITED --> EXPIRED: no answer in 120 s
    LIVE --> FINISHED: round ends (+6 s grace for last scores)
    FINISHED --> [*]: winner's prize is used once at bill close
```

- Every phone sends its run about once a second; the table's score is its best driver's score. Live scores go to both tables through the guest SSE stream.
- Scores above `400 + 110 × seconds played` are refused, and nothing counts before the start or after the end. Duels settle lazily whenever the lobby or the TV board is read, so no background job is needed.
- The prize % and cap are copied onto the duel when it finishes, so a later change in Admin does not change prizes already won. Only a duel won during the current visit (after the table's first served order on this bill) counts, and only one prize applies per bill.

---

## Security model

- **Table codes:** every table has a 4-digit code that only staff can see. Entering it with the first order books the table. A free table that sits unused gets a new code after the manager's idle window (10 minutes by default).
- **Code guessing:** each try is counted *before* it is checked, so tries sent at the same moment can't slip past the limit. A phone gets 3 tries; the third wrong one signs that phone out. There is also a cap per network, and the floor panel warns the waiter after repeated wrong codes at a table.
- **Guest sessions:** a random token in an `httpOnly`, `SameSite=Strict` cookie, signed with HMAC-SHA256. Only its SHA-256 hash is stored. A session ends when the bill is closed or after 45 minutes with the page closed. A guest can only read and follow their own orders.
- **Staff accounts:** passwords are hashed with scrypt and a random salt. Sessions are stored server-side and checked for role and café on every request. Turning off an account or resetting its password signs it out everywhere. Sign-in tries are limited per name and network.
- **First manager:** created with `npm run create-manager` on the server, or in the browser with the `SETUP_TOKEN`. In production, browser setup is switched off unless a token is set.
- **Prices:** the server always uses the menu price from the database; prices sent by the phone are ignored.
- **Headers:** Content-Security-Policy, framing blocked for other sites, `nosniff`, a strict referrer policy and a locked-down permissions policy (`next.config.ts`).
- **Rate limits:** on session start, ordering, code tries, sign-in, setup and arcade scores, shared through Redis when it's configured.

---

## Tech stack

| Area | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack, Cache Components) |
| UI | React 19, Tailwind CSS 4, Framer Motion, Lucide icons |
| State | Zustand |
| Validation | Zod |
| Database | Prisma ORM: SQLite for local development, PostgreSQL for production |
| Cache, rate limits, pub/sub | Redis (ioredis), with an in-memory fallback |
| Realtime | Server-Sent Events |
| Tests | Vitest |
| QR codes | `qrcode` |

---

## Getting started

### Prerequisites
- Node.js 20.19 or newer (22 LTS recommended)
- npm and Git
- Optional: Docker, if you want to run PostgreSQL and Redis locally

### 1. Install

```bash
git clone https://github.com/iamfardinn/CoalnCoffee_Redesign.git
cd CoalnCoffee_Redesign
npm install
```

### 2. Set up

```bash
npm run setup
```

This one command works on Windows, Mac and Linux:
- **Settings:** creates `.env` from `.env.example` and fills in a random `SESSION_SECRET`. `npm start` refuses to run without one.
- **Database:** creates the local SQLite database.
- **Seed data:** adds the café, five tables (with random QR links, printed at the end), twelve menu items priced in taka and a sample arcade leaderboard.

It is safe to run again: it never replaces a secret you already have, and existing data is left alone. To do the same by hand, copy `.env.example` to `.env`, set `SESSION_SECRET`, then run `npx prisma db push` and `npm run db:seed`.

### 3. Local test accounts

On a local SQLite database, setup also creates one test account per role, all with the password `coffee1234`:

| Role | Username | Signs in at |
|---|---|---|
| Manager | `manager` | `/admin` |
| Waiter | `waiter` | `/waiter` |
| Kitchen | `kitchen` | `/kitchen` |

These are only made when `DATABASE_URL` is a `file:` database and `NODE_ENV` is not `production`, so a live server never gets them. An account that already exists is left as it is.

### 4. Create the first manager (live server)

Locally you can skip this and use the test accounts above. On a real server:

```bash
npm run create-manager -- --username manager --name "Your Name"
```

It asks for a password (at least 8 characters).

### 5. Run

```bash
npm run build
npm start
```

This serves the production build, which is what guests get and is noticeably smoother. While you are changing code, use `npm run dev` instead: it reloads on every save but runs much slower.

| Page | URL |
|---|---|
| Guest site | http://localhost:3000 |
| Admin | http://localhost:3000/admin |
| Waiter floor | http://localhost:3000/waiter |
| Kitchen display | http://localhost:3000/kitchen |

Add waiter and kitchen accounts from **Admin → Staff accounts**. The table QR links are in **Admin → Tables & QR**.

### Testing on a phone

Phones on the same Wi-Fi can use your computer's network address. For a public HTTPS link, use a Cloudflare quick tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
```

The dev server already accepts `*.trycloudflare.com` origins (see `next.config.ts`). Open the admin panel through the tunnel link so the table QR codes point at it.

### Kitchen ticket printer

Each ticket on the kitchen display has **Print ticket**, and **Auto-print tickets** prints every order as soon as a waiter confirms it. Tickets are laid out for 80 mm thermal paper. To print without the dialog, start the kitchen browser with Chrome's `--kiosk-printing` flag and set the thermal printer as the default.

---

## Configuration

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | `file:./dev.db` for SQLite, or a PostgreSQL connection string. |
| `DIRECT_URL` | No | PostgreSQL only: the direct (unpooled) connection string, used for migrations when `DATABASE_URL` goes through a connection pooler. |
| `SESSION_SECRET` | In production | Signs guest and staff cookies. 32+ random characters. Production refuses to run sessions without it. |
| `REDIS_URL` | No | Redis connection string. Needed if you run more than one app process. |
| `SETUP_TOKEN` | No | Lets the first manager be created in the browser on a live server. |
| `TRUSTED_IP_HEADER` | No | Header your proxy sets to the real client IP, such as `x-real-ip` or `cf-connecting-ip`. |
| `NEXT_PUBLIC_APP_NAME` | No | Display name, `Coal & Coffee` by default. |

---

## Running on PostgreSQL

`prisma/schema.prisma` is the one schema to edit. The PostgreSQL copy is generated from it:

```bash
docker compose up -d          # PostgreSQL and Redis, on 127.0.0.1 only
npm run db:pg-schema          # writes prisma/postgres/schema.prisma
```

Point `DATABASE_URL` at `postgresql://cafe:cafepass@localhost:5432/cafe_db?schema=public` and set `REDIS_URL=redis://localhost:6379`. The migrations are in `prisma/postgres/migrations/`. Apply them with:

```bash
npm run db:deploy:pg
```

**After changing `prisma/schema.prisma`**, make a migration for the change and commit it, or the live database won't get the change:

```bash
npm run db:pg-schema
npx prisma migrate dev --schema prisma/postgres/schema.prisma --name <what-changed>
```

`migrate dev` needs a development PostgreSQL database (the Docker one above), never the live one.

---

## Deploy to Vercel

Vercel builds the site from GitHub: once the project is linked, every push to the main branch goes live on its own. Pushes to other branches get a private preview link.

### What you need

- The code on GitHub.
- A Vercel account. Vercel's free Hobby plan is for personal, non-commercial projects; a café taking real orders needs the Pro plan.
- A **PostgreSQL** database, such as Neon, Supabase or one from the Vercel Marketplace. Vercel can't keep a SQLite file.
- A **Redis** database, such as Upstash. Vercel runs the app as several copies at once: without Redis, a new order can miss the kitchen screen, and table-code lockouts don't hold.

Put the database and the Vercel functions in the same region, close to the café, for example Mumbai (`bom1`). Choose the function region in the Vercel project under **Settings → Functions**.

### Steps

1. **Import the repository.** In Vercel: **Add New → Project**, pick the GitHub repository. The framework is detected as Next.js. Leave the build settings as they are: Vercel runs `npm run vercel-build` (see below) on its own.
2. **Add the databases.** Create the PostgreSQL and Redis databases (Vercel's **Storage** tab can create both and fill in the settings for you).
3. **Add the settings** under **Settings → Environment Variables**:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | The PostgreSQL connection string. If it is a pooled one (the host name often has `-pooler` in it), add `&pgbouncer=true` at the end. |
   | `DIRECT_URL` | The direct (unpooled) connection string, if your host gives you two. Used for migrations. |
   | `REDIS_URL` | The Redis connection string that starts with `rediss://` (not a REST URL). |
   | `SESSION_SECRET` | A long random value: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
   | `SETUP_TOKEN` | Another random value. You type it once to create the first manager. |
   | `TRUSTED_IP_HEADER` | `x-real-ip` (Vercel sets it to the guest's real IP). |

4. **Deploy.** The first production build creates the database tables and adds the café, its five tables and the menu. The table QR links are printed at the end of the build log. No staff accounts are made: the `coffee1234` test accounts only exist on local SQLite databases.
5. **Create the first manager.** Open `https://<your-site>/admin`, enter the `SETUP_TOKEN` and choose the manager's username and password. Then add waiter and kitchen accounts under **Staff accounts**. Once a manager exists, you can delete `SETUP_TOKEN` from Vercel: the setup form only works while there are no accounts.
6. **Print the QR codes** from the admin panel and put them on the tables.

### What each deploy does

`npm run vercel-build` (`scripts/vercel-build.mjs`):

1. Stops with a clear message if `DATABASE_URL` isn't PostgreSQL or `SESSION_SECRET` is missing, and warns if `REDIS_URL` is.
2. Builds the PostgreSQL database client.
3. **Production deploys only:** applies new migrations, and on an empty database adds the café, tables and menu (`scripts/seed-if-empty.mjs`). A database that already has a café is never re-seeded, so prices and stock set by the manager are kept. Preview deploys skip this step and never change the live database, but they still use it: give previews their own database in Vercel's settings if you want to try changes that need a new migration.
4. Runs `next build`.

### Live screens on Vercel

Vercel ends any request after a time limit, including the live connections the waiter floor, kitchen display, TV page and guest phones use. Each live connection ends itself after 4½ minutes and the browser reconnects within a second, then reloads what changed meanwhile, so nothing is missed. You may see these reconnects in Vercel's logs; they are normal.

---

## Testing

```bash
npm test
```

The tests run against their own throwaway database (`prisma/test.db`) and never touch `dev.db`. They cover:

- ETAs, taka formatting, Bangladeshi phone numbers and Dhaka-time days
- every role × status move an order can make
- the server ignoring prices sent by the phone, stock limits, retried checkouts and parallel order numbers
- table codes: 3 wrong tries lock out only that phone, and parallel guesses can't get past the limit
- cancel restocks, and a bill never pays an order that wasn't served

Also run `npm run typecheck`, `npm run lint` and `npm run build`.

---

## Project structure

```
prisma/
  schema.prisma            The schema (SQLite, used locally)
  postgres/schema.prisma   Generated PostgreSQL copy (npm run db:pg-schema)
  postgres/migrations/     PostgreSQL migrations, applied on deploy
  seed.ts                  Demo café, tables, menu and leaderboard
scripts/
  setup-local.mjs          One-step local setup (npm run setup)
  create-manager.ts        Create or reset a manager account from the server
  gen-postgres-schema.mjs  Makes the PostgreSQL schema
  vercel-build.mjs         The Vercel build (npm run vercel-build)
  seed-if-empty.mjs        First-time café setup for a new database
public/                    Manifest, icons and hero videos
src/
  proxy.ts                 Staff route gate
  app/
    page.tsx               Guest landing page
    t/[qrSlug]/            Table page and live order tracker
    admin/ waiter/ kitchen/  Staff panels, each with its own /login
    kitchen/ticket/[id]/   80 mm kitchen ticket
    api/                   Route handlers (sessions, menu, orders, staff, admin, arcade, SSE)
  components/
    customer/ home/        Guest ordering UI
    admin/ manage/ kitchen/  Staff UI
    arcade/                The five arcade games and the hub
  lib/                     Domain logic: tableFlow, orderStatus, eta, money, phone, time, auth, events
  store/                   Zustand basket store
tests/                     Vitest tests
```

---

## Scripts

| Command | What it does |
|---|---|
| `npm run setup` | Local setup: `.env` with a session secret, SQLite database, seed data and test accounts |
| `npm run dev` | Start the dev server on port 3000 |
| `npm run build` | Production build |
| `npm run vercel-build` | Production build for Vercel: checks settings, migrates and sets up a new database, builds |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run the TypeScript compiler |
| `npm test` | Run the tests once (`npm run test:watch` to keep them running) |
| `npm run db:push` | Sync the Prisma schema to the database |
| `npm run db:seed` | Seed demo data |
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:pg-schema` | Generate the PostgreSQL schema |
| `npm run db:deploy:pg` | Apply PostgreSQL migrations on a server |
| `npm run create-manager` | Create or reset a manager account |

---

## Deployment notes

- **On Vercel**, follow [Deploy to Vercel](#deploy-to-vercel).
- **Use PostgreSQL in production.** SQLite is meant for local development.
- **Set `SESSION_SECRET`.** Production won't sign anyone in without it.
- **Set `REDIS_URL` for more than one process.** Live updates, rate limits and code locks are then shared through Redis. Without Redis, run a single app process.
- **Set `TRUSTED_IP_HEADER`** to the header your proxy or Cloudflare sets, so rate limits see the real guest IP.
- **Serve over HTTPS.** Session cookies are marked `Secure` automatically when the request arrives over HTTPS (including behind a proxy that sets `X-Forwarded-Proto`).
- **Create the first manager with `npm run create-manager`** on the server, or set `SETUP_TOKEN` for the browser form.

---

## Not built yet

These need a decision from the café before they are built:

- **Link to the café's POS** (mgt.coalncoffee.com), so paid bills reach the accounts system.
- **Online payment** through bKash or a card gateway. Today the waiter records how the bill was paid; no money moves through the app.
- **VAT and split bills.**
