"use client";

import { memo, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, MotionConfig, motion, type Variants } from "framer-motion";
import { Minus, Plus } from "lucide-react";
import type { MenuCartControls, MenuPreview } from "./CustomerPortalClient";
import { flyToBasket } from "@/lib/flyToBasket";
import { formatTaka } from "@/lib/money";

/**
 * The menu as a product grid, in the style of a modern shop's "new arrivals"
 * section: a scrolling strip, a big condensed headline with filters beside it,
 * then every dish laid out on the cream page. Dishes drift up into focus one
 * after another as they scroll in, a round + appears on the dish you point at,
 * and pressing it sends a copy of the dish flying into the basket.
 */

const STRIP = [
  "Made to order",
  "No queue, no waving",
  "Live kitchen ETA",
  "Cooked the moment you order",
  "Play while you wait",
  "Sauces made in-house",
];

const ALL = "All";

/** Each dish rises out of a blur; cards in the same row follow each other left to right. */
const card: Variants = {
  hidden: { opacity: 0, y: 40, filter: "blur(12px)" },
  show: (col: number) => ({
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.75, ease: [0.22, 1, 0.36, 1], delay: col * 0.09 },
    // Drop the filter once it's in focus, so finished cards aren't kept as costly filter layers
    transitionEnd: { filter: "none" },
  }),
  exit: { opacity: 0, y: -12, filter: "blur(8px)", transition: { duration: 0.25 } },
};

function stockLine(item: MenuPreview) {
  if (item.isAvailable === false) return "Sold out today";
  if (typeof item.stockQuantity === "number") return `${item.stockQuantity} left in stock`;
  return item.prepType === "PRE_COOKED" ? "Ready in minutes" : `~${item.basePrepMinutes} min · made fresh`;
}

/**
 * Memoised, and given its own quantity rather than the whole basket: tapping + on one
 * dish then re-draws that one card instead of every card on the menu.
 */
const ProductCard = memo(function ProductCard({
  item,
  col,
  qty,
  onAdd,
  onDecrement,
}: {
  item: MenuPreview;
  col: number;
  qty: number;
  /** Missing when the menu is view-only */
  onAdd?: MenuCartControls["onAdd"];
  onDecrement?: MenuCartControls["onDecrement"];
}) {
  const artRef = useRef<HTMLDivElement>(null);
  const soldOut = item.isAvailable === false;
  const atLimit = typeof item.stockQuantity === "number" && qty >= item.stockQuantity;
  const cart = onAdd && onDecrement ? { onAdd, onDecrement } : undefined;

  const add = () => {
    if (!cart || soldOut || atLimit) return;
    flyToBasket(artRef.current, item);
    cart.onAdd(item);
  };

  return (
    <motion.article
      layout
      custom={col}
      variants={card}
      initial="hidden"
      whileInView="show"
      exit="exit"
      viewport={{ once: true, amount: 0.2 }}
      className="group relative"
    >
      {/* Dish photo, sitting on the page like a product shot */}
      <div
        ref={artRef}
        className={`relative aspect-[4/5] rounded-[26px] overflow-hidden bg-[#eee2cc] shadow-[0_24px_40px_-28px_rgba(29,19,15,0.55)] ${
          soldOut ? "grayscale opacity-60" : ""
        }`}
      >
        {item.imageUrl ? (
          <Image
            src={item.imageUrl}
            alt={item.name}
            fill
            sizes="(min-width: 1024px) 270px, (min-width: 768px) 32vw, 50vw"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.07]"
          />
        ) : (
          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center text-7xl transition-transform duration-700 ease-out group-hover:scale-110"
          >
            {item.emoji}
          </span>
        )}
        {soldOut && (
          <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-ink text-cream text-[10px] font-bold uppercase tracking-wider">
            Sold out
          </span>
        )}
      </div>

      {/* Round + in the corner: shows on the dish you point at (always shown on touch screens) */}
      {cart && !soldOut && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <AnimatePresence>
            {qty > 0 && (
              <motion.div
                key="qty"
                initial={{ opacity: 0, x: 12, scale: 0.8 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 12, scale: 0.8 }}
                className="flex items-center gap-1 rounded-full bg-cream/95 backdrop-blur pl-1 pr-2 py-1 shadow-md"
              >
                <button
                  type="button"
                  onClick={() => cart.onDecrement(item.id)}
                  aria-label={`One less ${item.name}`}
                  className="w-7 h-7 rounded-full bg-ink/10 text-ink flex items-center justify-center hover:bg-ink/20"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="min-w-4 text-center font-mono-num font-bold text-sm text-ink" aria-live="polite">
                  {qty}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
          <motion.button
            type="button"
            whileTap={{ scale: 0.82 }}
            onClick={add}
            disabled={atLimit}
            aria-label={qty > 0 ? `One more ${item.name}` : `Add ${item.name} to basket`}
            className={`w-11 h-11 rounded-full bg-ink text-cream shadow-[0_10px_22px_-8px_rgba(29,19,15,0.8)] flex items-center justify-center transition-[opacity,transform,background-color] duration-300 hover:bg-tomato disabled:opacity-40 ${
              qty > 0
                ? ""
                : "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:scale-75 group-hover:opacity-100 group-hover:scale-100 focus-visible:opacity-100 focus-visible:scale-100"
            }`}
          >
            <Plus className="w-5 h-5" />
          </motion.button>
        </div>
      )}

      <div className="mt-4 space-y-1">
        <h3 className="text-ink leading-tight font-condensed uppercase text-lg sm:text-xl tracking-wide">{item.name}</h3>
        <p className="font-mono-num font-bold text-sm text-ink">{formatTaka(item.pricePoisha)}</p>
        <p className="font-mono-num text-[11px] text-ink/55">{stockLine(item)}</p>
      </div>
    </motion.article>
  );
});

