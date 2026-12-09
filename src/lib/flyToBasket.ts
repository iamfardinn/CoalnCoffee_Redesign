"use client";

/**
 * "Fly to basket": when a guest adds a dish, a round copy of its photo lifts off
 * the dish, arcs across the screen while shrinking, and drops into the basket
 * counter, which then pops. Mark the landing spot with `data-basket-target`.
 *
 * The basket bar may only slide in after the first item is added, so the target
 * is looked up again on every frame and the flight steers into wherever it is.
 */

const FLIGHT_MS = 780;

/** Fired on window each time a flying dish lands, so the basket count can tick up then. */
export const BASKET_LANDED_EVENT = "basket:landed";

let flightsInAir = 0;
/** How many dishes are still on their way to the basket right now. */
export function pendingFlights() {
  return flightsInAir;
}

function landed() {
  flightsInAir = Math.max(0, flightsInAir - 1);
  window.dispatchEvent(new Event(BASKET_LANDED_EVENT));
  bumpBasket();
}
const START_SIZE = 96;
const END_SCALE = 0.22;

interface DishArt {
  imageUrl?: string | null;
  emoji: string;
  name: string;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function findTarget(): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>("[data-basket-target]"));
  return all.find((el) => el.getClientRects().length > 0) ?? null;
}

function targetCenter(): { x: number; y: number } {
  const el = findTarget();
  if (el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  // The basket bar hasn't appeared yet: aim for where its bag slides in
  // (bar: max 512px wide, centred, 16px from the edges, 64px tall; bag: 48px, 8px in from the right)
  const barRight = window.innerWidth - Math.max(0, (window.innerWidth - 512) / 2) - 16;
  return { x: barRight - 32, y: window.innerHeight - 48 };
}

/** Make the basket counter bounce, as the item lands in it. */
export function bumpBasket() {
  const el = findTarget();
  if (!el) return;
  el.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.45)", offset: 0.35 },
      { transform: "scale(0.9)", offset: 0.65 },
      { transform: "scale(1)" },
    ],
    { duration: 480, easing: "ease-out" }
  );
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/**
 * Fly a copy of the dish from `source` (the dish photo, or the button pressed)
 * into the basket. Safe to call many times in a row: every tap gets its own flight.
 */
export function flyToBasket(source: Element | null, dish: DishArt) {
  if (typeof window === "undefined") return;
  flightsInAir += 1;
  if (!source || prefersReducedMotion()) {
    // No flight; still show the basket taking the item (after the bar has appeared)
    window.setTimeout(landed, 120);
    return;
  }

  const from = source.getBoundingClientRect();
  // The dish gives a little squeeze as its copy is lifted off
  source.animate(
    [{ transform: "scale(1)" }, { transform: "scale(0.94)", offset: 0.4 }, { transform: "scale(1)" }],
    { duration: 320, easing: "ease-out" }
  );
  const size = Math.max(48, Math.min(START_SIZE, from.width, from.height));
  const start = { x: from.left + from.width / 2, y: from.top + from.height / 2 };

  const ghost = document.createElement("div");
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    position: "fixed",
    left: "0px",
    top: "0px",
    width: `${size}px`,
    height: `${size}px`,
    marginLeft: `${-size / 2}px`,
    marginTop: `${-size / 2}px`,
    borderRadius: "9999px",
    overflow: "hidden",
    zIndex: "80",
    pointerEvents: "none",
    background: "#2a1d17",
    border: "3px solid #f4b223",
    boxShadow: "0 18px 40px -12px rgba(0,0,0,0.75)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: `${size * 0.55}px`,
    willChange: "transform, opacity",
    transform: `translate(${start.x}px, ${start.y}px)`,
  } satisfies Partial<CSSStyleDeclaration>);

  if (dish.imageUrl) {
    const img = document.createElement("img");
    img.src = dish.imageUrl;
    img.alt = "";
    Object.assign(img.style, { width: "100%", height: "100%", objectFit: "cover" });
    ghost.appendChild(img);
  } else {
    ghost.textContent = dish.emoji;
  }
  document.body.appendChild(ghost);

  const t0 = performance.now();
  // Lift height: the copy rises first, then dives into the basket
  const lift = Math.min(180, Math.max(90, window.innerHeight * 0.18));

  const frame = (now: number) => {
    const raw = Math.min(1, (now - t0) / FLIGHT_MS);
    const t = easeInOut(raw);
    const end = targetCenter();

    // Quadratic curve: start -> a control point above the midpoint -> basket
    const cx = (start.x + end.x) / 2;
    const cy = Math.min(start.y, end.y) - lift;
    const x = (1 - t) * (1 - t) * start.x + 2 * (1 - t) * t * cx + t * t * end.x;
    const y = (1 - t) * (1 - t) * start.y + 2 * (1 - t) * t * cy + t * t * end.y;

    // A quick "pick up" pop at the start, then shrink into the basket
    const pop = raw < 0.15 ? 1 + 0.18 * Math.sin((raw / 0.15) * Math.PI) : 1;
    const scale = pop * (1 - (1 - END_SCALE) * t);
    const rotate = -14 * Math.sin(raw * Math.PI);
    ghost.style.transform = `translate(${x}px, ${y}px) scale(${scale}) rotate(${rotate}deg)`;
    ghost.style.opacity = raw > 0.85 ? String(1 - (raw - 0.85) / 0.15) : "1";

    if (raw < 1) {
      requestAnimationFrame(frame);
    } else {
      ghost.remove();
      landed();
    }
  };
  requestAnimationFrame(frame);
}
