"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, Ban, CheckCircle2, ChefHat, Clock, Flame, PackageCheck, Printer } from "lucide-react";
import { sfx } from "@/lib/sound";
import { Card, LivePill, Notice, ORDER_TONE, PageHead, Pill, StatTile, TableTag, btn } from "@/components/manage/StaffUI";
import { StockDrawer, type KitchenMenuItem } from "./StockDrawer";

const AUTO_PRINT_KEY = "cc_kitchen_autoprint";

/**
 * Print one kitchen ticket (KOT) on the 80 mm printer through a hidden frame,
 * so the display never leaves the page. For prints without the dialog, run the
 * kitchen browser with Chrome's --kiosk-printing flag.
 */
function printTicket(orderId: string) {
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.src = `/kitchen/ticket/${orderId}?print=1`;
  document.body.appendChild(frame);
  setTimeout(() => frame.remove(), 60_000);
}

async function errorFrom(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => ({}));
  return data.error || `${fallback} (error ${res.status}).`;
}

interface KitchenOrderItem {
  id: string;
  itemName: string;
  quantity: number;
  station: string;
  prepType: string;
}

interface KitchenOrder {
  id: string;
  orderNumber: number;
  status: "CONFIRMED" | "PREPARING" | "READY" | "SERVED" | "CANCELLED";
  estimatedMinutes: number;
  estimatedReadyAt: string;
  notes: string | null;
  tableNumber: string;
  zone: string;
  createdAt: string;
  items: KitchenOrderItem[];
}

const STATIONS = ["ALL", "MAIN_KITCHEN", "GRILL", "FRYER", "BEVERAGE"] as const;

