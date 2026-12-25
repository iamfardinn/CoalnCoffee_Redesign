import { memo } from "react";

/**
 * The band between the hero and the kitchen clip: what a visit looks like, in four
 * phrases. It slides sideways as the page scrolls (CSS scroll-driven animation), so it
 * moves only while the guest is moving and costs nothing when the page is still.
 * Browsers without scroll timelines, and guests who ask for less motion, see it still.
 */
const PHRASES = ["Scan the table QR", "Order from your phone", "Watch the kitchen live", "Race the next table"];

function BeanMark() {
  return (
    <svg viewBox="0 0 20 28" className="h-[0.5em] w-auto shrink-0 text-mustard-400" aria-hidden>
      <ellipse cx="10" cy="14" rx="9" ry="13" fill="currentColor" />
      <path d="M10 2 C6 9, 14 18, 10 26" stroke="#1d130f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export const ScrollBand = memo(function ScrollBand() {
  // Twice over, so the row is still full width after sliding left
  const row = [...PHRASES, ...PHRASES];
  return (
    <div className="relative overflow-hidden bg-ink border-y border-cream/10 py-6 md:py-9">
      <p className="sr-only">{PHRASES.join(". ")}.</p>
      <div aria-hidden className="scroll-band flex w-max items-center gap-8 md:gap-12 pl-5 font-display text-4xl md:text-6xl leading-none">
        {row.map((phrase, i) => (
          <span key={i} className="flex items-center gap-8 md:gap-12">
            <span className={i % 2 === 0 ? "text-cream" : "text-outline"}>{phrase}</span>
            <BeanMark />
          </span>
        ))}
      </div>
    </div>
  );
});
