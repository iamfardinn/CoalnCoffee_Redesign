"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Armchair, ShoppingBag } from "lucide-react";
import { CustomerPortalClient, type MenuPreview } from "@/components/home/CustomerPortalClient";
import { Sheet } from "@/components/customer/TableExperienceClient";
import { useCartStore } from "@/store/useCartStore";
import { GuestDetails, GuestShell, readSavedGuest } from "@/components/customer/GuestDetails";
import { BasketButton, BasketList, BasketTotal } from "@/components/customer/Basket";
import { sfx } from "@/lib/sound";

export interface HomeMenuItem extends MenuPreview {
  station: string;
}

export interface HomeTable {
  tableNumber: string;
  qrSlug: string;
  zone: string;
  seats: number;
}

/**
 * The public homepage with a working basket. Guests can add food straight away;
 * when they check out they pick their table, which opens that table's page
 * (name + number, then the waiter's table code) with the basket carried over.
 */
export function HomeOrderingClient({
  restaurantName,
  tagline,
  menu,
  tables,
}: {
  restaurantName: string;
  tagline: string;
  menu: HomeMenuItem[];
  tables: HomeTable[];
}) {
  const router = useRouter();
  const { items: cart, soundEnabled, qrSlug: lastTable, addItem, decrementItem } = useCartStore();
  const [pickOpen, setPickOpen] = useState(false);
  const [basketOpen, setBasketOpen] = useState(false);
  const [going, setGoing] = useState<HomeTable | null>(null);
  // Name + number come first; returning guests on this phone skip straight in
  const [gate, setGate] = useState<"checking" | "details" | "ready">("checking");

  useEffect(() => {
    const t = setTimeout(() => setGate(readSavedGuest() ? "ready" : "details"), 0);
    return () => clearTimeout(t);
  }, []);

  // Warm up the table pages while the guest is choosing, so picking one opens fast
  useEffect(() => {
    if (pickOpen) for (const t of tables) router.prefetch(`/t/${t.qrSlug}`);
  }, [pickOpen, router, tables]);

  const menuById = useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  // Baskets saved before dish photos were stored get them from the menu
  const basketItems = useMemo(
    () => cart.map((ci) => (ci.imageUrl ? ci : { ...ci, imageUrl: menuById.get(ci.menuItemId)?.imageUrl })),
    [cart, menuById]
  );
  const qtyById = useMemo(() => new Map(cart.map((i) => [i.menuItemId, i.quantity])), [cart]);
  const itemCount = cart.reduce((s, i) => s + i.quantity, 0);
  const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);

  const add = useCallback(
    (item: MenuPreview) => {
      const m = menuById.get(item.id);
      if (!m) return;
      addItem({
        menuItemId: m.id,
        name: m.name,
        price: m.price,
        emoji: m.emoji,
        imageUrl: m.imageUrl,
        prepType: m.prepType,
        station: m.station,
        basePrepMinutes: m.basePrepMinutes,
      });
      sfx.pop(soundEnabled);
    },
    [addItem, menuById, soundEnabled]
  );

  const goToTable = (t: HomeTable) => {
    setGoing(t);
    setPickOpen(false);
    // Point the basket at this table without emptying it (setQrSlug clears on a table change)
    useCartStore.setState({ qrSlug: t.qrSlug });
    router.push(`/t/${t.qrSlug}?checkout=1`);
  };

  // Group tables by zone so a big floor stays easy to scan
  const zones = useMemo(() => {
    const byZone = new Map<string, HomeTable[]>();
    for (const t of tables) byZone.set(t.zone, [...(byZone.get(t.zone) ?? []), t]);
    return Array.from(byZone.entries());
  }, [tables]);

  if (gate === "checking") return <GuestShell>{null}</GuestShell>;

  if (gate === "details") {
    return (
      <GuestDetails
        restaurantName={restaurantName}
        onSubmit={async () => {
          setGate("ready");
          window.scrollTo(0, 0);
          return { ok: true };
        }}
      />
    );
  }

  return (
    <>
      <AnimatePresence>
        {going && (
          <motion.div
            key="opening"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-60 bg-ink/95 backdrop-blur flex flex-col items-center justify-center text-center p-6"
            role="status"
            aria-live="polite"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
              className="w-12 h-12 rounded-full border-4 border-mustard-400 border-t-transparent"
            />
            <p className="mt-4 font-display font-bold text-2xl text-cream">Opening table {going.tableNumber}…</p>
            <p className="mt-1 text-sm text-cream/60">Your basket is coming with you.</p>
          </motion.div>
        )}
      </AnimatePresence>

      <CustomerPortalClient
        restaurantName={restaurantName}
        tagline={tagline}
        menu={menu}
        cart={{
          qtyOf: (id) => qtyById.get(id) ?? 0,
          onAdd: add,
          onDecrement: decrementItem,
        }}
      />

      <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none">
        <div className="max-w-lg mx-auto px-4 pb-4">
          <AnimatePresence>
            {itemCount > 0 && !pickOpen && !basketOpen && (
              <BasketButton items={basketItems} total={subtotal} label="View basket" onOpen={() => setBasketOpen(true)} />
            )}
          </AnimatePresence>
        </div>
      </div>

      <Sheet open={basketOpen} onClose={() => setBasketOpen(false)} title="Your basket" Icon={ShoppingBag}>
        <div className="space-y-5">
          <BasketList
            items={basketItems}
            onIncrement={(id) => {
              const m = menuById.get(id);
              if (m) add(m);
            }}
            onDecrement={decrementItem}
          />
          {cart.length > 0 && (
            <>
              <BasketTotal label="Subtotal" amount={subtotal} />
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setBasketOpen(false);
                  setPickOpen(true);
                }}
                className="w-full py-4 rounded-full bg-ink text-cream font-condensed uppercase text-lg tracking-wide flex items-center justify-center gap-2 hover:bg-tomato transition-colors"
              >
                Choose your table <ArrowRight className="w-4 h-4" />
              </motion.button>
              <p className="text-center text-xs text-ink/55">
                Next you&apos;ll pick your table, and your waiter gives you the code to send the order.
              </p>
            </>
          )}
        </div>
      </Sheet>

      <Sheet open={pickOpen} onClose={() => setPickOpen(false)} title="Which table are you at?" Icon={Armchair}>
        <p className="text-sm text-ink/65 -mt-2 mb-4">
          Your basket comes with you. Next you&apos;ll add your name and number, and your waiter gives you the
          table code to send the order.
        </p>
        {tables.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink/60">No tables are open right now. Please ask a member of staff.</p>
        ) : (
          <div className="space-y-4">
            {zones.map(([zone, list]) => (
              <div key={zone}>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ink/50 mb-2">{zone}</p>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {list.map((t) => (
                    <button
                      key={t.qrSlug}
                      type="button"
                      disabled={going !== null}
                      onClick={() => goToTable(t)}
                      className={`rounded-2xl border-2 px-2 py-3 text-center transition-colors disabled:opacity-60 ${
                        t.qrSlug === lastTable
                          ? "border-tomato bg-tomato/10"
                          : "border-ink/10 bg-[#fffaf1] hover:border-tomato"
                      }`}
                    >
                      <span className="block font-display font-bold text-xl leading-none">{t.tableNumber}</span>
                      <span className="block mt-1 text-[10px] font-bold uppercase tracking-wider text-ink/50">
                        {t.seats} seats
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => setPickOpen(false)}
          className="mt-5 w-full py-3 rounded-full border-2 border-ink/15 text-ink/70 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 hover:border-ink/40"
        >
          Keep browsing <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </Sheet>
    </>
  );
}
