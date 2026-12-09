"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "framer-motion";
import { ChevronLeft, ChevronRight, Clock, Minus, Plus } from "lucide-react";
import type { MenuCartControls, MenuPreview } from "./CustomerPortalClient";
import { flyToBasket } from "@/lib/flyToBasket";
import { formatTaka } from "@/lib/money";

/**
 * The featured-dish showcase at the top of the menu: a giant category word behind,
 * the dish photo in front, name / price / Add on one side, arrows and thumbnails to
 * flip through the category. It follows the menu's category tabs.
 */

const AUTOPLAY_MS = 6000;

/** "Grill & Mains" -> "MAINS", "Craft Drinks" -> "DRINKS": one big word for the backdrop */
function bigWord(category: string) {
  const words = category.replace(/&/g, " ").split(/\s+/).filter(Boolean);
  return (words[words.length - 1] ?? category).toUpperCase();
}

function DishArt({ item, size, emojiClass = "text-[7rem]" }: { item: MenuPreview; size: string; emojiClass?: string }) {
  return item.imageUrl ? (
    <Image src={item.imageUrl} alt={item.name} fill sizes={size} className="object-cover" />
  ) : (
    <span className={`absolute inset-0 flex items-center justify-center bg-ink-soft ${emojiClass}`} aria-hidden>
      {item.emoji}
    </span>
  );
}

function AddControl({
  item,
  cart,
  artRef,
}: {
  item: MenuPreview;
  cart: MenuCartControls;
  /** The big dish photo: the "fly to basket" copy lifts off from here */
  artRef: RefObject<HTMLDivElement | null>;
}) {
  const soldOut = item.isAvailable === false;
  const qty = cart.qtyOf(item.id);
  const atStockLimit = typeof item.stockQuantity === "number" && qty >= item.stockQuantity;

  const add = (button: HTMLElement) => {
    // Lift off from the dish photo when it's on screen, otherwise from the button pressed
    const art = artRef.current;
    const r = art?.getBoundingClientRect();
    const artVisible = r && r.top + r.height * 0.4 > 0 && r.bottom - r.height * 0.4 < window.innerHeight;
    flyToBasket(artVisible ? art : button, item);
    cart.onAdd(item);
  };

  if (soldOut) {
    return (
      <span className="inline-flex px-5 py-3 rounded-full border border-cream/20 text-xs font-bold uppercase tracking-wider text-cream/50">
        Sold out
      </span>
    );
  }
  if (qty === 0) {
    return (
      <motion.button
        type="button"
        whileTap={{ scale: 0.94 }}
        whileHover={{ y: -2 }}
        onClick={(e) => add(e.currentTarget)}
        className="inline-flex items-center gap-3 pl-6 pr-2 py-2 rounded-full bg-mustard-400 text-ink text-sm font-bold uppercase tracking-wider shadow-[0_12px_28px_-12px_rgba(244,178,35,0.9)] hover:bg-mustard-300 transition-colors"
      >
        Add to bag
        <span className="w-8 h-8 rounded-full bg-ink text-mustard-400 flex items-center justify-center">
          <Plus className="w-4 h-4" />
        </span>
      </motion.button>
    );
  }
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-cream/10 p-1.5">
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        onClick={() => cart.onDecrement(item.id)}
        aria-label={`One less ${item.name}`}
        className="w-9 h-9 rounded-full bg-cream/15 text-cream flex items-center justify-center"
      >
        <Minus className="w-4 h-4" />
      </motion.button>
      <span className="w-8 text-center font-bold text-lg text-mustard-400" aria-live="polite">
        {qty}
      </span>
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        disabled={atStockLimit}
        onClick={(e) => add(e.currentTarget)}
        aria-label={`One more ${item.name}`}
        className="w-9 h-9 rounded-full bg-mustard-400 text-ink flex items-center justify-center disabled:opacity-40"
      >
        <Plus className="w-4 h-4" />
      </motion.button>
    </div>
  );
}

