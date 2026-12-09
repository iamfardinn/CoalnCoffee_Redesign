"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Clock,
  KeyRound,
  Receipt,
  RefreshCw,
  ShoppingBag,
  X,
} from "lucide-react";
import { Wordmark } from "@/components/brand/Brand";
import { CustomerPortalClient, type MenuPreview } from "@/components/home/CustomerPortalClient";
import { OrderProgress, orderStatusLine } from "@/components/customer/OrderProgress";
import { getOrCreateDeviceHash, useCartStore } from "@/store/useCartStore";
import { useTableHeartbeat } from "@/lib/useTableHeartbeat";
import { sfx } from "@/lib/sound";
import { GuestDetails, readSavedGuest, type GuestProfile } from "@/components/customer/GuestDetails";
import { BasketButton, BasketList, BasketTotal } from "@/components/customer/Basket";

interface LiveMenuItem extends MenuPreview {
  station: string;
  isAvailable: boolean;
  stockQuantity: number | null;
}

interface SessionInfo {
  id: string;
  guestName: string;
  guestPhone: string;
  otpVerified: boolean;
}

interface TableInfo {
  id: string;
  tableNumber: string;
  qrSlug: string;
  zone: string;
}

interface RestaurantInfo {
  name: string;
  tagline: string;
}

interface GuestOrder {
  id: string;
  orderNumber: number;
  status: string;
  totalAmount: number;
  itemCount: number;
  createdAt: string;
}

interface CartEstimate {
  minMinutes: number;
  maxMinutes: number;
  totalAmount: number;
}

const ACTIVE = ["PENDING", "CONFIRMED", "PREPARING", "READY"];

type Phase = "loading" | "details" | "ready" | "ended";

/**
 * What a guest sees after scanning a table QR:
 *  1. their name and phone number,
 *  2. the café homepage with an orderable menu and a basket,
 *  3. the table code from the waiter at checkout (first order only), which books the table,
 *  4. a progress button that follows each order through waiter and kitchen.
 */
