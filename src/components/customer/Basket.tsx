"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Minus, Plus, ShoppingBag } from "lucide-react";
import type { CartItem } from "@/store/useCartStore";
import { formatTaka } from "@/lib/money";
import { dishName, useLang } from "@/lib/i18n";
import { BASKET_LANDED_EVENT, pendingFlights } from "@/lib/flyToBasket";

/**
 * The basket, in the same style as the menu's product grid:
 *  - BasketButton: the dark bar pinned to the bottom of the screen. Dishes added
 *    from the menu fly into its bag, and the count only ticks up as each one lands.
 *  - BasketList: the dishes in the basket, with photos and +/- controls.
 */

function Thumb({ item, size }: { item: Pick<CartItem, "name" | "emoji" | "imageUrl">; size: number }) {
  return (
    <span
      className="relative shrink-0 overflow-hidden rounded-full bg-ink-soft flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      {item.imageUrl ? (
        <Image src={item.imageUrl} alt="" fill sizes={`${size}px`} className="object-cover" />
      ) : (
        <span aria-hidden style={{ fontSize: size * 0.5 }}>
          {item.emoji}
        </span>
      )}
    </span>
  );
}

/**
 * The count shown on the bag. Going down shows at once; going up waits for the
 * flying dish to land (with a safety timer in case a flight never reports back).
 */
function useLandedCount(count: number) {
  const [landed, setLanded] = useState(() => Math.max(0, count - pendingFlights()));

  useEffect(() => {
    const onLand = () => setLanded((n) => n + 1);
    window.addEventListener(BASKET_LANDED_EVENT, onLand);
    return () => window.removeEventListener(BASKET_LANDED_EVENT, onLand);
  }, []);

  useEffect(() => {
    // Catch up (or come down) to the real count once nothing is flying
    const t = window.setTimeout(() => setLanded(count), landed > count ? 0 : 1100);
    return () => window.clearTimeout(t);
  }, [count, landed]);

  return Math.min(landed, count);
}

