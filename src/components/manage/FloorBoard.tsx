"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Armchair,
  BellRing,
  Check,
  KeyRound,
  Phone,
  Receipt,
  ShieldAlert,
  Timer,
  UserCheck,
  X,
} from "lucide-react";
import { sfx } from "@/lib/sound";
import { formatTaka } from "@/lib/money";
import { displayBdPhone } from "@/lib/phone";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL, type PaymentMethod } from "@/lib/orderStatus";
import {
  Card,
  CardTitle,
  LivePill,
  Notice,
  ORDER_TONE,
  PageHead,
  Pill,
  StatTile,
  TableTag,
  btn,
} from "@/components/manage/StaffUI";

interface FloorOrder {
  id: string;
  orderNumber: number;
  status: string;
  guestName: string | null;
  guestPhone: string | null;
  totalPoisha: number;
  notes: string | null;
  createdAt: string;
  items: Array<{ id: string; itemName: string; quantity: number }>;
}

interface FloorTable {
  id: string;
  tableNumber: string;
  zone: string;
  seats: number;
  otp: string | null;
  booked: boolean;
  otpRotatesAt: string | null;
  phonesSignedIn: number;
  /** Wrong table codes entered here in the last 15 minutes */
  wrongCodes: number;
  codeWarning: boolean;
  totalPoisha: number;
  /** Arcade duel prize taken off when the bill is closed */
  duelDiscountPoisha: number;
  orders: FloorOrder[];
}

/** Full reload is a fallback only; the live stream triggers reloads as things change. */
const POLL_MS = 60_000;

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Confirm table",
  CONFIRMED: "In kitchen queue",
  PREPARING: "Cooking",
  READY: "Ready to serve",
  SERVED: "Served",
};

function minutesAgo(iso: string, nowMs: number) {
  return Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 60000));
}

/**
 * Waiter's floor board (managers see it too):
 *  - every table's OTP to read out to guests,
 *  - new orders waiting for the waiter to confirm the table,
 *  - food the kitchen has finished, waiting to be served,
 *  - Close bill, which frees the table and makes a new OTP.
 */
