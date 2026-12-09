# Coal & Coffee

**QR table ordering for a café: guests order from their phone, staff run the floor and the kitchen in real time, and there's a retro arcade to play while the food cooks.**

Guests scan the QR code on their table, browse the menu with a live estimate of how long each dish will take, and place their order with a 4-digit table code the waiter gives them. The order goes to the waiter to confirm, then to the kitchen display, and back to the guest's phone as a live countdown. Managers look after tables, QR codes, menu, stock and staff accounts from an admin panel.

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
- [Project structure](#project-structure)
- [Scripts](#scripts)
- [Deployment notes](#deployment-notes)

---

## Features

### For guests
- **Scan to order:** each table has its own QR code, so there's no app to install and no account to create.
- **Live ETAs:** every dish shows a time estimate that reacts to how busy each kitchen station is right now.
- **Table code check:** the first order needs the 4-digit code the waiter reads out, which proves the guest is really at that table.
- **Live order tracking:** a countdown on the phone updates the moment the kitchen starts, finishes or adjusts the order.
- **Retro arcade:** Snake, Brick Breaker, Space Invaders, Night Grind and Rickshaw Rush, with a daily leaderboard across tables.

### For staff
- **Floor panel (`/waiter`):** table codes to read out, new orders to confirm, ready food to serve, and bills to close.
- **Kitchen display (`/kitchen`):** incoming orders by station (main kitchen, grill, fryer, beverage), start/ready buttons, ETA adjustments, rush mode and quick 86 / restock.
- **Admin panel (`/admin`):** tables and printable QR codes, menu and stock, staff accounts with roles, table-code settings, revenue and the arcade leaderboard.

---

## Architecture

One Next.js app serves the guest site, the three staff panels and the JSON/SSE API. Prisma talks to the database, and an in-process event bus pushes changes out to every open screen over Server-Sent Events.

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
        UI["App Router pages<br/>React 19 + TanStack Query + Zustand"]
        API["Route handlers<br/>/api/*  (Zod-validated)"]
        LIB["Domain logic<br/>tableFlow · eta · staffAuth · security"]
        BUS(("Event bus<br/>Node EventEmitter"))
        SSE["SSE streams<br/>/api/kitchen/stream<br/>/api/orders/[id]/stream"]
    end

    DB[("Database<br/>SQLite (dev) / PostgreSQL")]
    KV[("Redis<br/>rate limits · leaderboard<br/>in-memory fallback")]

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
| Route gate | `src/proxy.ts` | Fast first check that sends anyone without a staff cookie to that panel's sign-in page. Every page and API still checks the session and role on the server. |
| Pages | `src/app/**` | Guest table page and order tracker, the three staff panels, and their sign-in pages. |
| API | `src/app/api/**` | Route handlers for sessions, menu, orders, ETAs, staff actions, admin settings and arcade scores. Inputs are validated with Zod. |
| Table and order rules | `src/lib/tableFlow.ts` | Table codes, booking, bill closing, and which role can move an order to which status. |
| ETA engine | `src/lib/eta.ts` | Works out each station's current load and turns it into a min–max ETA per dish and per order. |
| Auth | `src/lib/staffAuth.ts`, `src/lib/security.ts` | Staff sessions with scrypt password hashes, HMAC-signed guest sessions, rate limiting. |
| Realtime | `src/lib/events.ts` + `*/stream` routes | In-process event bus fanned out to browsers over Server-Sent Events. |
| Key-value store | `src/lib/redis.ts` | Redis via ioredis when `REDIS_URL` is set, otherwise an in-memory store with the same interface. |
| Client state | `src/store/useCartStore.ts`, `src/components/Providers.tsx` | Zustand for the basket and TanStack Query for server data. |

### Data model

```mermaid
erDiagram
    Restaurant ||--o{ Table : has
    Restaurant ||--o{ MenuItem : sells
    Restaurant ||--o{ Order : receives
    Restaurant ||--o{ StaffUser : employs
    Restaurant ||--o{ ArcadeScore : records
    StaffUser ||--o{ StaffSession : "signs in with"
    Table ||--o{ TableSession : "guest phones"
    Table ||--o{ Order : "is billed for"
    TableSession ||--o{ Order : places
    Order ||--|{ OrderItem : contains
    MenuItem ||--o{ OrderItem : "ordered as"
```

The full schema is in [`prisma/schema.prisma`](prisma/schema.prisma) (SQLite) and [`prisma/schema.postgres.prisma`](prisma/schema.postgres.prisma) (PostgreSQL).

### How ETAs are worked out

1. Each open order adds load to the stations its dishes are cooked on. Confirmed orders count fully, orders already cooking count a bit less.
2. A dish's ETA is its base prep time plus a queue delay for its station. Cook-to-order dishes feel the queue more than ready-made ones.
3. Rush mode stretches every ETA by 35%.
4. An order's ETA follows its slowest dish, plus a small buffer for plating and for large orders.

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

Managers can make every move. When a bill is closed, all its orders are marked paid, the guests' phones are signed out, and the table gets a new code for the next guests.

---

## Security model

- **Table codes:** every table has a 4-digit code that only staff can see. Entering it with the first order books the table. A free table that sits unused gets a new code after the manager's idle window (10 minutes by default), so a code that was handed out but never used stops working. Wrong guesses are counted per table and locked out after too many.
- **Guest sessions:** a random token in an `httpOnly`, `SameSite=Strict` cookie, signed with HMAC-SHA256. Only its SHA-256 hash is stored. Sessions last one visit and end when the bill is closed.
- **Staff accounts:** passwords are hashed with scrypt and a random salt. Sessions are stored server-side and checked for role on every request. Turning off an account or resetting its password signs it out everywhere.
- **First-run setup:** the first manager account can only be created while no staff accounts exist.
- **Rate limits:** on session start, ordering, sign-in and setup, shared through Redis when it's configured.

---

## Tech stack

| Area | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack, Cache Components) |
| UI | React 19, Tailwind CSS 4, Framer Motion, Lucide icons |
| Data fetching and state | TanStack Query, Zustand |
| Validation | Zod |
| Database | Prisma ORM: SQLite for local development, PostgreSQL for production |
| Cache and rate limits | Redis (ioredis), with an in-memory fallback |
| Realtime | Server-Sent Events |
| QR codes | `qrcode` |

---

## Getting started

### Prerequisites
- Node.js 20.19 or newer
- npm
- Optional: Docker, if you want to run PostgreSQL and Redis locally

### 1. Install

```bash
git clone https://github.com/iamfardinn/CoalnCoffee_Redesign.git
cd CoalnCoffee_Redesign
npm install
```

### 2. Configure

```bash
cp .env.example .env
```

Set `SESSION_SECRET` to a long random string. Leave `REDIS_URL` empty to use the built-in in-memory store.

### 3. Create and seed the database

```bash
npx prisma db push
npm run db:seed
```

This creates the café, five tables, twelve menu items and a sample arcade leaderboard.

### 4. Run

```bash
npm run dev
```

| Page | URL |
|---|---|
| Guest site | http://localhost:3000 |
| Admin | http://localhost:3000/admin |
| Waiter floor | http://localhost:3000/waiter |
| Kitchen display | http://localhost:3000/kitchen |

The first visit to `/admin` asks you to create the manager account. Add waiter and kitchen accounts from **Admin → Staff accounts**.

### Testing on a phone

Phones on the same Wi-Fi can use your computer's network address. For a public HTTPS link, use a Cloudflare quick tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
```

The dev server already accepts `*.trycloudflare.com` origins (see `next.config.ts`). Open the admin panel through the tunnel link so the table QR codes point at it.

---

## Configuration

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | `file:./dev.db` for SQLite, or a PostgreSQL connection string. |
| `SESSION_SECRET` | Yes | Secret used to sign guest session cookies. Use 32+ random characters. |
| `REDIS_URL` | No | Redis connection string. Leave empty to use the in-memory store. |
| `ALLOWED_CIDRS` | No | Reserved for limiting access to the café network. |
| `NEXT_PUBLIC_APP_NAME` | No | Display name, `Coal & Coffee` by default. |

### Running PostgreSQL and Redis locally

```bash
docker compose up -d
```

Then point `DATABASE_URL` at `postgresql://cafe:cafepass@localhost:5432/cafe_db?schema=public`, set `REDIS_URL=redis://localhost:6379`, and use the PostgreSQL schema:

```bash
npx prisma db push --schema prisma/schema.postgres.prisma
```

---

## Project structure

```
prisma/
  schema.prisma            SQLite schema (default)
  schema.postgres.prisma   PostgreSQL schema
  seed.ts                  Demo café, tables, menu and leaderboard
public/                    Manifest, icons and hero videos
src/
  proxy.ts                 Staff route gate and old /manage redirects
  app/
    page.tsx               Guest landing page
    t/[qrSlug]/            Table page and live order tracker
    admin/ waiter/ kitchen/  Staff panels, each with its own /login
    api/                   Route handlers (sessions, menu, orders, staff, admin, arcade, SSE)
  components/
    customer/ home/        Guest ordering UI
    admin/ manage/ kitchen/  Staff UI
    arcade/                The five arcade games and the hub
  lib/                     Domain logic: tableFlow, eta, staffAuth, security, events, redis
  store/                   Zustand basket store
```

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server on port 3000 |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run db:push` | Sync the Prisma schema to the database |
| `npm run db:seed` | Seed demo data |
| `npm run db:studio` | Open Prisma Studio |

---

## Deployment notes

- **Use PostgreSQL in production.** SQLite is meant for local development.
- **Set a strong `SESSION_SECRET`.** Without one the app falls back to a built-in development key.
- **Run a single instance, or replace the event bus.** Live updates use an in-process `EventEmitter`, so SSE clients only hear about changes made on the same server. To scale out, swap `src/lib/events.ts` for Redis pub/sub or similar. Rate limits already work across instances once `REDIS_URL` is set.
- **Serve over HTTPS.** Session cookies are marked `Secure` automatically when the request arrives over HTTPS (including behind a proxy that sets `X-Forwarded-Proto`).