export function BasketButton({
  items,
  totalPoisha,
  label,
  onOpen,
}: {
  items: CartItem[];
  /** Basket total in poisha */
  totalPoisha: number;
  label: string;
  onOpen: () => void;
}) {
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const shown = useLandedCount(count);
  // Newest dishes first in the little photo stack
  const recent = [...items].reverse().slice(0, 3);

  return (
    <motion.button
      key="basket"
      type="button"
      initial={{ y: 90, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 90, opacity: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      whileTap={{ scale: 0.98 }}
      onClick={onOpen}
      aria-label={`${label}: ${count} item${count === 1 ? "" : "s"}, ${formatTaka(totalPoisha)}`}
      className="pointer-events-auto w-full h-16 rounded-[22px] bg-ink text-cream pl-3 pr-2 flex items-center gap-3 border border-cream/10 shadow-[0_20px_44px_-16px_rgba(29,19,15,0.95)]"
    >
      {/* Photos of what's inside */}
      <span className="flex -space-x-3 shrink-0" aria-hidden>
        <AnimatePresence initial={false}>
          {recent.map((it) => (
            <motion.span
              key={it.menuItemId}
              layout
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              className="rounded-full ring-2 ring-ink"
            >
              <Thumb item={it} size={36} />
            </motion.span>
          ))}
        </AnimatePresence>
      </span>

      <span className="flex-1 min-w-0 text-left">
        <span className="block font-condensed uppercase text-lg leading-none tracking-wide">{label}</span>
        <span className="block mt-1 font-mono-num text-[11px] text-cream/60">
          {count} item{count === 1 ? "" : "s"} · <span className="text-mustard-400 font-bold">{formatTaka(totalPoisha)}</span>
        </span>
      </span>

      {/* The bag the dishes fly into */}
      <span
        data-basket-target
        className="relative shrink-0 w-12 h-12 rounded-2xl bg-mustard-400 text-ink flex items-center justify-center"
      >
        <ShoppingBag className="w-5 h-5" />
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={shown}
            initial={{ scale: 0.2, y: -6, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ type: "spring", stiffness: 520, damping: 18 }}
            className="absolute -top-2 -right-2 min-w-6 h-6 px-1.5 rounded-full bg-tomato text-cream font-mono-num font-bold text-xs flex items-center justify-center ring-2 ring-ink"
          >
            {shown}
          </motion.span>
        </AnimatePresence>
      </span>
      <ArrowRight className="w-4 h-4 text-cream/50 shrink-0 -ml-1" aria-hidden />
    </motion.button>
  );
}

export function BasketList({
  items,
  onIncrement,
  onDecrement,
}: {
  items: CartItem[];
  onIncrement: (menuItemId: string) => void;
  onDecrement: (menuItemId: string) => void;
}) {
  const lang = useLang();
  if (items.length === 0) {
    return (
      <div className="py-10 text-center space-y-2">
        <ShoppingBag className="w-8 h-8 mx-auto text-ink/30" />
        <p className="font-condensed uppercase text-xl text-ink/70">Your basket is empty</p>
        <p className="text-sm text-ink/55">Tap + on anything in the menu to add it.</p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-ink/10 -mx-1">
      <AnimatePresence initial={false}>
        {items.map((ci) => (
          <motion.li
            key={ci.menuItemId}
            layout
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 60, transition: { duration: 0.25 } }}
            className="flex items-center gap-3 px-1 py-3"
          >
            <span className="relative w-16 h-16 shrink-0 rounded-2xl overflow-hidden bg-[#eee2cc] flex items-center justify-center">
              {ci.imageUrl ? (
                <Image src={ci.imageUrl} alt="" fill sizes="64px" className="object-cover" />
              ) : (
                <span className="text-3xl" aria-hidden>
                  {ci.emoji}
                </span>
              )}
            </span>

            <span className="flex-1 min-w-0">
              <span className="block font-condensed uppercase text-base leading-tight tracking-wide text-ink line-clamp-2">
                {dishName(ci, lang)}
              </span>
              <span className="block font-mono-num text-[11px] text-ink/55">{formatTaka(ci.pricePoisha)} each</span>
              <span className="block font-mono-num font-bold text-sm text-ink mt-0.5">
                {formatTaka(ci.pricePoisha * ci.quantity)}
              </span>
            </span>

            <span className="flex items-center gap-1 rounded-full bg-ink/[0.06] p-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.85 }}
                onClick={() => onDecrement(ci.menuItemId)}
                aria-label={ci.quantity === 1 ? `Remove ${ci.name}` : `One less ${ci.name}`}
                className="w-8 h-8 rounded-full bg-cream text-ink flex items-center justify-center shadow-sm hover:bg-white"
              >
                <Minus className="w-3.5 h-3.5" />
              </motion.button>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={ci.quantity}
                  initial={{ y: -10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 10, opacity: 0 }}
                  className="w-6 text-center font-mono-num font-bold text-sm text-ink"
                  aria-live="polite"
                >
                  {ci.quantity}
                </motion.span>
              </AnimatePresence>
              <motion.button
                type="button"
                whileTap={{ scale: 0.85 }}
                onClick={() => onIncrement(ci.menuItemId)}
                aria-label={`One more ${ci.name}`}
                className="w-8 h-8 rounded-full bg-ink text-cream flex items-center justify-center hover:bg-tomato transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </motion.button>
            </span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

/** Subtotal row under the basket list. */
export function BasketTotal({ label = "Total", amountPoisha }: { label?: string; amountPoisha: number }) {
  return (
    <div className="flex items-end justify-between border-t-2 border-ink pt-3">
      <span className="font-mono-num text-[11px] uppercase tracking-[0.2em] text-ink/60">{label}</span>
      <span className="font-condensed text-3xl leading-none text-ink">{formatTaka(amountPoisha)}</span>
    </div>
  );
}
