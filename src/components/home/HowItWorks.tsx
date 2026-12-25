import { memo } from "react";
import Image from "next/image";

/**
 * How ordering works: the four steps of a visit, as a numbered timeline (it really is a
 * sequence), beside a dish photo. Step 3 carries a small copy of the live tracker the
 * guest will see, so they recognise it later.
 */

/**
 * Demo food photography (Unsplash). Swap for the café's own photo:
 * drop it in /public/food/ and change the src to "/food/<file>.jpg".
 */
const BURGER = "https://images.unsplash.com/photo-1550547660-d9450f859349?w=1000&q=80&auto=format&fit=crop";

const STEPS: { title: string; body: string }[] = [
  {
    title: "Scan your table",
    body: "Every table has its own QR code. Scan it, tell us your name and number, and the menu opens.",
  },
  {
    title: "Order with your table code",
    body: "Pick your food, then enter the 4-digit code your waiter gives you. That books the table to you.",
  },
  {
    title: "Watch it move",
    body: "Your phone shows each step live, from the waiter confirming to the kitchen cooking.",
  },
  {
    title: "Play while you wait",
    body: "The arcade opens while the food cooks. Your phone chimes when it's ready.",
  },
];

/** The live tracker's steps (OrderProgress), shortened to fit */
const TRACKER = ["Sent", "Confirmed", "Cooking", "Ready", "Served"];

/** A small copy of the order tracker, stopped at "Cooking". */
function MiniTracker() {
  return (
    <div className="mt-3 max-w-xs" aria-hidden>
      <div className="grid grid-cols-5 gap-1">
        {TRACKER.map((s, i) => (
          <span key={s} className={`h-1.5 rounded-full ${i <= 2 ? "bg-tomato" : "bg-ink/15"}`} />
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-5 gap-1 text-[10px] text-ink/50">
        {TRACKER.map((s, i) => (
          <span key={s} className={i === 2 ? "font-bold text-ink" : ""}>
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

export const HowItWorks = memo(function HowItWorks() {
  return (
    <section id="how" className="fit-screen scroll-mt-16 bg-cream text-ink">
      <div className="section-pull w-full max-w-6xl mx-auto px-5 sm:px-8 py-20 md:py-28 lg:py-5 grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-12 lg:gap-20 items-center">
        <figure className="relative mx-auto w-full max-w-md lg:max-w-none order-2 lg:order-1">
          <div className="relative aspect-[4/3] lg:aspect-auto lg:h-[min(40rem,calc(100svh_-_10rem))] overflow-hidden rounded-[32px] bg-[#eee2cc]">
            <Image
              src={BURGER}
              alt="A cheeseburger with lettuce and tomato on a wooden board"
              fill
              sizes="(min-width: 1024px) 520px, 90vw"
              className="object-cover"
            />
          </div>
          <figcaption className="mt-4 text-sm text-ink/60">
            Cooked when you order, not before. Nothing waits under a heat lamp.
          </figcaption>
        </figure>

        <div className="order-1 lg:order-2">
          <h2 className="font-display text-5xl sm:text-6xl lg:text-[min(4.5rem,9vh)] leading-[0.92] text-ink">
            How ordering
            <br />
            works
          </h2>
          <p className="mt-5 lg:mt-4 max-w-md lg:max-w-lg text-[15px] leading-relaxed text-ink/70">
            Four steps from your seat to your plate. No queue at the counter, no waving for the bill.
          </p>

          <ol className="mt-10 lg:mt-[min(2.5rem,4vh)] relative">
            {STEPS.map((step, i) => (
              <li key={step.title} className="relative flex gap-5 pb-9 lg:pb-[min(2.25rem,3.2vh)] last:pb-0">
                {/* The line joining this step to the next */}
                {i < STEPS.length - 1 && (
                  <span aria-hidden className="absolute left-[19px] top-11 bottom-1 w-0.5 bg-ink/15" />
                )}
                <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink font-display text-lg text-mustard-400">
                  {i + 1}
                </span>
                <div className="pt-1.5">
                  <h3 className="text-lg font-bold leading-snug text-ink">{step.title}</h3>
                  <p className="mt-1 max-w-sm text-sm leading-relaxed text-ink/65">{step.body}</p>
                  {i === 2 && <MiniTracker />}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
});