export function FloorBoard() {
  const router = useRouter();
  const [tables, setTables] = useState<FloorTable[]>([]);
  const [idleMinutes, setIdleMinutes] = useState(10);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  /** Table whose bill is being closed: the payment method buttons show */
  const [closing, setClosing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/staff/floor", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/waiter/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setTables(data.tables);
      setIdleMinutes(data.idleUnlockMinutes);
      setNowMs(Date.now());
    } catch {
      // transient; the next update retries
    }
  }, [router]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const poll = setInterval(() => void load(), POLL_MS);
    const tick = setInterval(() => setNowMs(Date.now()), 15_000);
    // Several events often arrive together (order + table): reload once for the burst
    let pending: ReturnType<typeof setTimeout> | null = null;
    const reloadSoon = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => void load(), 250);
    };
    const es = new EventSource("/api/kitchen/stream");
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    // "connected" comes on every (re)connect: after a gap, reload what was missed
    let seenFirst = false;
    es.addEventListener("connected", () => {
      if (seenFirst) reloadSoon();
      seenFirst = true;
    });
    // A new order needs the waiter to confirm the table
    es.addEventListener("order:created", () => {
      sfx.coin(true);
      reloadSoon();
    });
    es.addEventListener("order:updated", (e) => {
      try {
        if (JSON.parse((e as MessageEvent).data).status === "READY") sfx.foodReady(true);
      } catch {
        // ignore malformed events
      }
      reloadSoon();
    });
    es.addEventListener("table:updated", reloadSoon);
    return () => {
      clearTimeout(first);
      if (pending) clearTimeout(pending);
      clearInterval(poll);
      clearInterval(tick);
      es.close();
    };
  }, [load]);

  const setStatus = async (order: FloorOrder, status: string) => {
    setBusy(order.id);
    setError(null);
    try {
      const res = await fetch(`/api/staff/orders/${order.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Couldn't update the order (error ${res.status}).`);
      }
      await load();
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const closeBill = async (t: FloorTable, method: PaymentMethod) => {
    setBusy(t.id);
    setError(null);
    try {
      const res = await fetch(`/api/staff/tables/${t.id}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Couldn't close the bill (error ${res.status}).`);
      } else {
        setClosing(null);
      }
      await load();
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const queue = useMemo(() => {
    const rows = tables.flatMap((t) =>
      t.orders
        .filter((o) => o.status === "PENDING" || o.status === "READY")
        .map((o) => ({ order: o, table: t }))
    );
    // Ready food first (it's getting cold), then oldest first
    return rows.sort((a, b) =>
      a.order.status === b.order.status
        ? a.order.createdAt.localeCompare(b.order.createdAt)
        : a.order.status === "READY"
        ? -1
        : 1
    );
  }, [tables]);

  const bookedCount = tables.filter((t) => t.booked).length;
  const readyCount = queue.filter((q) => q.order.status === "READY").length;
  const newCount = queue.length - readyCount;
  const openBills = tables.reduce((s, t) => s + (t.booked ? t.totalPoisha : 0), 0);

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow={
          <>
            <LivePill live={live} /> Waiter floor
          </>
        }
        title="The floor"
        subtitle="Read table codes to guests, confirm new orders, serve ready food and close bills."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="New orders" value={newCount} Icon={BellRing} tone={newCount > 0 ? "mustard" : "ink"} />
        <StatTile label="Food ready" value={readyCount} Icon={Check} tone={readyCount > 0 ? "ready" : "ink"} />
        <StatTile label="Tables booked" value={`${bookedCount}/${tables.length}`} Icon={Armchair} />
        <StatTile label="Open bills" value={formatTaka(openBills)} Icon={Receipt} />
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {/* Needs you now */}
      <Card>
        <CardTitle Icon={BellRing} title="Needs you now" count={queue.length} aside="Ready food first, then the oldest new order" />

        {queue.length === 0 ? (
          <div className="py-10 text-center">
            <p className="font-condensed uppercase text-2xl text-ink/40">All clear</p>
            <p className="text-sm text-ink/55 mt-1">New orders and ready food show up here.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            <AnimatePresence initial={false}>
              {queue.map(({ order, table }) => {
                const ready = order.status === "READY";
                const tone = ORDER_TONE[order.status];
                return (
                  <motion.li
                    key={order.id}
                    layout
                    initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="relative rounded-2xl bg-cream border border-ink/10 overflow-hidden flex flex-col"
                  >
                    <span className={`absolute inset-y-0 left-0 w-1.5 ${tone.stripe}`} aria-hidden />
                    <div className="p-4 pl-5 space-y-3 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <TableTag size="lg">{table.tableNumber}</TableTag>
                          <div className="leading-tight">
                            <div className="font-mono-num font-bold text-sm">#{order.orderNumber}</div>
                            <div className="text-xs font-semibold text-ink/70">{order.guestName || "Guest"}</div>
                          </div>
                        </div>
                        <Pill className={tone.chip}>
                          {ready ? "Food ready" : "New"}
                          {nowMs ? ` · ${minutesAgo(order.createdAt, nowMs)}m` : ""}
                        </Pill>
                      </div>

                      <ul className="text-sm space-y-1">
                        {order.items.map((i) => (
                          <li key={i.id} className="flex gap-2">
                            <span className="font-mono-num font-bold text-tomato w-7 shrink-0">{i.quantity}×</span>
                            <span className="text-ink">{i.itemName}</span>
                          </li>
                        ))}
                      </ul>
                      {order.notes && (
                        <p className="text-xs rounded-xl bg-mustard-400/20 px-3 py-2 text-ink">
                          <strong>Note:</strong> {order.notes}
                        </p>
                      )}
                      {order.guestPhone && (
                        <a
                          href={`tel:${order.guestPhone}`}
                          className="inline-flex items-center gap-1 font-mono-num text-xs text-ink/60 hover:text-tomato"
                        >
                          <Phone className="w-3 h-3" /> {displayBdPhone(order.guestPhone)}
                        </a>
                      )}
                    </div>

                    <div className="px-4 pb-4 pl-5">
                      {ready ? (
                        <button
                          type="button"
                          disabled={busy === order.id}
                          onClick={() => void setStatus(order, "SERVED")}
                          className={`${btn.ready} w-full py-3`}
                        >
                          <Check className="w-4 h-4" /> Served to table {table.tableNumber}
                        </button>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy === order.id}
                            onClick={() => void setStatus(order, "CONFIRMED")}
                            className={`${btn.primary} flex-1 py-3`}
                          >
                            <UserCheck className="w-4 h-4" /> Guest is here · to kitchen
                          </button>
                          <button
                            type="button"
                            disabled={busy === order.id}
                            onClick={() => {
                              if (window.confirm(`Reject order #${order.orderNumber}? The guest will see it as cancelled.`)) {
                                void setStatus(order, "CANCELLED");
                              }
                            }}
                            aria-label={`Reject order ${order.orderNumber}`}
                            className={`${btn.danger} border-2 border-rose-400/30`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </Card>

      {/* Tables with their codes */}
      <Card>
        <CardTitle
          Icon={KeyRound}
          title="Tables & codes"
          aside={<>Read the code to guests at the table · free tables get a new code after {idleMinutes} quiet min</>}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {tables.map((t) => {
            const open = t.orders.filter((o) => o.status !== "SERVED").length;
            const rotatesIn =
              !t.booked && t.otpRotatesAt && nowMs
                ? Math.max(0, Math.ceil((new Date(t.otpRotatesAt).getTime() - nowMs) / 60000))
                : null;
            return (
              <div
                key={t.id}
                className={`rounded-2xl p-4 flex flex-col gap-3 border-2 ${
                  t.booked ? "bg-cream border-ink" : "bg-cream border-ink/10"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TableTag size="lg">{t.tableNumber}</TableTag>
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-ink/55 leading-tight">
                      {t.zone}
                      <br />
                      {t.seats} seats
                    </div>
                  </div>
                  <Pill className={t.booked ? "bg-tomato text-cream" : "bg-emerald-400/15 text-emerald-400"}>
                    {t.booked ? "Booked" : "Free"}
                  </Pill>
                </div>

                {/* The code, big enough to read out from across the table */}
                <div className="rounded-xl bg-ink text-cream px-3 py-2.5 flex items-center justify-between">
                  <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/55 flex items-center gap-1">
                    <KeyRound className="w-3 h-3" /> Code
                  </span>
                  <span className="font-mono-num font-bold text-3xl tracking-[0.25em] text-mustard-400">
                    {t.otp ?? "----"}
                  </span>
                </div>

                {t.booked ? (
                  <div className="space-y-1.5 text-xs">
                    {t.orders.map((o) => (
                      <div key={o.id} className="flex items-center justify-between gap-2">
                        <span className="truncate text-ink/75">
                          <span className="font-mono-num font-bold">#{o.orderNumber}</span> · {o.guestName || "Guest"}
                        </span>
                        <Pill className={ORDER_TONE[o.status]?.chip ?? "bg-ink/10"}>{STATUS_LABEL[o.status] ?? o.status}</Pill>
                      </div>
                    ))}
                    <div className="pt-2 mt-1 border-t border-ink/10 flex items-end justify-between">
                      <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55">Bill</span>
                      <span className="font-condensed text-2xl leading-none">{formatTaka(t.totalPoisha)}</span>
                    </div>
                    {t.duelDiscountPoisha > 0 && (
                      <div className="flex items-center justify-between rounded-lg bg-mustard-400/30 px-2 py-1 text-[11px] font-bold">
                        <span>🏆 Arcade duel prize</span>
                        <span className="font-mono-num">−{formatTaka(t.duelDiscountPoisha)}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-ink/55 flex items-start gap-1.5">
                    <Timer className="w-3.5 h-3.5 mt-px shrink-0" />
                    <span>
                      {rotatesIn !== null ? `New code in ~${rotatesIn} min if nobody orders` : "Waiting for guests"}
                      {t.phonesSignedIn > 0 && ` · ${t.phonesSignedIn} phone${t.phonesSignedIn === 1 ? "" : "s"} browsing`}
                    </span>
                  </div>
                )}

                {t.codeWarning && (
                  <p className="flex items-start gap-1.5 rounded-xl bg-rose-400/15 px-3 py-2 text-[11px] font-semibold text-rose-500">
                    <ShieldAlert className="w-3.5 h-3.5 mt-px shrink-0" />
                    {t.wrongCodes} wrong codes tried here in the last 15 min. Check who is at this table.
                  </p>
                )}

                {t.booked && closing !== t.id && (
                  <button
                    type="button"
                    disabled={busy === t.id || open > 0}
                    onClick={() => setClosing(t.id)}
                    title={open > 0 ? "Serve or cancel every order first" : undefined}
                    className={`${btn.mustard} mt-auto w-full py-3`}
                  >
                    <Receipt className="w-4 h-4" />
                    {open > 0 ? `${open} order${open === 1 ? "" : "s"} still open` : "Paid · close bill"}
                  </button>
                )}
                {t.booked && closing === t.id && (
                  <div className="mt-auto space-y-2">
                    <p className="text-[11px] text-ink/65 leading-snug">
                      How did Table {t.tableNumber} pay{" "}
                      <strong>{formatTaka(t.totalPoisha - t.duelDiscountPoisha)}</strong>
                      {t.duelDiscountPoisha > 0 ? ` (${formatTaka(t.duelDiscountPoisha)} duel prize taken off)` : ""}? Guests&apos;
                      phones are signed out and the table gets a new code.
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {PAYMENT_METHODS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          disabled={busy === t.id}
                          onClick={() => void closeBill(t, m)}
                          className={`${btn.primary} py-2.5 text-xs`}
                        >
                          {PAYMENT_METHOD_LABEL[m]}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setClosing(null)}
                      className="w-full text-[11px] font-bold uppercase tracking-wider text-ink/55 hover:text-ink py-1"
                    >
                      Not yet
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
