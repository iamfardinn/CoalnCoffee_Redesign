"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Languages, QrCode, ShoppingBag } from "lucide-react";
import { CustomerPortalClient, type MenuPreview } from "@/components/home/CustomerPortalClient";
import { Sheet } from "@/components/customer/Sheet";
import { useCartStore } from "@/store/useCartStore";
import { BasketButton, BasketList, BasketTotal } from "@/components/customer/Basket";
import { useLangToggle, useT } from "@/lib/i18n";
import { sfx } from "@/lib/sound";

export interface HomeMenuItem extends MenuPreview {
  station: string;
}

/**
 * The public homepage with a working basket. Guests can add food straight away.
 * To send it they scan the QR code on their table: that is the only way to open
 * a table, so nobody can order for a table they aren't sitting at. A phone that
 * already came from a table QR gets a button back to that table.
 */
export function HomeOrderingClient({
  restaurantName,
  tagline,
  menu,
}: {
  restaurantName: string;
  tagline: string;
  menu: HomeMenuItem[];
}) {
  const router = useRouter();
  const t = useT();
  const langToggle = useLangToggle();
  const { items: cart, soundEnabled, qrSlug: lastTable, addItem, decrementItem } = useCartStore();
  const [basketOpen, setBasketOpen] = useState(false);
  const [going, setGoing] = useState(false);

  const menuById = useMemo(() => new Map(menu.map((m) => [m.id, m])), [menu]);
  // Baskets saved before dish photos were stored get them from the menu
  const basketItems = useMemo(
    () => cart.map((ci) => (ci.imageUrl ? ci : { ...ci, imageUrl: menuById.get(ci.menuItemId)?.imageUrl })),
    [cart, menuById]
  );
  const qtyById = useMemo(() => new Map(cart.map((i) => [i.menuItemId, i.quantity])), [cart]);
  const itemCount = cart.reduce((s, i) => s + i.quantity, 0);
  const subtotal = cart.reduce((s, i) => s + i.pricePoisha * i.quantity, 0);

  const add = useCallback(
    (item: MenuPreview) => {
      const m = menuById.get(item.id);
      if (!m) return;
      addItem({
        menuItemId: m.id,
        name: m.name,
        nameBn: m.nameBn,
        pricePoisha: m.pricePoisha,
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

  const backToTable = () => {
    if (!lastTable) return;
    setGoing(true);
    setBasketOpen(false);
    router.push(`/t/${lastTable}?checkout=1`);
  };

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
            <p className="mt-4 font-display font-bold text-2xl text-cream">Opening your table…</p>
            <p className="mt-1 text-sm text-cream/60">Your basket is coming with you.</p>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={langToggle.toggle}
        className="fixed top-3 right-3 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-ink/85 text-cream text-xs font-bold backdrop-blur border border-cream/15 hover:bg-ink"
        aria-label={langToggle.lang === "en" ? "বাংলায় দেখুন" : "Show in English"}
      >
        <Languages className="w-3.5 h-3.5" />
        <span className={langToggle.lang === "en" ? "font-bangla" : ""}>{langToggle.label}</span>
      </button>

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
            {itemCount > 0 && !basketOpen && (
              <BasketButton
                items={basketItems}
                totalPoisha={subtotal}
                label={t("viewBasket")}
                onOpen={() => setBasketOpen(true)}
              />
            )}
          </AnimatePresence>
        </div>
      </div>

      <Sheet open={basketOpen} onClose={() => setBasketOpen(false)} title={t("yourBasket")} Icon={ShoppingBag}>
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
              <BasketTotal label={t("subtotal")} amountPoisha={subtotal} />
              {lastTable ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={backToTable}
                  disabled={going}
                  className="w-full py-4 rounded-full bg-ink text-cream font-condensed uppercase text-lg tracking-wide flex items-center justify-center gap-2 hover:bg-tomato transition-colors disabled:opacity-60"
                >
                  {t("backToTable")} <ArrowRight className="w-4 h-4" />
                </motion.button>
              ) : null}
              <div className="rounded-2xl bg-mustard-400/25 border border-mustard-400 px-4 py-3 flex items-start gap-3">
                <QrCode className="w-5 h-5 shrink-0 mt-0.5 text-ink" />
                <p className="text-sm text-ink leading-relaxed">
                  {t("scanToOrder")} {t("tableCodeHelp")}
                </p>
              </div>
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
