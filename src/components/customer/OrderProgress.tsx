"use client";

import { motion } from "framer-motion";
import { BellRing, Check, ChefHat, Flame, Send, UserCheck, type LucideIcon } from "lucide-react";

/** The steps a guest sees, and who moves the order to each one. */
export const ORDER_STEPS: Array<{ status: string; label: string; who: string; Icon: LucideIcon }> = [
  { status: "PENDING", label: "Order sent", who: "You", Icon: Send },
  { status: "CONFIRMED", label: "Table confirmed", who: "Waiter", Icon: UserCheck },
  { status: "PREPARING", label: "Cooking", who: "Kitchen", Icon: Flame },
  { status: "READY", label: "Ready", who: "Kitchen", Icon: ChefHat },
  { status: "SERVED", label: "Served", who: "Waiter", Icon: BellRing },
];

/** One line telling the guest what is happening now. */
export function orderStatusLine(status: string): string {
  switch (status) {
    case "PENDING":
      return "Waiting for a waiter to confirm your table";
    case "CONFIRMED":
      return "Table confirmed. The kitchen has your order";
    case "PREPARING":
      return "The kitchen is cooking your food";
    case "READY":
      return "Your food is ready. A waiter is bringing it over";
    case "SERVED":
      return "Served. Enjoy your meal!";
    case "CANCELLED":
      return "This order was cancelled. Please ask your waiter";
    default:
      return status;
  }
}

export function stepIndex(status: string): number {
  return ORDER_STEPS.findIndex((s) => s.status === status);
}

/**
 * Five-step progress bar: sent → waiter confirms → kitchen cooks → ready → waiter serves.
 * `tone="dark"` for ink backgrounds, `"light"` for cream ones.
 */
export function OrderProgress({
  status,
  tone = "light",
  compact = false,
}: {
  status: string;
  tone?: "light" | "dark";
  compact?: boolean;
}) {
  const current = stepIndex(status);
  const cancelled = status === "CANCELLED";
  const muted = tone === "dark" ? "bg-cream/15" : "bg-ink/10";
  const labelOn = tone === "dark" ? "text-cream" : "text-ink";
  const labelOff = tone === "dark" ? "text-cream/40" : "text-ink/40";

  return (
    <ol className={`grid grid-cols-5 ${compact ? "gap-1" : "gap-1.5"}`} aria-label="Order progress">
      {ORDER_STEPS.map((step, idx) => {
        const done = !cancelled && current >= idx;
        const isNow = !cancelled && current === idx;
        const finished = status === "SERVED";
        return (
          <li key={step.status} className="space-y-1.5" aria-current={isNow ? "step" : undefined}>
            <div className={`relative h-2 rounded-full overflow-hidden ${muted}`}>
              <motion.div
                initial={false}
                animate={{ width: done ? "100%" : "0%" }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className={`h-full rounded-full ${
                  finished ? "bg-emerald-500" : isNow ? "bg-mustard-400" : "bg-tomato"
                }`}
              />
              {isNow && !finished && (
                <motion.span
                  className="absolute inset-y-0 w-1/3 bg-cream/50 rounded-full"
                  animate={{ x: ["-100%", "300%"] }}
                  transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
                />
              )}
            </div>
            {!compact && (
              <div className="text-center leading-tight">
                <step.Icon
                  className={`w-3.5 h-3.5 mx-auto mb-0.5 ${done ? (isNow ? "text-mustard-400" : "text-tomato") : labelOff}`}
                  aria-hidden
                />
                <div className={`text-[10px] font-bold ${done ? labelOn : labelOff}`}>{step.label}</div>
                <div className={`text-[9px] uppercase tracking-wider ${done ? "text-mustard-500" : labelOff}`}>
                  {done && !isNow ? <Check className="w-2.5 h-2.5 inline" aria-label="done" /> : step.who}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
