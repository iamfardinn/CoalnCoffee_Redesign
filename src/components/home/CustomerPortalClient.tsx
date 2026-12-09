"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { motion, type Variants } from "framer-motion";
import {
  ArrowRight,
  Flame,
  Gamepad2,
  KeyRound,
  QrCode,
  Receipt,
  Timer,
  Utensils,
} from "lucide-react";
import { Wordmark } from "@/components/brand/Brand";
import { SplitReveal } from "@/components/ui/text-effects";
import { ArcadeShowcase } from "./ArcadeShowcase";
import { MenuGrid } from "./MenuGrid";

export interface MenuPreview {
  id: string;
  name: string;
  /** Bangla name, shown when the guest picks বাংলা */
  nameBn?: string | null;
  description: string | null;
  category: string;
  pricePoisha: number;
  /** Dish photo for the menu spotlight; the emoji stands in when there is none */
  imageUrl?: string | null;
  emoji: string;
  prepType: string;
  basePrepMinutes: number;
  /** Live stock (table mode); items without it are treated as available */
  isAvailable?: boolean;
  stockQuantity?: number | null;
}

/** Present when the page is opened from a table QR: the menu becomes orderable. */
export interface TableOrdering {
  tableNumber: string;
  guestName: string;
  qtyOf: (menuItemId: string) => number;
  onAdd: (item: MenuPreview) => void;
  onDecrement: (menuItemId: string) => void;
  orderCount: number;
  onOpenOrders: () => void;
}

/** Basket controls for the menu cards; table mode passes them through `ordering`. */
export type MenuCartControls = Pick<TableOrdering, "qtyOf" | "onAdd" | "onDecrement">;

/**
 * Demo food photography (Unsplash). Swap these for the café's own photos:
 * drop them in /public/food/ and change the src to "/food/<file>.jpg".
 */
const PHOTOS = {
  burger: "https://images.unsplash.com/photo-1550547660-d9450f859349?w=1000&q=80&auto=format&fit=crop",

};

const STEPS = [
  { Icon: QrCode, title: "Scan your table", body: "Every table has its own QR. Scan it, tell us your name and number, and the menu opens." },
  { Icon: KeyRound, title: "Order with your table code", body: "Pick your food, then enter the 4-digit code your waiter gives you. That books your table." },
  { Icon: Timer, title: "Watch it move", body: "See every step live: waiter confirms, kitchen cooks, waiter serves." },
  { Icon: Gamepad2, title: "Play while you wait", body: "Snake, Brick Breaker or Space Invaders. Your phone chimes when food's ready." },
];

/** Fixed spark positions (not random, so server and browser render the same) */
const EMBERS = [
  { left: "8%", size: 4, time: "11s", delay: "0s", drift: "40px" },
  { left: "17%", size: 3, time: "9s", delay: "3.5s", drift: "-25px" },
  { left: "29%", size: 5, time: "13s", delay: "1.2s", drift: "30px" },
  { left: "41%", size: 3, time: "10s", delay: "6s", drift: "-35px" },
  { left: "52%", size: 4, time: "12s", delay: "2.4s", drift: "20px" },
  { left: "61%", size: 6, time: "14s", delay: "4.8s", drift: "-20px" },
  { left: "70%", size: 3, time: "9.5s", delay: "0.8s", drift: "45px" },
  { left: "79%", size: 4, time: "11.5s", delay: "5.5s", drift: "-30px" },
  { left: "88%", size: 5, time: "12.5s", delay: "2s", drift: "25px" },
  { left: "95%", size: 3, time: "10.5s", delay: "7s", drift: "-40px" },
];

const MARQUEE = ["Fresh hot", "Made to order", "No queue", "Scan & eat", "Live kitchen ETA", "Retro arcade"];

const rise: Variants = {
  hidden: { opacity: 0, y: 28 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } },
};
const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.12 } } };

/**
 * A silent, looping food clip; stays on a still frame for reduced-motion users.
 * `lazy` clips further down the page only download once they're near the screen
 * and pause while scrolled away, which saves data and battery on phones.
 * `media` (a CSS media query) keeps a clip off screens that don't match: it is
 * never downloaded there, e.g. the big-screen hero backdrop on phones.
 */
