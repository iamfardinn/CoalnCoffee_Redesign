"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { BellRing, ChevronDown, Gamepad2, Swords, Volume2, VolumeX } from "lucide-react";
import { ORDER_STEPS, orderStatusLine } from "@/components/customer/OrderProgress";
import { RetroArcadeHub } from "./RetroArcadeHub";
import { DuelPanel } from "./DuelPanel";
import type { DuelHandle } from "./useDuel";
import { useCartStore } from "@/store/useCartStore";

type Tab = "duel" | "solo";

/**
 * The big arcade screen. It covers the whole phone, with a thin order strip on
 * top so the guest always sees how the food is doing. When the food is ready
 * the games pause and a big alert shows.
 */
export function ArcadeScreen({
  open,
  onClose,
  orderNumber,
  tableNumber,
  status,
  remainingSec,
  foodReady,
  onFoodSeen,
  duel,
  alias,
}: {
  open: boolean;
  onClose: () => void;
  orderNumber: number;
  tableNumber: string;
  status: string;
  remainingSec: number | null;
  /** The food is ready and the guest hasn't seen the alert yet */
  foodReady: boolean;
  onFoodSeen: () => void;
  duel: DuelHandle;
  alias: string;
}) {
  const { soundEnabled, toggleSound } = useCartStore();
  const invited =
    duel.lobby?.current?.status === "INVITED" && duel.lobby.current.opponent.tableId === duel.lobby.myTableId;
  const live = duel.lobby?.current?.status === "LIVE";
  const [tab, setTab] = useState<Tab>("duel");

  // A challenge or a live duel always brings the duel tab to the front
  useEffect(() => {
    if (!invited && !live) return;
    const t = setTimeout(() => setTab("duel"), 0);
    return () => clearTimeout(t);
  }, [invited, live]);

  // No page scroll behind the arcade
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const stepIndex = ORDER_STEPS.findIndex((s) => s.status === status);
  const mins = remainingSec !== null ? Math.floor(remainingSec / 60) : null;
  const secs = remainingSec !== null ? remainingSec % 60 : null;
  const cooking = status === "CONFIRMED" || status === "PREPARING";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", stiffness: 260, damping: 30 }}
          className="fixed inset-0 z-50 bg-ink text-cream flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Arcade"
        >
          {/* Order strip: always visible while playing */}
          <div className="shrink-0 border-b-4 border-mustard-400 bg-[#140c08]">
            <div className="max-w-3xl mx-auto px-4 pt-3 pb-2">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-cream/70 hover:text-cream"
                >
                  <ChevronDown className="w-4 h-4" /> Order
                </button>
                <div className="text-center min-w-0">
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/55 truncate">
                    #{orderNumber} · Table {tableNumber}
                  </div>
                  <div className="text-xs text-cream/85 truncate">{orderStatusLine(status)}</div>
                </div>
                <div className="flex items-center gap-2">
                  {cooking && mins !== null && (
                    <span className="font-display text-2xl leading-none text-mustard-400 tabular-nums">
                      {remainingSec! > 0 ? `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : "Soon"}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={toggleSound}
                    aria-label={soundEnabled ? "Mute" : "Sound on"}
                    className="w-8 h-8 rounded-full bg-cream/10 flex items-center justify-center"
                  >
                    {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1" aria-hidden>
                {ORDER_STEPS.map((s, i) => (
                  <span
                    key={s.status}
                    className={`h-1.5 rounded-full ${
                      i < stepIndex ? "bg-mustard-400" : i === stepIndex ? "bg-mustard-400 animate-pulse" : "bg-cream/15"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="shrink-0 max-w-3xl w-full mx-auto px-4 pt-3 flex gap-2">
            {(
              [
                ["duel", "Table duel", Swords],
                ["solo", "Solo arcade", Gamepad2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                aria-pressed={tab === id}
                className={`relative flex-1 py-2.5 rounded-xl font-bold text-[12px] uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
                  tab === id ? "bg-mustard-400 text-ink" : "bg-cream/[0.06] text-cream/70"
                }`}
              >
                <Icon className="w-4 h-4" /> {label}
                {id === "duel" && invited && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-tomato animate-ping" />
                )}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto">
            <div className="max-w-3xl mx-auto px-4 py-4">
              {tab === "duel" ? (
                <DuelPanel duel={duel} alias={alias} soundEnabled={soundEnabled} paused={false} />
              ) : (
                <RetroArcadeHub tableNumber={tableNumber} defaultAlias={alias} pausedByFoodReady={foodReady} big />
              )}
            </div>
          </div>

          {/* Food ready: pause and tell the guest */}
          <AnimatePresence>
            {foodReady && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-10 bg-emerald-500/95 flex flex-col items-center justify-center text-center p-8 gap-4"
              >
                <motion.div animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 1.2 }}>
                  <BellRing className="w-20 h-20" />
                </motion.div>
                <h2 className="font-display text-6xl leading-none">Your food is ready!</h2>
                <p className="text-lg text-cream/90">A waiter is bringing it to Table {tableNumber}.</p>
                <button
                  type="button"
                  onClick={onFoodSeen}
                  className="mt-2 px-8 py-3.5 rounded-full bg-ink text-cream font-bold uppercase tracking-wider text-sm"
                >
                  Got it
                </button>
                {live && (
                  <p className="text-xs text-cream/80 max-w-xs">Your duel keeps running: the round ends on time.</p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
