"use client";

import { Fragment } from "react";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "framer-motion";

/**
 * Text effects for the burger-house look.
 *
 * SplitReveal: each word rises out of a mask, one after another, like a menu board
 *   being lettered. Headings only; body copy stays still so it's easy to read.
 * Scribble: a hand-drawn marker line under the accent word, drawn after the words land.
 *   Mustard under ketchup-red words, so the accent reads as deliberate, not just a colour swap.
 * SlidingNumber: odometer digits for the live order countdown; each digit that changes
 *   drops in from above, so the clock feels like it's ticking down.
 *
 * Every effect shows plain, finished text when the guest has asked for reduced motion.
 */

export type TextPart =
  | string
  | {
      text: string;
      /** Colour or style for this piece, e.g. "text-tomato" */
      className?: string;
      /** Draw a marker line under this piece, in this colour class (e.g. "text-mustard-400") */
      scribble?: string;
    };

type Line = TextPart[];

const WORD_STAGGER = 0.08;

/** `custom` is the word's delay in seconds. */
const wordVariants: Variants = {
  hidden: { y: "110%", rotate: 4 },
  show: (wordDelay: number) => ({
    y: "0%",
    rotate: 0,
    transition: { type: "spring", stiffness: 260, damping: 24, mass: 0.9, delay: wordDelay },
  }),
};

function plainText(lines: Line[]) {
  return lines
    .map((line) => line.map((p) => (typeof p === "string" ? p : p.text)).join(""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A rough marker underline. Stretches to the word's width; the stroke stays the same thickness. */
function ScribbleLine({ colorClass, delay, animate }: { colorClass: string; delay: number; animate: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 16"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute left-[-4%] w-[108%] -bottom-[0.12em] h-[0.32em] -z-10 overflow-visible ${colorClass}`}
    >
      <motion.path
        d="M3 10 C 22 4, 48 3, 97 6 M8 13 C 35 9, 62 9, 90 11"
        fill="none"
        stroke="currentColor"
        strokeWidth={5}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        variants={
          animate
            ? {
                hidden: { pathLength: 0, opacity: 0 },
                show: {
                  pathLength: 1,
                  opacity: 1,
                  transition: { delay, duration: 0.7, ease: [0.65, 0, 0.35, 1] },
                },
              }
            : undefined
        }
      />
    </svg>
  );
}

/**
 * A heading whose words rise into place. `trigger="mount"` plays straight away (hero);
 * `trigger="inView"` plays the first time the heading scrolls into view.
 */
export function SplitReveal({
  as = "h2",
  lines,
  className = "",
  trigger = "inView",
  delay = 0,
}: {
  as?: "h1" | "h2" | "h3";
  lines: Line[];
  className?: string;
  trigger?: "mount" | "inView";
  delay?: number;
}) {
  const reduce = useReducedMotion() ?? false;
  const Tag = motion[as];
  const label = plainText(lines);

  // Count words up front so the scribble can wait for the word above it
  let wordIndex = 0;
  const totalWords = lines.reduce(
    (n, line) =>
      n + line.reduce((m, p) => m + (typeof p === "string" ? p : p.text).split(/\s+/).filter(Boolean).length, 0),
    0
  );
  const scribbleDelay = delay + totalWords * WORD_STAGGER + 0.25;

  const renderWords = (text: string) => {
    const words = text.split(/(\s+)/);
    return words.map((w, i) => {
      if (!w) return null;
      if (/^\s+$/.test(w)) return <Fragment key={i}> </Fragment>;
      const index = wordIndex++;
      return (
        // The mask: padding keeps descenders (g, y, p) from being clipped
        <span key={i} className="inline-block overflow-hidden align-bottom pb-[0.14em] -mb-[0.14em] pr-[0.04em] -mr-[0.04em]">
          <motion.span
            className="inline-block origin-bottom-left will-change-transform"
            variants={reduce ? undefined : wordVariants}
            custom={delay + index * WORD_STAGGER}
          >
            {w}
          </motion.span>
        </span>
      );
    });
  };

  const playProps = reduce
    ? {}
    : trigger === "mount"
    ? { initial: "hidden", animate: "show" }
    : { initial: "hidden", whileInView: "show", viewport: { once: true, amount: 0.6 } };

  return (
    <Tag aria-label={label} className={className} {...playProps}>
      {lines.map((line, li) => (
        <Fragment key={li}>
          {li > 0 && <br />}
          {line.map((part, pi) => {
            if (typeof part === "string") return <Fragment key={pi}>{renderWords(part)}</Fragment>;
            const inner = renderWords(part.text);
            if (!part.scribble) {
              return (
                <span key={pi} className={part.className}>
                  {inner}
                </span>
              );
            }
            return (
              <span key={pi} className={`relative inline-block isolate whitespace-nowrap ${part.className ?? ""}`}>
                {inner}
                <ScribbleLine colorClass={part.scribble} delay={scribbleDelay} animate={!reduce} />
              </span>
            );
          })}
        </Fragment>
      ))}
    </Tag>
  );
}

/** One digit column: when the digit changes, the new one drops in from above. */
function Digit({ value, reduce }: { value: string; reduce: boolean }) {
  return (
    <span className="relative inline-block w-[1ch] h-[1.15em] overflow-hidden align-bottom text-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          className="absolute inset-0"
          initial={reduce ? false : { y: "-100%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { y: "100%", opacity: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Odometer-style number, e.g. a "12:05" countdown. Screen readers get the plain value;
 * the moving digits are hidden from them so they aren't read out every second.
 */
export function SlidingNumber({ value, className = "" }: { value: string; className?: string }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <span className={`inline-flex items-end leading-none ${className}`}>
      <span className="sr-only">{value}</span>
      <span aria-hidden className="inline-flex items-end">
        {value.split("").map((ch, i) =>
          /\d/.test(ch) ? (
            <Digit key={i} value={ch} reduce={reduce} />
          ) : (
            <span key={i} className="inline-block h-[1.15em]">
              {ch}
            </span>
          )
        )}
      </span>
    </span>
  );
}
