"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, Ban, CheckCircle2, ChefHat, Clock, Flame, PackageCheck, X } from "lucide-react";
import { sfx } from "@/lib/sound";
import { Card, LivePill, ORDER_TONE, PageHead, Pill, StatTile, TableTag, btn } from "@/components/manage/StaffUI";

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

interface KitchenMenuItem {
  id: string;
  name: string;
  category: string;
  emoji: string;
  station: string;
  stockQuantity: number | null;
  isAvailable: boolean;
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

    es.addEventListener("connected", () => setSseLive(true));
    es.addEventListener("order:created", () => {
      sfx.coin(true);
      fetchQueue();
    });
    es.addEventListener("order:updated", () => fetchQueue());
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
    try {
      await fetch(`/api/staff/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, ...extra }),
      });
      await fetchQueue();
    } finally {
      setBusyOrderId(null);
    }
  };

  const toggleRush = async () => {
    const next = !rushMode;
    setRushMode(next);
    await fetch("/api/admin/rush-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rushMode: next }),
    });
  };

  const toggleItemAvailability = async (item: KitchenMenuItem) => {
    await fetch(`/api/admin/menu/${item.id}/stock`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: !item.isAvailable }),
    });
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
        <button type="button" onClick={() => setShowServed((v) => !v)} aria-pressed={showServed} className={btn.ghost}>
          {showServed ? "Hide served" : "Show served"}
        </button>
      </PageHead>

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

      {/* 86 / stock drawer */}
      <AnimatePresence>
        {stockDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm flex justify-end"
            onClick={() => setStockDrawerOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="86 and stock"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-cream text-ink h-full overflow-y-auto"
            >
              <div className="sticky top-0 bg-ink text-cream px-5 py-4 flex items-center justify-between border-b-4 border-mustard-400">
                <div>
                  <h2 className="font-condensed uppercase text-3xl leading-none tracking-wide">86 / Stock</h2>
                  <p className="text-xs text-cream/60 mt-1">Changes reach guests&apos; menus straight away</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStockDrawerOpen(false)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full bg-cream/10 flex items-center justify-center hover:bg-cream/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ul className="p-4 divide-y divide-ink/10">
                {menuItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-2xl" aria-hidden>
                        {item.emoji}
                      </span>
                      <div className="min-w-0">
                        <div className="font-condensed uppercase text-base leading-tight tracking-wide truncate">
                          {item.name}
                        </div>
                        <div className="font-mono-num text-[10px] uppercase tracking-wider text-ink/55">
                          {item.station.replace("_", " ")} ·{" "}
                          {item.stockQuantity === null ? "unlimited" : `${item.stockQuantity} left`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.isAvailable}
                      onClick={() => toggleItemAvailability(item)}
                      className={`shrink-0 relative w-[86px] h-8 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                        item.isAvailable ? "bg-emerald-400 text-cream" : "bg-tomato text-cream"
                      }`}
                    >
                      {item.isAvailable ? "In stock" : "86'd"}
                    </button>
                  </li>
                ))}
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