export function MenuGrid({ menu, cart }: { menu: MenuPreview[]; cart?: MenuCartControls }) {
  const categories = useMemo(() => [ALL, ...Array.from(new Set(menu.map((m) => m.category)))], [menu]);
  const [picked, setPicked] = useState(ALL);
  const active = categories.includes(picked) ? picked : ALL;
  const items = active === ALL ? menu : menu.filter((m) => m.category === active);

  return (
    <MotionConfig reducedMotion="user">
      <section id="menu" className="snap-start-lg scroll-mt-16 bg-cream text-ink">
        {/* Scrolling strip */}
        <div className="bg-ink text-cream/80 overflow-hidden py-2.5" aria-hidden>
          <div className="marquee-track flex w-max gap-12 font-mono-num text-[11px] uppercase tracking-[0.2em]">
            {[...STRIP, ...STRIP].map((w, i) => (
              <span key={i} className="flex items-center gap-12">
                {w} <span className="text-mustard-400">✦</span>
              </span>
            ))}
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 md:py-20">
          {/* Headline + filters */}
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            >
              <h2 className="font-condensed uppercase text-5xl sm:text-6xl lg:text-7xl leading-[0.95] tracking-tight text-ink">
                Discover what&apos;s
                <br />
                cooking today
              </h2>
              <p className="mt-3 text-sm text-ink/60 max-w-sm">
                {cart
                  ? "Tap + on anything you fancy. Your basket waits at the bottom of the screen."
                  : "Everything here is available now. Ordering opens when you scan the QR on your table."}
              </p>
            </motion.div>

            {categories.length > 2 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 -mx-5 px-5 sm:mx-0 sm:px-0 sm:flex-wrap lg:justify-end lg:max-w-md">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setPicked(c)}
                    aria-pressed={c === active}
                    className={`relative shrink-0 px-4 py-2 rounded-lg border-2 border-ink text-[11px] font-bold uppercase tracking-[0.15em] transition-colors ${
                      c === active ? "text-cream" : "text-ink hover:bg-ink/5"
                    }`}
                  >
                    {c === active && (
                      <motion.span
                        layoutId="menu-filter"
                        className="absolute inset-0 rounded-[6px] bg-ink"
                        transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      />
                    )}
                    <span className="relative">{c}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Dishes */}
          {menu.length === 0 ? (
            <p className="text-sm text-ink/60 py-16 text-center">The menu is being updated. Check back shortly.</p>
          ) : (
            <motion.div layout className="mt-10 md:mt-14 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-10">
              <AnimatePresence mode="popLayout">
                {items.map((item, i) => (
                  <ProductCard
                    key={item.id}
                    item={item}
                    col={i % 4}
                    qty={cart?.qtyOf(item.id) ?? 0}
                    onAdd={cart?.onAdd}
                    onDecrement={cart?.onDecrement}
                  />
                ))}
              </AnimatePresence>
            </motion.div>
          )}
        </div>
      </section>
    </MotionConfig>
  );
}
