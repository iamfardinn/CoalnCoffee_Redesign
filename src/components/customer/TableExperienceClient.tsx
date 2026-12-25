"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, RefreshCw } from "lucide-react";
import { Wordmark } from "@/components/brand/Brand";
import { CustomerPortalClient, type MenuPreview } from "@/components/home/CustomerPortalClient";
import { OrderProgress, orderStatusLine } from "@/components/customer/OrderProgress";
import { useCartStore } from "@/store/useCartStore";
import { useTableHeartbeat } from "@/lib/useTableHeartbeat";
import { sfx } from "@/lib/sound";
import { isOpenStatus } from "@/lib/orderStatus";
import { GuestDetails, readSavedGuest, type GuestProfile } from "@/components/customer/GuestDetails";
import { BasketButton } from "@/components/customer/Basket";
import { CheckoutSheet, type CartEstimate } from "@/components/customer/CheckoutSheet";
import { MyOrdersSheet, type GuestOrder } from "@/components/customer/MyOrdersSheet";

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

type Phase = "loading" | "details" | "ready" | "ended";

function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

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
  // The server's price + ETA, and which basket it was worked out for
  const [estimated, setEstimated] = useState<{ key: string; value: CartEstimate } | null>(null);
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  // One id per checkout: a retry after a dropped connection can't make a second order
  const requestIdRef = useRef<string | null>(null);

  useEffect(() => setQrSlug(qrSlug), [qrSlug, setQrSlug]);
  // A changed basket is a new checkout
  useEffect(() => {
    requestIdRef.current = null;
  }, [cart]);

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
      const init = (body: object) =>
        fetch("/api/sessions/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ qrSlug, ...body }),
        });
      let res: Response;
      try {
        res = await init(profile ?? {});
      } catch {
        return { ok: false, error: "Couldn't reach the café. Check your connection and try again." };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error as string | undefined, field: data.field };

      setTable(data.table);
      setRestaurant(data.restaurant);
      if (data.needsProfile) {
        // Already told us on a previous visit: don't ask twice
        const saved = profile ? null : readSavedGuest();
        if (saved) {
          const again = await init(saved).catch(() => null);
          const next = again ? await again.json().catch(() => ({})) : {};
          if (again?.ok && next.session) {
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

  // First load: resume this phone's visit, or ask for name and number.
  // Runs once per table link, even if a callback changes later (e.g. the language).
  const openedFor = useRef<string | null>(null);
  const openTableRef = useRef(openTable);
  useEffect(() => {
    openTableRef.current = openTable;
  }, [openTable]);
  useEffect(() => {
    if (openedFor.current === qrSlug) return;
    const timer = setTimeout(() => {
      openedFor.current = qrSlug;
      void Promise.all([openTableRef.current(), fetchMenu()]).then(([result]) => {
        if (!result.ok) endVisit(result.error || "We couldn't open this table. Please scan the QR again.");
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [endVisit, fetchMenu, qrSlug]);

  // Live updates for this phone only: its orders, stock changes, bill closed
  useEffect(() => {
    if (phase !== "ready") return;
    const es = new EventSource("/api/sessions/stream");
    // "connected" comes on every (re)connect: after a gap, reload what was missed
    let seenFirst = false;
    es.addEventListener("connected", () => {
      if (seenFirst) {
        void fetchMenu();
        void fetchOrders();
      }
      seenFirst = true;
    });
    es.addEventListener("menu:updated", () => void fetchMenu());
    es.addEventListener("kitchen:rush", () => void fetchMenu());
    es.addEventListener("order:created", () => void fetchOrders());
    es.addEventListener("order:updated", () => void fetchOrders());
    es.addEventListener("session:revoked", () =>
      endVisit("Your bill has been closed. Thanks for visiting! Scan the table QR again if you'd like to order more.")
    );
    return () => es.close();
  }, [endVisit, fetchMenu, fetchOrders, phase]);

  // Came from the homepage basket: open checkout once the table is ready
  useEffect(() => {
    if (phase !== "ready") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("checkout")) return;
    const timer = setTimeout(() => {
      url.searchParams.delete("checkout");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      if (useCartStore.getState().items.length > 0) setCartOpen(true);
    }, 350);
    return () => clearTimeout(timer);
  }, [phase]);

  useTableHeartbeat({
    enabled: phase === "ready",
    onUpdate: (data) => setSession((s) => (s ? { ...s, otpVerified: data.otpVerified } : s)),
    onEnded: endVisit,
  });

  // Server price + ETA for the basket. Waits until the guest stops tapping +,
  // so five quick taps make one request instead of five.
  useEffect(() => {
    if (cart.length === 0) return;
    let cancelled = false;
    const key = basketKey(cart);
    const timer = setTimeout(() => {
      fetch("/api/orders/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: cart.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })) }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d) setEstimated({ key, value: d });
        })
        .catch(() => {});
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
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
  const subtotal = cart.reduce((s, i) => s + i.pricePoisha * i.quantity, 0);
  // While a new price check is pending, show the basket's own sum rather than an old total
  const estimate = estimated && estimated.key === basketKey(cart) ? estimated.value : null;
  const total = cart.length > 0 && estimate ? estimate.totalPoisha : subtotal;
  const activeOrders = orders.filter((o) => isOpenStatus(o.status));
  const latestActive = activeOrders[0];

  const add = useCallback(
    (item: MenuPreview) => {
      const live = menuById.get(item.id);
      if (!live || !live.isAvailable) return;
      addItem({
        menuItemId: live.id,
        name: live.name,
        pricePoisha: live.pricePoisha,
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
    if (!session || cart.length === 0 || placing) return;
    setOrderError(null);
    setOtpError(null);
    if (!session.otpVerified && otp.length !== 4) {
      setOtpError("Enter the 4-digit table code from your waiter.");
      return;
    }
    requestIdRef.current ??= newRequestId();
    setPlacing(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
          notes,
          tableOtp: session.otpVerified ? undefined : otp,
          clientRequestId: requestIdRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) return endVisit(data.error || "Your table visit has ended. Please scan the QR again.");
        if (typeof data.code === "string" && data.code.startsWith("OTP_")) {
          // The code may have changed since this phone used it: ask again
          setSession((s) => (s ? { ...s, otpVerified: false } : s));
          setOtpError(data.error || "That table code isn't right.");
        } else {
          setOrderError(data.error || `Couldn't place your order (error ${res.status}). Please try again.`);
        }
        if (res.status === 409) void fetchMenu();
        return;
      }
      sfx.coin(soundEnabled);
      requestIdRef.current = null;
      setSession((s) => (s ? { ...s, otpVerified: true } : s));
      setOtp("");
      clearCart();
      setCartOpen(false);
      router.push(`/t/${qrSlug}/order/${data.order.id}`);
    } catch {
      // Same checkout id on the next tap, so a retry can't order twice
      setOrderError("Couldn't reach the café. Check your connection and try again.");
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
          <p className="text-cream/80 text-sm leading-relaxed">{endedMessage || "This table visit has ended."}</p>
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
                  activeOrders.length > 1 ? setOrdersOpen(true) : router.push(`/t/${qrSlug}/order/${latestActive.id}`)
                }
                className="pointer-events-auto w-full rounded-2xl bg-ink text-cream p-3 shadow-[0_14px_30px_-12px_rgba(29,19,15,0.8)] border border-cream/10 text-left"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold">
                    Order #{latestActive.orderNumber}
                    {activeOrders.length > 1 && <span className="text-cream/60"> +{activeOrders.length - 1} more</span>}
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
              <BasketButton
                items={basketItems}
                totalPoisha={total}
                label={"View basket"}
                onOpen={() => setCartOpen(true)}
              />
            )}
          </AnimatePresence>
        </div>
      </div>

      <CheckoutSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={basketItems}
        totalPoisha={total}
        estimate={estimate}
        notes={notes}
        onNotes={setNotes}
        needsCode={!session?.otpVerified}
        tableNumber={table.tableNumber}
        otp={otp}
        onOtp={(v) => {
          setOtp(v);
          setOtpError(null);
        }}
        otpError={otpError}
        orderError={orderError}
        placing={placing}
        onIncrement={(id) => {
          const live = menuById.get(id);
          if (live) add(live);
        }}
        onDecrement={decrementItem}
        onPlace={() => void placeOrder()}
      />

      <MyOrdersSheet open={ordersOpen} onClose={() => setOrdersOpen(false)} orders={orders} qrSlug={qrSlug} />
    </>
  );
}

function basketKey(items: Array<{ menuItemId: string; quantity: number }>) {
  return items.map((i) => `${i.menuItemId}x${i.quantity}`).join(",");
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-svh bg-ink flex flex-col items-center justify-center p-6 text-center bg-[radial-gradient(ellipse_at_70%_40%,rgba(227,120,30,0.28),transparent_60%)]">
      {children}
    </div>
  );
}