function LoopVideo({
  src,
  lazy = false,
  media,
  id,
  className = "absolute inset-0 w-full h-full object-cover",
}: {
  src: string;
  lazy?: boolean;
  media?: string;
  /** Lets other pieces (the hero backdrop) read frames from this clip */
  id?: string;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(!lazy);
  // Start "not allowed" when gated, so phones never request the file during hydration
  const [allowed, setAllowed] = useState(!media);
  const active = near && allowed;

  useEffect(() => {
    if (!media) return;
    const query = window.matchMedia(media);
    const update = () => setAllowed(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [media]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let onScreen = !lazy;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      if (reduce.matches || !onScreen || document.hidden || !video.currentSrc) video.pause();
      else void video.play().catch(() => {});
    };

    let observer: IntersectionObserver | undefined;
    if (lazy) {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) setNear(true);
          onScreen = entry.intersectionRatio > 0;
          apply();
        },
        { rootMargin: "300px 0px", threshold: [0, 0.01] }
      );
      observer.observe(video);
    }

    apply();
    // A lazy clip gets its src later; start it once it has data
    video.addEventListener("canplay", apply);
    reduce.addEventListener("change", apply);
    // Browsers pause background-tab video; pick up again when the guest comes back
    document.addEventListener("visibilitychange", apply);
    return () => {
      observer?.disconnect();
      video.removeEventListener("canplay", apply);
      reduce.removeEventListener("change", apply);
      document.removeEventListener("visibilitychange", apply);
    };
  }, [lazy]);

  // When a clip's src arrives after mount (lazy or media-gated), fetch it now
  const deferred = lazy || Boolean(media);
  useEffect(() => {
    if (!deferred) return;
    if (active) ref.current?.load();
    else ref.current?.pause(); // e.g. the window was made narrower
  }, [deferred, active]);

  return (
    <video
      ref={ref}
      id={id}
      src={active ? src : undefined}
      autoPlay={!deferred}
      muted
      loop
      playsInline
      preload={active ? "auto" : "none"}
      aria-hidden
      className={className}
    />
  );
}

function PillLink({
  href,
  children,
  tone = "red",
}: {
  href: string;
  children: React.ReactNode;
  tone?: "red" | "outline";
}) {
  const tones = {
    red: "bg-tomato text-cream hover:bg-tomato-dark shadow-[0_10px_24px_-10px_rgba(214,47,36,0.7)]",
    outline: "border-2 border-mustard-400 text-mustard-400 hover:bg-mustard-400 hover:text-ink",
  } as const;
  return (
    <motion.span whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} className="inline-block">
      <a
        href={href}
        className={`inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-bold uppercase tracking-wider transition-colors ${tones[tone]}`}
      >
        {children}
      </a>
    </motion.span>
  );
}