export function KitchenDisplayClient() {
  const router = useRouter();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [menuItems, setMenuItems] = useState<KitchenMenuItem[]>([]);
  const [stationLoads, setStationLoads] = useState<Record<string, number>>({});
  const [rushMode, setRushMode] = useState(false);
  const [stationFilter, setStationFilter] = useState<string>("ALL");
  const [showServed, setShowServed] = useState(false);
  const [stockDrawerOpen, setStockDrawerOpen] = useState(false);
  const [sseLive, setSseLive] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setAutoPrint(window.localStorage.getItem(AUTO_PRINT_KEY) === "1"), 0);
    return () => clearTimeout(t);
  }, []);
  const toggleAutoPrint = () => {
    const next = !autoPrint;
    setAutoPrint(next);
    window.localStorage.setItem(AUTO_PRINT_KEY, next ? "1" : "0");
  };

  const fetchQueue = useCallback(async () => {
    try {
      const res = await fetch("/api/kitchen/orders");
      if (res.status === 401) {
        router.replace("/kitchen/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setOrders(data.orders || []);
      setMenuItems(data.menuItems || []);
      setStationLoads(data.stationLoads || {});
      if (data.restaurant) {
        setRushMode(Boolean(data.restaurant.rushMode));
      }
    } catch {
      // ignore transient errors
    }
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchQueue();
    }, 0);
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    // Safety net in case the live stream drops
    const refresh = setInterval(() => void fetchQueue(), 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
      clearInterval(refresh);
    };
  }, [fetchQueue]);

  useEffect(() => {
    const es = new EventSource("/api/kitchen/stream");
    es.onopen = () => setSseLive(true);
    es.onerror = () => setSseLive(false);

    // "connected" comes on every (re)connect: after a gap, reload what was missed
    let seenFirst = false;
    es.addEventListener("connected", () => {
      setSseLive(true);
      if (seenFirst) void fetchQueue();
      seenFirst = true;
    });
    // The kitchen never sees unconfirmed orders, so it chimes (and prints) when a waiter confirms one
    es.addEventListener("order:updated", (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data);
        if (d.status === "CONFIRMED") {
          sfx.coin(true);
          if (window.localStorage.getItem(AUTO_PRINT_KEY) === "1") printTicket(d.orderId);
        }
      } catch {
        // ignore malformed events
      }
      fetchQueue();
    });
    es.addEventListener("menu:updated", () => fetchQueue());
    es.addEventListener("kitchen:rush", (e) => {
      try {
        const d = JSON.parse((e as MessageEvent).data);
        setRushMode(Boolean(d.rushMode));
      } catch {
        // ignore
      }
      fetchQueue();
    });

    return () => es.close();
  }, [fetchQueue]);

  const updateStatus = async (
    orderId: string,
    status: KitchenOrder["status"],
    extra?: { adjustMinutes?: number }
  ) => {
    setBusyOrderId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/staff/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, ...extra }),
      });
      if (!res.ok) setError(await errorFrom(res, "Couldn't update the ticket"));
      await fetchQueue();
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusyOrderId(null);
    }
  };

  const toggleRush = async () => {
    const next = !rushMode;
    setRushMode(next);
    setError(null);
    try {
      const res = await fetch("/api/admin/rush-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rushMode: next }),
      });
      if (!res.ok) {
        setRushMode(!next);
        setError(await errorFrom(res, "Couldn't change rush mode"));
      }
    } catch {
      setRushMode(!next);
      setError("Couldn't reach the server. Check the connection and try again.");
    }
  };

  const toggleItemAvailability = async (item: KitchenMenuItem) => {
    setError(null);
    try {
      const res = await fetch(`/api/admin/menu/${item.id}/stock`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      if (!res.ok) setError(await errorFrom(res, `Couldn't change ${item.name}`));
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    }
    fetchQueue();
  };

  const visibleOrders = useMemo(() => {
    return orders.filter((o) => {
      if (!showServed && (o.status === "SERVED" || o.status === "CANCELLED")) {
        return false;
      }
      if (stationFilter !== "ALL") {
        return o.items.some((i) => i.station === stationFilter);
      }
      return true;
    });
  }, [orders, showServed, stationFilter]);

  const counts = useMemo(() => {
    return {
      confirmed: orders.filter((o) => o.status === "CONFIRMED").length,
      preparing: orders.filter((o) => o.status === "PREPARING").length,
      ready: orders.filter((o) => o.status === "READY").length,
    };
  }, [orders]);

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow={
          <>
            <LivePill live={sseLive} /> Kitchen display
          </>
        }
        title="The pass"
        subtitle="Orders arrive here once a waiter confirms the table. Start them, mark them ready, and the waiter is told."
      >
        <button
          type="button"
          onClick={toggleRush}
          aria-pressed={rushMode}
          className={rushMode ? `${btn.accent} shadow-[0_0_24px_-4px_rgba(214,47,36,0.7)]` : btn.outline}
        >
          <Flame className="w-4 h-4" /> {rushMode ? "Rush on · +35% ETA" : "Rush mode"}
        </button>
        <button type="button" onClick={() => setStockDrawerOpen(true)} className={btn.outline}>
          <Ban className="w-4 h-4" /> 86 / stock
        </button>
        <button type="button" onClick={toggleAutoPrint} aria-pressed={autoPrint} className={autoPrint ? btn.primary : btn.outline}>
          <Printer className="w-4 h-4" /> {autoPrint ? "Auto-print on" : "Auto-print tickets"}
        </button>
        <button type="button" onClick={() => setShowServed((v) => !v)} aria-pressed={showServed} className={btn.ghost}>
          {showServed ? "Hide served" : "Show served"}
        </button>
      </PageHead>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="New" value={counts.confirmed} Icon={ChefHat} tone={counts.confirmed > 0 ? "mustard" : "ink"} />
        <StatTile label="Cooking" value={counts.preparing} Icon={Flame} tone={counts.preparing > 0 ? "tomato" : "ink"} />
        <StatTile label="Ready" value={counts.ready} Icon={CheckCircle2} tone={counts.ready > 0 ? "ready" : "ink"} />
      </div>

      {/* Station filter */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {STATIONS.map((st) => {
          const active = stationFilter === st;
          const load = st === "ALL" ? null : Math.round(stationLoads[st] ?? 0);
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStationFilter(st)}
              aria-pressed={active}
              className={`shrink-0 px-4 py-2 rounded-lg border-2 border-ink text-[11px] font-bold uppercase tracking-[0.15em] flex items-center gap-2 transition-colors ${
                active ? "bg-ink text-cream" : "text-ink hover:bg-ink/5"
              }`}
            >
              {st === "ALL" ? "All stations" : st.replace("_", " ")}
              {load !== null && (
                <span
                  className={`min-w-5 h-5 px-1 rounded-md font-mono-num text-[10px] flex items-center justify-center ${
                    active ? "bg-mustard-400 text-ink" : load > 0 ? "bg-tomato text-cream" : "bg-ink/10 text-ink/60"
                  }`}
                >
                  {load}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tickets */}
      {visibleOrders.length === 0 ? (
        <Card className="py-16 text-center">
          <PackageCheck className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
          <p className="font-condensed uppercase text-3xl text-ink">All caught up</p>
          <p className="text-sm text-ink/55 mt-1">Orders appear here as soon as a waiter confirms the table.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          <AnimatePresence>
            {visibleOrders.map((order) => {
              const elapsedSec = nowMs
                ? Math.max(0, Math.floor((nowMs - new Date(order.createdAt).getTime()) / 1000))
                : 0;
              const eMin = Math.floor(elapsedSec / 60);
              const eSec = elapsedSec % 60;
              const isBusy = busyOrderId === order.id;
              const tone = ORDER_TONE[order.status] ?? ORDER_TONE.CONFIRMED;
              const cooking = order.status === "CONFIRMED" || order.status === "PREPARING";
              const late = cooking && elapsedSec > order.estimatedMinutes * 60;

              return (
                <motion.article
                  layout
                  key={order.id}
                  initial={{ opacity: 0, y: 18, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  className={`rounded-[22px] bg-[#fffaf1] border overflow-hidden flex flex-col shadow-[0_22px_40px_-30px_rgba(29,19,15,0.7)] ${
                    late ? "border-tomato ring-2 ring-tomato/40" : "border-ink/10"
                  } ${order.status === "SERVED" || order.status === "CANCELLED" ? "opacity-60" : ""}`}
                >
                  <div className={`h-2 ${tone.stripe}`} aria-hidden />

                  {/* Ticket head */}
                  <div className="px-4 pt-3 pb-3 flex items-start justify-between gap-3 border-b-2 border-dashed border-ink/15">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-condensed text-4xl leading-none">#{order.orderNumber}</span>
                        <TableTag>{order.tableNumber}</TableTag>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Pill className={tone.chip}>{tone.label}</Pill>
                        <span className="font-mono-num text-[10px] uppercase tracking-wider text-ink/50">{order.zone}</span>
                      </div>
                    </div>
                    <div className={`text-right font-mono-num ${late ? "text-tomato" : "text-ink"}`}>
                      <div className="flex items-center justify-end gap-1 text-2xl font-bold leading-none">
                        <Clock className="w-4 h-4" />
                        {eMin}:{String(eSec).padStart(2, "0")}
                      </div>
                      <div className="text-[10px] uppercase tracking-wider mt-1 opacity-70">
                        {late ? "Over target" : `Target ${order.estimatedMinutes}m`}
                      </div>
                    </div>
                  </div>

                  {/* Items */}
                  <ul className="px-4 py-3 space-y-2 flex-1">
                    {order.items.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 shrink-0 rounded-lg bg-ink text-mustard-400 font-condensed text-lg flex items-center justify-center">
                            {item.quantity}
                          </span>
                          <span className="text-[15px] font-semibold text-ink leading-tight">{item.itemName}</span>
                        </span>
                        <span className="shrink-0 font-mono-num text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-ink/[0.07] text-ink/60">
                          {item.station.replace("_", " ")}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {order.notes && (
                    <div className="mx-4 mb-3 p-3 rounded-xl bg-mustard-400/25 border border-mustard-400 text-sm text-ink">
                      <strong className="font-condensed uppercase tracking-wide">Note · </strong>
                      {order.notes}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="px-4 pb-4 space-y-2">
                    {order.status === "CONFIRMED" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateStatus(order.id, "PREPARING")}
                        className={`${btn.primary} w-full py-3.5 text-xs`}
                      >
                        Start cooking <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                    {order.status === "PREPARING" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateStatus(order.id, "READY")}
                        className={`${btn.ready} w-full py-3.5 text-xs`}
                      >
                        <CheckCircle2 className="w-4 h-4" /> Food ready
                      </button>
                    )}
                    {order.status === "READY" && (
                      <div className="w-full py-3 rounded-full bg-emerald-400/15 text-emerald-400 font-bold text-[11px] uppercase tracking-wider text-center">
                        Ready · waiting for a waiter
                      </div>
                    )}
                    <button type="button" onClick={() => printTicket(order.id)} className={`${btn.ghost} w-full`}>
                      <Printer className="w-3.5 h-3.5" /> Print ticket
                    </button>
                    {cooking && (
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => updateStatus(order.id, order.status, { adjustMinutes: 3 })}
                          className={btn.ghost}
                        >
                          +3 min ETA
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Cancel ticket #${order.orderNumber}?`)) {
                              void updateStatus(order.id, "CANCELLED");
                            }
                          }}
                          className={btn.danger}
                        >
                          Cancel ticket
                        </button>
                      </div>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <StockDrawer
        open={stockDrawerOpen}
        onClose={() => setStockDrawerOpen(false)}
        items={menuItems}
        onToggle={(item) => void toggleItemAvailability(item)}
      />
    </div>
  );
}