export function TableExperienceClient({ qrSlug }: { qrSlug: string }) {
  const router = useRouter();
  const { items: cart, notes, soundEnabled, setQrSlug, addItem, decrementItem, clearCart, setNotes } =
    useCartStore();

  const [phase, setPhase] = useState<Phase>("loading");
  const [endedMessage, setEndedMessage] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [table, setTable] = useState<TableInfo | null>(null);
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [menu, setMenu] = useState<LiveMenuItem[]>([]);
  const [orders, setOrders] = useState<GuestOrder[]>([]);

  const [cartOpen, setCartOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [estimate, setEstimate] = useState<CartEstimate | null>(null);
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  useEffect(() => setQrSlug(qrSlug), [qrSlug, setQrSlug]);

  const fetchMenu = useCallback(async () => {
    try {
      const res = await fetch(`/api/menu?qrSlug=${encodeURIComponent(qrSlug)}`);
      if (!res.ok) return;
      const data = await res.json();
      setMenu(data.items || []);
    } catch {
      // try again on the next update
    }
  }, [qrSlug]);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/sessions/orders");
      if (!res.ok) return;
      const data = await res.json();
      setOrders(data.orders || []);
    } catch {
      // try again on the next update
    }
  }, []);

  const endVisit = useCallback((message: string) => {
    setEndedMessage(message);
    setSession(null);
    setPhase("ended");
  }, []);

  const openTable = useCallback(
    async (profile?: GuestProfile): Promise<{ ok: boolean; error?: string; field?: string }> => {
      const res = await fetch("/api/sessions/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrSlug, deviceHash: getOrCreateDeviceHash(), ...profile }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error as string | undefined, field: data.field };

      setTable(data.table);
      setRestaurant(data.restaurant);
      if (data.needsProfile) {
        // Already told us on the homepage (or a previous visit): don't ask twice
        const saved = profile ? null : readSavedGuest();
        if (saved) {
          const again = await fetch("/api/sessions/init", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ qrSlug, deviceHash: getOrCreateDeviceHash(), ...saved }),
          });
          const next = await again.json().catch(() => ({}));
          if (again.ok && next.session) {
            setSession(next.session);
            setPhase("ready");
            void fetchOrders();
            return { ok: true };
          }
        }
        // Nothing saved, or the saved details didn't work: show the form
        setPhase("details");
      } else {
        setSession(data.session);
        setPhase("ready");
        void fetchOrders();
      }
      return { ok: true as const };
    },
    [fetchOrders, qrSlug]
  );

  // First load: resume this phone's visit, or ask for name and number
  useEffect(() => {
    const t = setTimeout(() => {
      void Promise.all([openTable(), fetchMenu()]).then(([result]) => {
        if (!result.ok) endVisit(result.error || "We couldn't open this table. Please scan the QR again.");
      });
    }, 0);
    return () => clearTimeout(t);
  }, [endVisit, fetchMenu, openTable]);

  // Live updates: stock changes, order progress, bill closed
  useEffect(() => {
    if (phase !== "ready") return;
    const es = new EventSource("/api/kitchen/stream");
    es.addEventListener("menu:updated", () => void fetchMenu());
    es.addEventListener("kitchen:rush", () => void fetchMenu());
    es.addEventListener("order:updated", () => void fetchOrders());
    es.addEventListener("session:revoked", (e) => {
      try {
        const payload = JSON.parse((e as MessageEvent).data);
        if (session && payload.sessionId === session.id) {
          endVisit("Your bill has been closed. Thanks for visiting! Scan the table QR again if you'd like to order more.");
        }
      } catch {
        // ignore malformed events
      }
    });
    return () => es.close();
  }, [endVisit, fetchMenu, fetchOrders, phase, session]);

  // Came from the homepage basket: open checkout once the table is ready
  useEffect(() => {
    if (phase !== "ready") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("checkout")) return;
    const t = setTimeout(() => {
      url.searchParams.delete("checkout");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      if (useCartStore.getState().items.length > 0) setCartOpen(true);
    }, 350);
    return () => clearTimeout(t);
  }, [phase]);

  useTableHeartbeat({
    enabled: phase === "ready",
    onUpdate: (data) => setSession((s) => (s ? { ...s, otpVerified: data.otpVerified } : s)),
    onEnded: endVisit,
  });

  // Server price + ETA for the basket
  useEffect(() => {
    if (cart.length === 0) return;
    let cancelled = false;
    fetch("/api/orders/estimate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: cart.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setEstimate(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cart]);

  const menuById = useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  const qtyById = useMemo(() => new Map(cart.map((i) => [i.menuItemId, i.quantity])), [cart]);
  // Baskets saved before dish photos were stored get them from the menu
  const basketItems = useMemo(
    () => cart.map((ci) => (ci.imageUrl ? ci : { ...ci, imageUrl: menuById.get(ci.menuItemId)?.imageUrl })),
    [cart, menuById]
  );
  const itemCount = cart.reduce((s, i) => s + i.quantity, 0);
  const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const total = cart.length > 0 && estimate ? estimate.totalAmount : subtotal;
  const activeOrders = orders.filter((o) => ACTIVE.includes(o.status));
  const latestActive = activeOrders[0];

  const add = useCallback(
    (item: MenuPreview) => {
      const live = menuById.get(item.id);
      if (!live || !live.isAvailable) return;
      addItem({
        menuItemId: live.id,
        name: live.name,
        price: live.price,
        emoji: live.emoji,
        imageUrl: live.imageUrl,
        prepType: live.prepType,
        station: live.station,
        basePrepMinutes: live.basePrepMinutes,
      });
      sfx.pop(soundEnabled);
    },
    [addItem, menuById, soundEnabled]
  );

  const placeOrder = async () => {
    if (!session || cart.length === 0) return;
    setOrderError(null);
    setOtpError(null);
    if (!session.otpVerified && otp.length !== 4) {
      setOtpError("Enter the 4-digit table code from your waiter.");
      return;
    }
    setPlacing(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
          notes,
          tableOtp: session.otpVerified ? undefined : otp,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) return endVisit(data.error);
        if (typeof data.code === "string" && data.code.startsWith("OTP_")) {
          // The code may have changed since this phone used it: ask again
          setSession((s) => (s ? { ...s, otpVerified: false } : s));
          setOtpError(data.error);
        } else {
          setOrderError(data.error || "Couldn't place your order. Please try again.");
        }
        if (res.status === 409) void fetchMenu();
        return;
      }
      sfx.coin(soundEnabled);
      setSession((s) => (s ? { ...s, otpVerified: true } : s));
      setOtp("");
      clearCart();
      setCartOpen(false);
      router.push(`/t/${qrSlug}/order/${data.order.id}`);
    } catch {
      setOrderError("Network problem. Please try again.");
    } finally {
      setPlacing(false);
    }
  };

  if (phase === "loading") {
    return (
      <Shell>
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
          className="w-12 h-12 rounded-full border-4 border-mustard-400 border-t-transparent"
        />
        <p className="mt-4 font-display font-bold text-xl text-cream">Opening your table…</p>
      </Shell>
    );
  }

  if (phase === "ended" || !table) {
    return (
      <Shell>
        <div className="w-full max-w-sm rounded-[28px] bg-ink-soft border border-cream/10 p-7 text-center space-y-4">
          <Wordmark name={restaurant?.name || "Coal & Coffee"} className="text-cream!" ampClassName="text-mustard-400" />
          <p className="text-cream/80 text-sm leading-relaxed">
            {endedMessage || "This table visit has ended."}
          </p>
          <button
            type="button"
            onClick={() => {
              setPhase("loading");
              void openTable().then((r) => {
                if (!r.ok) endVisit(r.error || "We couldn't open this table. Please scan the QR again.");
              });
            }}
            className="w-full py-3 rounded-full bg-tomato text-cream font-bold uppercase tracking-wider text-sm flex items-center justify-center gap-2 hover:bg-tomato-dark transition-colors"
          >
            <RefreshCw className="w-4 h-4" /> Start again
          </button>
        </div>
      </Shell>
    );
  }

  if (phase === "details") {
    return (
      <GuestDetails
        restaurantName={restaurant?.name || "Coal & Coffee"}
        tableNumber={table.tableNumber}
        onSubmit={(profile) => openTable(profile)}
      />
    );
  }

  return (
    <>
      <CustomerPortalClient
        restaurantName={restaurant?.name || "Coal & Coffee"}
        tagline={restaurant?.tagline || ""}
        menu={menu}
        ordering={{
          tableNumber: table.tableNumber,
          guestName: session?.guestName.split(" ")[0] || "friend",
          qtyOf: (id) => qtyById.get(id) ?? 0,
          onAdd: add,
          onDecrement: decrementItem,
          orderCount: activeOrders.length,
          onOpenOrders: () => setOrdersOpen(true),
        }}
      />

      {/* Bottom bar: order progress button + basket */}
      <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none">
        <div className="max-w-lg mx-auto px-4 pb-4 space-y-2">
          <AnimatePresence>
            {latestActive && (
              <motion.button
                key="progress"
                type="button"
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                onClick={() =>
                  activeOrders.length > 1
                    ? setOrdersOpen(true)
                    : router.push(`/t/${qrSlug}/order/${latestActive.id}`)
                }
                className="pointer-events-auto w-full rounded-2xl bg-ink text-cream p-3 shadow-[0_14px_30px_-12px_rgba(29,19,15,0.8)] border border-cream/10 text-left"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold">
                    Order #{latestActive.orderNumber}
                    {activeOrders.length > 1 && (
                      <span className="text-cream/60"> +{activeOrders.length - 1} more</span>
                    )}
                    <span className="block text-[11px] font-medium text-cream/70">
                      {orderStatusLine(latestActive.status)}
                    </span>
                  </span>
                  <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-mustard-400">
                    Progress <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <OrderProgress status={latestActive.status} tone="dark" compact />
              </motion.button>
            )}
            {itemCount > 0 && !cartOpen && (
              <BasketButton items={basketItems} total={total} label="View basket" onOpen={() => setCartOpen(true)} />
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Basket + checkout */}
      <Sheet open={cartOpen} onClose={() => setCartOpen(false)} title="Your basket" Icon={ShoppingBag}>
        {cart.length === 0 ? (
          <BasketList items={cart} onIncrement={() => {}} onDecrement={decrementItem} />
        ) : (
          <div className="space-y-4">
            <BasketList
              items={basketItems}
              onIncrement={(id) => {
                const live = menuById.get(id);
                if (live) add(live);
              }}
              onDecrement={decrementItem}
            />
            <BasketTotal amount={total} />

            {estimate && (
              <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-mustard-400/25 text-sm text-ink">
                <Clock className="w-4 h-4 text-tomato shrink-0" />
                About {estimate.minMinutes}–{estimate.maxMinutes} min once your waiter confirms the table
              </div>
            )}

            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider text-ink/60">Note for the kitchen</span>
              <input
                type="text"
                value={notes}
                maxLength={240}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. no onions, extra spicy"
                className="mt-1 w-full px-4 py-3 rounded-2xl bg-[#fffaf1] border border-ink/15 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:border-tomato"
              />
            </label>

            {!session?.otpVerified && (
              <div className="p-4 rounded-2xl bg-ink text-cream space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <KeyRound className="w-5 h-5 text-mustard-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm">Table code</div>
                    <p className="text-xs text-cream/70 leading-snug">
                      Ask your waiter for Table {table.tableNumber}&apos;s 4-digit code. Entering it books
                      the table for you.
                    </p>
                  </div>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={4}
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/\D/g, "").slice(0, 4));
                    setOtpError(null);
                  }}
                  placeholder="• • • •"
                  aria-label="Table code from your waiter"
                  aria-invalid={Boolean(otpError)}
                  className="w-full px-4 py-3 rounded-2xl bg-cream text-ink text-center font-mono-num font-bold text-2xl tracking-[0.6em] placeholder:text-ink/30 focus:outline-none"
                />
                {otpError && <p role="alert" className="text-xs font-bold text-mustard-300">{otpError}</p>}
              </div>
            )}

            {orderError && (
              <p role="alert" className="flex items-center gap-2 p-3 rounded-2xl bg-tomato/10 text-sm text-tomato-dark">
                <AlertTriangle className="w-4 h-4 shrink-0" /> {orderError}
              </p>
            )}

            <button
              type="button"
              disabled={placing}
              onClick={() => void placeOrder()}
              className="w-full py-4 rounded-full bg-ink text-cream font-condensed uppercase text-lg tracking-wide flex items-center justify-center gap-2 hover:bg-tomato disabled:opacity-60 transition-colors"
            >
              {placing ? "Sending…" : (
                <>
                  Place order · ${total.toFixed(2)} <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}
      </Sheet>

      {/* All of this phone's orders, with progress */}
      <Sheet open={ordersOpen} onClose={() => setOrdersOpen(false)} title="My orders" Icon={Receipt}>
        {orders.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink/60">No orders yet. Add something from the menu!</p>
        ) : (
          <ul className="space-y-3">
            {orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/t/${qrSlug}/order/${o.id}`}
                  className="block p-4 rounded-2xl bg-[#fffaf1] border border-ink/10 hover:border-tomato transition-colors space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-ink">Order #{o.orderNumber}</div>
                      <div className="text-xs text-ink/60">
                        {o.itemCount} item{o.itemCount === 1 ? "" : "s"} · ${o.totalAmount.toFixed(2)}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-tomato">
                      Track <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <OrderProgress status={o.status} />
                  <p className="text-xs font-medium text-ink/70">{orderStatusLine(o.status)}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-svh bg-ink flex flex-col items-center justify-center p-6 text-center bg-[radial-gradient(ellipse_at_70%_40%,rgba(227,120,30,0.28),transparent_60%)]">
      {children}
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  Icon,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  Icon: typeof Receipt;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm flex items-end sm:items-center justify-center"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-cream p-5 sm:p-6 text-ink"
          >
            <div className="mx-auto -mt-1 mb-3 h-1.5 w-10 rounded-full bg-ink/15 sm:hidden" aria-hidden />
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-condensed uppercase text-3xl leading-none tracking-wide flex items-center gap-2.5">
                <Icon className="w-5 h-5 text-tomato" /> {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-ink/10 flex items-center justify-center hover:bg-ink/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