export function CustomerPortalClient({
  restaurantName,
  tagline,
  menu,
  ordering,
  cart: browseCart,
}: {
  restaurantName: string;
  tagline: string;
  menu: MenuPreview[];
  ordering?: TableOrdering;
  /** Homepage basket: guests can fill it before choosing their table */
  cart?: MenuCartControls;
}) {
  const cart: MenuCartControls | undefined = ordering ?? browseCart;

  return (
    <div className={`w-full bg-cream text-ink ${cart ? "pb-28" : ""}`}>
      {/* ── Header ─────────────────────────────────────────── */}
      {/* Solid (no backdrop blur): a blur here re-blurs the hero video under it every frame */}
      <header className="sticky top-0 z-40 bg-ink/[0.97] border-b border-cream/5">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Wordmark name={restaurantName} className="text-cream!" ampClassName="text-mustard-400" />
          <nav className="hidden md:flex items-center gap-8 text-xs font-bold uppercase tracking-[0.18em] text-cream/75">
            <a href="#menu" className="hover:text-mustard-400 transition-colors">Menu</a>
            <a href="#how" className="hover:text-mustard-400 transition-colors">How it works</a>
          </nav>
          <div className="flex items-center gap-2">
            {ordering ? (
              <>
                <span className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-tomato text-cream text-xs font-bold uppercase tracking-wider">
                  Table {ordering.tableNumber}
                </span>
                <button
                  type="button"
                  onClick={ordering.onOpenOrders}
                  className="relative inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-mustard-400/70 text-mustard-400 text-xs font-bold uppercase tracking-wider hover:bg-mustard-400 hover:text-ink transition-colors"
                >
                  <Receipt className="w-3.5 h-3.5" /> My orders
                  {ordering.orderCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-tomato text-cream text-[10px] flex items-center justify-center">
                      {ordering.orderCount}
                    </span>
                  )}
                </button>
              </>
            ) : (
              <a
                href="#menu"
                className="hidden sm:inline-flex px-4 py-2 rounded-full border border-mustard-400/70 text-mustard-400 text-xs font-bold uppercase tracking-wider hover:bg-mustard-400 hover:text-ink transition-colors"
              >
                See menu
              </a>
            )}
            <a
              href="#menu"
              className="hidden sm:inline-flex px-4 py-2 rounded-full bg-mustard-400 text-ink text-xs font-bold uppercase tracking-wider hover:bg-mustard-300 transition-colors"
            >
              Order now
            </a>
          </div>
        </div>
      </header>

      {/* ── Hero ───────────────────────────────────────────── */}
      {/* The café's own portrait dessert reel (public/hero/dessert.mp4).
          Phones: it fills the hero behind the words, dimmed.
          md and up: a split layout. Headline on the left, the reel on the right as a tall
          card shown whole, so a portrait clip is never stretched across a wide screen.
          Each copy is gated to its screen size, so only one ever downloads and plays. */}
      <section className="relative overflow-hidden bg-ink min-h-[85svh] md:min-h-[86vh] flex items-center">
        {/* Warm light behind the reel (also shows while it loads) */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_100%,rgba(214,47,36,0.22),transparent_55%),radial-gradient(ellipse_at_75%_45%,rgba(227,120,30,0.32),transparent_50%)]" />

        {/* Phones: full-bleed reel behind the words */}
        <div aria-hidden className="absolute inset-0 md:hidden">
          <LoopVideo src="/hero/dessert.mp4" media="(max-width: 767px)" />
          <div className="absolute inset-0 bg-ink/60" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-ink/90 to-transparent" />
        </div>

        {/* md and up: sparks drifting up across the hero */}
        <div aria-hidden className="absolute inset-0 hidden md:block pointer-events-none">
          {EMBERS.map((e, i) => (
            <span
              key={i}
              className="ember"
              style={
                {
                  left: e.left,
                  width: e.size,
                  height: e.size,
                  "--ember-time": e.time,
                  "--ember-delay": e.delay,
                  "--ember-drift": e.drift,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
        {/* Plain see-through grain: a blend mode here would re-blend the hero every video frame */}
        <div aria-hidden className="absolute inset-0 film-grain mix-blend-normal! opacity-[0.05] pointer-events-none" />

        <div className="relative z-10 max-w-6xl w-full mx-auto px-5 sm:px-8 py-20 md:py-16 grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] gap-12 lg:gap-16 items-center">
          <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
            <motion.p
              variants={rise}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-mustard-400/40 text-[11px] font-bold uppercase tracking-[0.25em] text-mustard-400"
            >
              <Flame className="w-3.5 h-3.5" />
              {ordering ? `Welcome, ${ordering.guestName} · Table ${ordering.tableNumber}` : tagline}
            </motion.p>

            <SplitReveal
              as="h1"
              trigger="mount"
              delay={0.15}
              className="font-display text-cream text-[3.6rem] sm:text-7xl md:text-[4.5rem] lg:text-[5.75rem] xl:text-[6.5rem] leading-[0.92] drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)]"
              lines={[
                ["Fresh hot ", { text: "&", className: "text-mustard-400" }],
                ["made to ", { text: "love.", scribble: "text-tomato" }],
              ]}
            />
            <motion.p variants={rise} className="text-cream/75 max-w-md leading-relaxed text-[15px]">
              {ordering
                ? "Pick your food from the menu below, then enter the table code your waiter gives you. You'll see every step until it reaches your table."
                : "Grab a seat, scan the QR on your table and order straight from your phone. No queue, no waving: just a live countdown to your plate."}
            </motion.p>
            <motion.div variants={rise} className="flex flex-wrap gap-3 pt-2">
              <PillLink href="#menu">
                Order now <ArrowRight className="w-4 h-4" />
              </PillLink>
              <PillLink href="#menu" tone="outline">
                Browse menu
              </PillLink>
            </motion.div>
            <motion.dl variants={rise} className="hidden md:grid grid-cols-3 gap-6 pt-6 mt-2 border-t border-cream/10 max-w-lg">
              {[
                ["Live", "kitchen countdown"],
                ["Zero", "queue or waving"],
                ["Arcade", "while you wait"],
              ].map(([big, small]) => (
                <div key={big}>
                  <dt className="font-display text-3xl leading-none text-mustard-400">{big}</dt>
                  <dd className="mt-1 text-[11px] uppercase tracking-[0.18em] text-cream/55">{small}</dd>
                </div>
              ))}
            </motion.dl>
          </motion.div>

          {/* md and up: the reel as a tall card, shown whole */}
          <div aria-hidden className="relative hidden md:block justify-self-center w-full max-w-[290px] lg:max-w-[340px] my-8">
            <div className="absolute -inset-16 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(214,47,36,0.32),transparent_70%)]" />

            <motion.div
              initial={{ opacity: 0, y: 50, rotate: 0 }}
              animate={{ opacity: 1, y: 0, rotate: 3 }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.25 }}
              className="relative z-10"
            >
              <div className="relative aspect-[9/16] rounded-[36px] overflow-hidden border-[6px] border-ink-soft bg-ink-soft shadow-[0_50px_90px_-30px_rgba(0,0,0,0.95)]">
                <LoopVideo src="/hero/dessert.mp4" media="(min-width: 768px)" />
                <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-ink/85 to-transparent" />
                <span className="absolute left-5 bottom-5 inline-flex items-center gap-2 font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/90">
                  <span className="w-1.5 h-1.5 rounded-full bg-tomato animate-pulse" /> From our pastry bench
                </span>
              </div>
              <div className="absolute -left-8 top-12 w-24 h-24 rounded-full bg-mustard-400 text-ink flex flex-col items-center justify-center -rotate-[15deg] shadow-[0_14px_30px_-10px_rgba(0,0,0,0.7)]">
                <span className="font-display text-2xl leading-none">Fresh</span>
                <span className="text-[10px] font-bold uppercase tracking-wider">made daily</span>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Marquee strip ──────────────────────────────────── */}
      <div className="bg-tomato text-cream overflow-hidden py-3 border-y-4 border-ink" aria-hidden>
        <div className="marquee-track flex w-max gap-10 font-display font-bold text-2xl">
          {[...MARQUEE, ...MARQUEE].map((w, i) => (
            <span key={i} className="flex items-center gap-10">
              {w} <Flame className="w-5 h-5 text-mustard-400" />
            </span>
          ))}
        </div>
      </div>

      {/* ── Kitchen clip ──────────────────────────────────── */}
      {/* Phones: heading, then the portrait clip as a tall card, then the button.
          md and up: clip on the left (mirroring the hero card), words on the right. */}
      <section className="relative overflow-hidden bg-ink text-cream">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_60%,rgba(214,47,36,0.35),transparent_60%)]" />
        <div className="relative max-w-6xl mx-auto px-5 sm:px-8 py-16 md:py-20 grid grid-cols-1 md:grid-cols-[0.85fr_1.15fr] gap-10 md:gap-14 items-center">
          <motion.div
            variants={stagger}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.3 }}
            className="space-y-4 text-center md:text-left md:order-2"
          >
            <motion.p variants={rise} className="text-xs font-bold uppercase tracking-[0.25em] text-mustard-400">
              Straight from our kitchen
            </motion.p>
            <SplitReveal
              className="font-display font-bold text-5xl sm:text-6xl leading-[1.02] text-cream"
              lines={[
                ["Dipped, dripping"],
                ["& ", { text: "done right.", className: "text-tomato", scribble: "text-mustard-400" }],
              ]}
            />
            <motion.p variants={rise} className="text-cream/75 max-w-md mx-auto md:mx-0 leading-relaxed">
              Sauces made in-house and everything cooked the moment you order. Nothing sits under a heat lamp
              waiting for you.
            </motion.p>
            <motion.div variants={rise} className="hidden md:flex pt-2">
              <PillLink href="#menu">
                Order now <ArrowRight className="w-4 h-4" />
              </PillLink>
            </motion.div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 40, rotate: 0 }}
            whileInView={{ opacity: 1, y: 0, rotate: -2 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="relative mx-auto w-[78%] max-w-[320px] md:max-w-[340px] md:order-1 md:justify-self-start"
          >
            <div className="relative aspect-[9/16] rounded-[32px] overflow-hidden border-4 border-ink-soft bg-ink-soft shadow-[0_40px_80px_-30px_rgba(214,47,36,0.6)]">
              <LoopVideo src="/hero/kitchen.mp4" lazy />
              <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-ink/70 to-transparent" />
            </div>
            <div className="absolute -top-4 -right-4 w-20 h-20 rounded-full bg-mustard-400 text-ink flex flex-col items-center justify-center rotate-12 shadow-lg">
              <Flame className="w-5 h-5 text-tomato" />
              <span className="text-[10px] font-bold uppercase tracking-wider leading-tight text-center">
                Made
                <br />
                fresh
              </span>
            </div>
          </motion.div>

          <div className="flex justify-center md:hidden">
            <PillLink href="#menu">
              Order now <ArrowRight className="w-4 h-4" />
            </PillLink>
          </div>
        </div>
      </section>

      {/* ── What makes us different: the table arcade ─────── */}
      <ArcadeShowcase />

      {/* ── Big burger + how it works ─────────────────────── */}
      <section
        id="how"
        className="scroll-mt-20 max-w-6xl mx-auto px-5 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center"
      >
        <motion.div
          initial={{ opacity: 0, x: -50, rotate: -6 }}
          whileInView={{ opacity: 1, x: 0, rotate: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="relative aspect-square max-w-md mx-auto w-full"
        >
          <div className="absolute -inset-4 rounded-full bg-[radial-gradient(circle,rgba(244,178,35,0.35)_0%,transparent_68%)]" />
          <div className="relative w-full h-full rounded-full overflow-hidden border-[10px] border-cream shadow-[0_30px_60px_-30px_rgba(29,19,15,0.7)] food-float">
            <Image
              src={PHOTOS.burger}
              alt="A cheeseburger with lettuce and tomato"
              fill
              sizes="(min-width: 1024px) 448px, 90vw"
              className="object-cover"
            />
          </div>
          <motion.div
            initial={{ scale: 0 }}
            whileInView={{ scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.5, type: "spring", stiffness: 200 }}
            className="absolute top-4 right-2 w-24 h-24 rounded-full bg-tomato text-cream flex flex-col items-center justify-center rotate-12 shadow-lg"
          >
            <span className="font-display text-2xl leading-none">100%</span>
            <span className="text-[10px] font-bold uppercase tracking-wider">Fresh</span>
          </motion.div>
        </motion.div>

        <motion.div
          variants={stagger}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.25 }}
          className="space-y-8"
        >
          <SplitReveal
            className="font-display font-bold text-5xl sm:text-6xl leading-[1.02] text-ink"
            lines={[
              ["Fresh-hot & made"],
              ["to ", { text: "order", className: "text-tomato", scribble: "text-mustard-400" }],
            ]}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-7">
            {STEPS.map(({ Icon, title, body }) => (
              <motion.div key={title} variants={rise} className="flex gap-3">
                <div className="shrink-0 w-11 h-11 rounded-2xl bg-ink text-mustard-400 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-ink">{title}</h3>
                  <p className="text-sm text-ink/65 leading-snug mt-0.5">{body}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* ── Menu: product grid ─────────────────────────────── */}
      <MenuGrid menu={menu} cart={cart} />

      {/* ── Footer ─────────────────────────────────────────── */}
      <footer className="bg-ink text-cream/70">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 flex flex-wrap items-center justify-between gap-4 text-xs">
          <Wordmark name={restaurantName} className="text-cream! text-xl" ampClassName="text-mustard-400" />
          <nav className="flex items-center gap-6 font-bold uppercase tracking-wider">
            <a href="#menu" className="hover:text-mustard-400 transition-colors">Menu</a>
            <a href="#how" className="hover:text-mustard-400 transition-colors">How it works</a>
          </nav>
          <span className="flex items-center gap-1.5">
            <Utensils className="w-3.5 h-3.5 text-mustard-400" /> {tagline}
          </span>
        </div>
      </footer>
    </div>
  );
}
