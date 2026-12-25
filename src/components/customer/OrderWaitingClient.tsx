"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Gamepad2,
  Sparkles,
  Swords,
  UtensilsCrossed,
} from "lucide-react";
import { ArcadeScreen } from "@/components/arcade/ArcadeScreen";
import { useDuel } from "@/components/arcade/useDuel";
import { sfx } from "@/lib/sound";
import { SlidingNumber } from "@/components/ui/text-effects";
import { useTableHeartbeat } from "@/lib/useTableHeartbeat";
import { useCartStore } from "@/store/useCartStore";
import { OrderProgress, orderStatusLine } from "@/components/customer/OrderProgress";
import type { OrderDto } from "@/lib/orderDto";
import type { OrderStatus } from "@/lib/orderStatus";
import { formatTaka } from "@/lib/money";

type OrderDTO = Omit<OrderDto, "status"> & {
  status: OrderStatus;
  restaurant?: { name: string; rushMode: boolean };
};

/** A full reload is only a fallback: the live stream normally brings every change. */
const POLL_MS = 30_000;


export function OrderWaitingClient({
  qrSlug,
  orderId,
}: {
  qrSlug: string;
  orderId: string;
}) {
  const { soundEnabled, guestAlias } = useCartStore();
  // Set once the visit is over: the waiter closed the bill, or the server ended the visit
  const [visitEnded, setVisitEnded] = useState<{ billClosed: boolean; message?: string } | null>(null);
  const duel = useDuel(!visitEnded);
  const [arcadeOpen, setArcadeOpen] = useState(false);

  // The visit is over: put the arcade away so the guest sees the thank-you
  const endVisit = (ended: { billClosed: boolean; message?: string }) => {
    setArcadeOpen(false);
    setVisitEnded((prev) => (prev?.billClosed ? prev : ended));
  };

  // The arcade opens by itself once per order, right after ordering
  useEffect(() => {
    const key = `cc_arcade_shown_${orderId}`;
    if (window.sessionStorage.getItem(key)) return;
    const t = setTimeout(() => {
      window.sessionStorage.setItem(key, "1");
      setArcadeOpen(true);
    }, 1200);
    return () => clearTimeout(t);
  }, [orderId]);

  const current = duel.lobby?.current;
  const invitedBy =
    current?.status === "INVITED" && current.opponent.tableId === duel.lobby?.myTableId
      ? current.challenger.tableNumber
      : null;
  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [readyBannerDismissed, setReadyBannerDismissed] = useState(false);
  const prevStatusRef = useRef<string | null>(null);

  useEffect(() => {
    const syncOrder = () => {
      fetch(`/api/orders/${orderId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.order) {
            setOrder(data.order);
            if (data.order.paidAt) endVisit({ billClosed: true });
            if (
              prevStatusRef.current &&
              prevStatusRef.current !== data.order.status &&
              (data.order.status === "READY" || data.order.status === "SERVED")
            ) {
              setReadyBannerDismissed(false);
              sfx.foodReady(soundEnabled);
              if (typeof navigator !== "undefined" && navigator.vibrate) {
                navigator.vibrate([220, 100, 220, 100, 300]);
              }
            }
            prevStatusRef.current = data.order.status;
          }
        })
        .finally(() => setLoading(false));
    };

    syncOrder();
    const pollId = setInterval(syncOrder, POLL_MS);
    return () => clearInterval(pollId);
  }, [orderId, soundEnabled]);

  // 1-second live countdown tick
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Table-lock heartbeat: playing games or tapping around counts as activity.
  // It also notices a visit the server ended (the live stream normally says first).
  useTableHeartbeat({
    enabled: !visitEnded,
    onEnded: (message) => endVisit({ billClosed: false, message }),
  });

  // SSE stream for real-time order updates
  useEffect(() => {
    const es = new EventSource(`/api/orders/${orderId}/stream`);
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    const handleStatusChange = (
      status: OrderStatus,
      estimatedReadyAt: string,
      estimatedMinutes: number
    ) => {
      setOrder((prev) =>
        prev
          ? {
              ...prev,
              status,
              estimatedReadyAt,
              estimatedMinutes,
            }
          : prev
      );

      if (
        prevStatusRef.current &&
        prevStatusRef.current !== status &&
        (status === "READY" || status === "SERVED")
      ) {
        setReadyBannerDismissed(false);
        sfx.foodReady(soundEnabled);
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate([220, 100, 220, 100, 300]);
        }
      }
      prevStatusRef.current = status;
    };

    es.addEventListener("snapshot", (e) => {
      setSseConnected(true);
      const data = JSON.parse((e as MessageEvent).data);
      handleStatusChange(data.status, data.estimatedReadyAt, data.estimatedMinutes);
      if (data.paidAt) endVisit({ billClosed: true });
    });

    // The waiter closed the bill
    es.addEventListener("visit:ended", () => endVisit({ billClosed: true }));

    es.addEventListener("order:updated", (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      handleStatusChange(data.status, data.estimatedReadyAt, data.estimatedMinutes);
    });

    return () => es.close();
  }, [orderId, soundEnabled]);

  const itemCount = order ? order.items.reduce((s, i) => s + i.quantity, 0) : 0;

  /** Espresso bar with the brand, a way back to the menu and the live indicator. */
  const topBar = (
    <header className="sticky top-0 z-30 bg-ink text-cream border-b-4 border-mustard-400">
      <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <Link href={`/t/${qrSlug}`} className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cream/70 hover:text-cream">
          <ArrowLeft className="w-4 h-4" /> Menu
        </Link>
        <span className="font-display text-xl leading-none">
          Coal <span className="text-mustard-400">&amp;</span> Coffee
        </span>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] ${
            sseConnected ? "bg-emerald-400/20 text-emerald-700" : "bg-cream/10 text-cream/60"
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${sseConnected ? "bg-emerald-600 animate-pulse" : "bg-cream/40"}`} />
          {sseConnected ? "Live" : "Sync"}
        </span>
      </div>
    </header>
  );

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-cream">
        {topBar}
        <div className="py-32 flex flex-col items-center gap-4 text-ink/60">
          <span className="w-10 h-10 rounded-full border-4 border-mustard-400 border-t-transparent animate-spin" />
          <span className="font-mono-num text-[11px] uppercase tracking-[0.2em]">Finding your order</span>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen w-full bg-cream">
        {topBar}
        <div className="max-w-md mx-auto px-6 py-24 text-center space-y-4">
          <p className="font-display text-4xl text-ink">Order not found</p>
          <p className="text-sm text-ink/60">It may belong to another table or phone.</p>
          <Link href={`/t/${qrSlug}`} className="inline-flex px-6 py-3 rounded-full bg-ink text-cream text-xs font-bold uppercase tracking-wider hover:bg-tomato">
            Back to the menu
          </Link>
        </div>
      </div>
    );
  }

  const readyMs = new Date(order.estimatedReadyAt).getTime();
  const remainingSec = nowMs
    ? Math.max(0, Math.floor((readyMs - nowMs) / 1000))
    : Math.max(0, order.estimatedMinutes * 60);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const isFoodReady = order.status === "READY" || order.status === "SERVED";
  const isPending = order.status === "PENDING";
  const isCancelled = order.status === "CANCELLED";
  const cooking = !isFoodReady && !isPending && !isCancelled;

  const stage = visitEnded?.billClosed
    ? { eyebrow: "Bill paid", title: "Thank you!", tile: "bg-emerald-400 text-cream", Icon: CheckCircle2 }
    : isCancelled
    ? { eyebrow: "Order cancelled", title: "Cancelled", tile: "bg-rose-400 text-cream", Icon: UtensilsCrossed }
    : order.status === "SERVED"
    ? { eyebrow: "At your table", title: "Enjoy!", tile: "bg-emerald-400 text-cream", Icon: BellRing }
    : order.status === "READY"
    ? { eyebrow: "Kitchen's done", title: "Food's ready", tile: "bg-emerald-400 text-cream", Icon: BellRing }
    : order.status === "PREPARING"
    ? { eyebrow: "On the grill", title: "Cooking now", tile: "bg-tomato text-cream", Icon: Flame }
    : isPending
    ? { eyebrow: "Waiting for your waiter", title: "Order sent", tile: "bg-mustard-400 text-ink", Icon: ChefHat }
    : { eyebrow: "In the kitchen queue", title: "Up next", tile: "bg-mustard-400 text-ink", Icon: ChefHat };

  return (
    <div className="min-h-screen w-full bg-cream text-ink">
      {topBar}

      <main className="max-w-2xl mx-auto px-4 pt-5 pb-12 space-y-4">
        {/* The visit is over: say so plainly, and how to order again */}
        <AnimatePresence>
          {visitEnded && (
            <motion.section
              key="visit-ended"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              role="status"
              className="rounded-[24px] bg-mustard-400 text-ink p-5 space-y-3"
            >
              <h2 className="font-display text-3xl leading-none">
                {visitEnded.billClosed ? "Thanks for visiting!" : "This visit has ended"}
              </h2>
              <p className="text-sm leading-relaxed">
                {visitEnded.billClosed
                  ? `Your bill for Table ${order.tableNumber} is paid. Want something else? Scan the QR on your table again to start a new order.`
                  : visitEnded.message || "Scan the QR on your table again to start a new order."}
              </p>
              <Link
                href={`/t/${qrSlug}`}
                className="inline-flex px-5 py-2.5 rounded-full bg-ink text-cream text-xs font-bold uppercase tracking-wider hover:bg-tomato transition-colors"
              >
                Order again
              </Link>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Status */}
        <motion.section
          layout
          className="relative overflow-hidden rounded-[28px] bg-ink text-cream p-5 sm:p-6 shadow-[0_30px_60px_-30px_rgba(29,19,15,0.9)]"
        >
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_85%_0%,rgba(214,47,36,0.35),transparent_55%)]" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <motion.div
                animate={isFoodReady ? { scale: [1, 1.1, 1] } : cooking ? { rotate: [0, 6, -6, 0] } : {}}
                transition={{ repeat: Infinity, duration: isFoodReady ? 1.2 : 2.6 }}
                className={`w-14 h-14 shrink-0 rounded-2xl flex items-center justify-center ${stage.tile}`}
              >
                <stage.Icon className="w-7 h-7" />
              </motion.div>
              <div className="min-w-0">
                <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/55">{stage.eyebrow}</div>
                <h1 className="font-display text-4xl sm:text-5xl leading-[0.95]">{stage.title}</h1>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/55">
                Table {order.tableNumber}
              </div>
              <div className="font-display text-3xl leading-none text-mustard-400">#{order.orderNumber}</div>
            </div>
          </div>

          {/* Countdown */}
          {cooking && (
            <div className="relative mt-5 flex items-end justify-between gap-4 rounded-2xl bg-cream/[0.06] border border-cream/10 px-4 py-3">
              <div>
                <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/55 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Ready in about
                </div>
                {remainingSec > 0 ? (
                  <div className="font-display text-6xl leading-none text-cream mt-1">
                    <SlidingNumber value={`${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`} />
                  </div>
                ) : (
                  <div className="font-display text-4xl leading-none text-mustard-400 mt-1 animate-pulse">Any moment</div>
                )}
              </div>
              <div className="text-right font-mono-num text-[10px] uppercase tracking-wider text-cream/50">
                Estimate
                <br />
                {order.estimatedMinutes} min
              </div>
            </div>
          )}

          <div className="relative mt-5 space-y-2">
            <OrderProgress status={order.status} tone="dark" />
            <p className="text-sm text-cream/80 text-center">{orderStatusLine(order.status)}</p>
            {isPending && (
              <p className="text-xs text-cream/50 text-center">
                The kitchen starts as soon as a waiter confirms you&apos;re at Table {order.tableNumber}.
              </p>
            )}
          </div>
        </motion.section>

        {/* Food ready */}
        <AnimatePresence>
          {isFoodReady && !readyBannerDismissed && !visitEnded && (
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="rounded-[24px] bg-emerald-400 text-cream p-4 flex items-center justify-between gap-3 shadow-[0_20px_40px_-20px_rgba(63,116,54,0.9)]"
            >
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-8 h-8 shrink-0" />
                <div>
                  <p className="font-display text-2xl leading-none">
                    {order.status === "SERVED" ? "It's at your table!" : `Heading to Table ${order.tableNumber}`}
                  </p>
                  <p className="text-xs text-cream/80 mt-1">We paused the arcade so you don&apos;t miss a bite.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReadyBannerDismissed(true)}
                className="shrink-0 px-3.5 py-2 rounded-full bg-ink text-cream text-[11px] font-bold uppercase tracking-wider flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> Resume
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Receipt */}
        <section className="rounded-[24px] bg-[#fffaf1] border border-ink/10">
          <button
            type="button"
            onClick={() => setReceiptOpen((v) => !v)}
            aria-expanded={receiptOpen}
            className="w-full px-5 py-4 flex items-center justify-between gap-3"
          >
            <span className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-ink text-mustard-400 flex items-center justify-center">
                <UtensilsCrossed className="w-4 h-4" />
              </span>
              <span className="text-left">
                <span className="block font-display text-xl leading-none">Your order</span>
                <span className="block font-mono-num text-[11px] text-ink/55 mt-1">
                  {itemCount} item{itemCount === 1 ? "" : "s"} · {formatTaka(order.totalPoisha)}
                </span>
              </span>
            </span>
            {receiptOpen ? <ChevronUp className="w-5 h-5 text-ink/50" /> : <ChevronDown className="w-5 h-5 text-ink/50" />}
          </button>
          <AnimatePresence initial={false}>
            {receiptOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <ul className="px-5 pb-2 divide-y divide-ink/10">
                  {order.items.map((item) => (
                    <li key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-ink text-mustard-400 font-display text-base flex items-center justify-center">
                          {item.quantity}
                        </span>
                        {item.itemName}
                      </span>
                      <span className="font-mono-num font-bold">{formatTaka(item.unitPricePoisha * item.quantity)}</span>
                    </li>
                  ))}
                </ul>
                {order.notes && (
                  <p className="mx-5 mb-3 rounded-xl bg-mustard-400/20 px-3 py-2 text-xs">
                    <strong>Note:</strong> {order.notes}
                  </p>
                )}
                <div className="mx-5 mb-4 pt-3 border-t-2 border-ink flex items-end justify-between">
                  <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55">Total</span>
                  <span className="font-display text-3xl leading-none">{formatTaka(order.totalPoisha)}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Arcade: a challenge from another table shows here too. Gone once the visit is over. */}
        {!visitEnded && (
          <>
          {invitedBy && !arcadeOpen && (
            <motion.button
              type="button"
              onClick={() => setArcadeOpen(true)}
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="w-full rounded-[24px] bg-tomato text-cream p-4 flex items-center gap-3 text-left shadow-[0_20px_40px_-20px_rgba(214,47,36,0.9)]"
            >
              <Swords className="w-8 h-8 shrink-0" />
              <span>
                <span className="block font-display text-2xl leading-none">Table {invitedBy} challenges you!</span>
                <span className="block text-xs text-cream/85 mt-1">Tap to open the arcade and accept.</span>
              </span>
            </motion.button>
          )}

          <button
            type="button"
            onClick={() => setArcadeOpen(true)}
            className="group w-full relative overflow-hidden rounded-[28px] bg-ink text-cream p-6 text-left shadow-[0_30px_60px_-30px_rgba(29,19,15,0.9)]"
          >
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_90%_10%,rgba(250,204,21,0.28),transparent_55%)]" />
            <div className="relative flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 font-mono-num text-[10px] uppercase tracking-[0.22em] text-mustard-400">
                  <Gamepad2 className="w-3.5 h-3.5" /> Play while it cooks
                </div>
                <h2 className="font-display text-5xl leading-none mt-1">The arcade</h2>
                <p className="text-sm text-cream/70 mt-2 max-w-sm">
                  Race other tables in Rickshaw Rush, or play solo. Your order stays on top of the screen.
                </p>
              </div>
              <span className="shrink-0 w-14 h-14 rounded-2xl bg-mustard-400 text-ink flex items-center justify-center group-hover:scale-105 transition-transform">
                <Swords className="w-7 h-7" />
              </span>
            </div>
          </button>
          </>
        )}
      </main>

      <ArcadeScreen
        open={arcadeOpen && !visitEnded}
        onClose={() => setArcadeOpen(false)}
        orderNumber={order.orderNumber}
        tableNumber={order.tableNumber}
        status={order.status}
        remainingSec={cooking ? remainingSec : null}
        foodReady={isFoodReady && !readyBannerDismissed && !visitEnded}
        onFoodSeen={() => setReadyBannerDismissed(true)}
        duel={duel}
        alias={(guestAlias || order.guestAlias || `T${order.tableNumber}`).slice(0, 12)}
      />
    </div>
  );
}