export function MenuSpotlight({
  category,
  items,
  cart,
}: {
  category: string;
  items: MenuPreview[];
  cart?: MenuCartControls;
}) {
  const reduce = useReducedMotion() ?? false;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const artRef = useRef<HTMLDivElement | null>(null);
  const count = items.length;
  const current = count ? items[((index % count) + count) % count] : undefined;

  const go = (next: number) => {
    setDirection(next > index ? 1 : -1);
    setIndex(next);
  };
  const step = (by: 1 | -1) => {
    setDirection(by);
    setIndex((i) => i + by);
  };

  // Flip to the next dish on its own until the guest takes over
  useEffect(() => {
    if (reduce || paused || count < 2) return;
    const timer = window.setTimeout(() => {
      setDirection(1);
      setIndex((i) => i + 1);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [index, paused, reduce, count]);

  if (!current) return null;
  const active = ((index % count) + count) % count;

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) < 60) return;
    setPaused(true);
    step(info.offset.x < 0 ? 1 : -1);
  };

  return (
    <div
      className="relative overflow-hidden rounded-[32px] bg-[#140d0a] border border-cream/10"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label={`${category} highlights`}
    >
      {/* Warm spotlight from above, like a pass light over the dish */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(244,178,35,0.22),transparent_60%)]" />

      {/* The giant category word, sitting behind the dish */}
      <AnimatePresence mode="wait">
        <motion.p
          key={category}
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          aria-hidden
          // Phones: shrink long words (DESSERTS) so they still fit edge to edge
          style={{ "--word-size": `${Math.min(22, 118 / bigWord(category).length)}vw` } as React.CSSProperties}
          className="pointer-events-none absolute inset-x-0 top-6 md:top-8 text-center font-display font-black uppercase leading-none tracking-tight text-cream/90 text-[length:var(--word-size)] md:text-[9.5rem] lg:text-[11.5rem] select-none whitespace-nowrap"
        >
          {bigWord(category)}
        </motion.p>
      </AnimatePresence>

      <div className="relative grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center md:items-end gap-6 md:gap-4 px-5 pt-[18vw] md:pt-24 pb-8 md:pb-10 md:px-10">
        {/* Dish photo: centre stage, overlapping the big word */}
        <div
          ref={artRef}
          className="relative mx-auto md:order-2 w-[68vw] max-w-[300px] md:w-[340px] md:max-w-none lg:w-[380px] aspect-square"
        >
          <div className="absolute inset-x-6 -bottom-4 h-10 rounded-[50%] bg-black/70 blur-xl" aria-hidden />
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            <motion.div
              key={current.id}
              custom={direction}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: direction * 120, rotate: direction * 25, scale: 0.85 }}
              animate={{ opacity: 1, x: 0, rotate: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: direction * -120, rotate: direction * -25, scale: 0.85 }}
              transition={{ type: "spring", stiffness: 160, damping: 22 }}
              drag={count > 1 ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.35}
              onDragEnd={onDragEnd}
              className="absolute inset-0 rounded-full overflow-hidden border-[6px] border-ink-soft shadow-[0_30px_60px_-20px_rgba(0,0,0,0.9)] cursor-grab active:cursor-grabbing touch-pan-y"
            >
              <DishArt item={current} size="(min-width: 1024px) 380px, (min-width: 768px) 340px, 68vw" />
            </motion.div>
          </AnimatePresence>
          <span className="absolute -top-2 -right-2 md:top-2 md:-right-6 z-10 w-20 h-20 rounded-full bg-tomato text-cream flex flex-col items-center justify-center rotate-12 shadow-lg">
            <span className="font-display text-lg leading-none">{formatTaka(current.pricePoisha)}</span>
          </span>
        </div>

        {/* Name, details and Add */}
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
            className="relative md:order-1 text-center md:text-left space-y-3"
          >
            <h3 className="font-display font-bold uppercase text-3xl md:text-4xl leading-[1.02] text-cream">
              {current.name}
            </h3>
            {current.description && (
              <p className="text-sm text-cream/65 leading-relaxed max-w-xs mx-auto md:mx-0 line-clamp-3">
                {current.description}
              </p>
            )}
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-mustard-300">
              <Clock className="w-3.5 h-3.5" />
              {current.prepType === "PRE_COOKED" ? "Quick serve" : `~${current.basePrepMinutes} min · made fresh`}
            </p>
            {cart && (
              <div className="pt-2 flex justify-center md:justify-start">
                <AddControl item={current} cart={cart} artRef={artRef} />
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Arrows + thumbnails of the rest of the category */}
        {count > 1 && (
          <div className="relative md:order-3 flex md:justify-end items-center gap-3 min-w-0">
            <div className="flex md:flex-col gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPaused(true);
                  step(-1);
                }}
                aria-label="Previous dish"
                className="w-10 h-10 rounded-full border border-cream/25 text-cream flex items-center justify-center hover:bg-mustard-400 hover:text-ink hover:border-mustard-400 transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(true);
                  step(1);
                }}
                aria-label="Next dish"
                className="w-10 h-10 rounded-full border border-cream/25 text-cream flex items-center justify-center hover:bg-mustard-400 hover:text-ink hover:border-mustard-400 transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
            <div className="flex gap-2 overflow-x-auto no-scrollbar py-1 px-1 min-w-0">
              {items.map((it, i) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setPaused(true);
                    go(i + index - active);
                  }}
                  aria-label={`Show ${it.name}`}
                  aria-current={i === active}
                  className={`relative shrink-0 w-16 h-16 md:w-[4.5rem] md:h-[4.5rem] rounded-2xl overflow-hidden transition-all ${
                    i === active
                      ? "ring-2 ring-mustard-400 ring-offset-2 ring-offset-[#140d0a]"
                      : "opacity-50 hover:opacity-90"
                  }`}
                >
                  <DishArt item={it} size="72px" emojiClass="text-3xl" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Dots */}
      {count > 1 && (
        <div className="relative flex justify-center gap-2 pb-6">
          {items.map((it, i) => (
            <span
              key={it.id}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === active ? "w-6 bg-mustard-400" : "w-1.5 bg-cream/30"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
