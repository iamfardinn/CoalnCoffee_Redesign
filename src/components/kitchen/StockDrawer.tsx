"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

export interface KitchenMenuItem {
  id: string;
  name: string;
  category: string;
  emoji: string;
  station: string;
  stockQuantity: number | null;
  /** Manual on/off switch */
  isAvailable: boolean;
  /** Ran out of stock (follows the stock count) */
  soldOut: boolean;
}

/** Side drawer where the kitchen switches dishes off ("86") and sees what's left. */
export function StockDrawer({
  open,
  onClose,
  items,
  onToggle,
}: {
  open: boolean;
  onClose: () => void;
  items: KitchenMenuItem[];
  onToggle: (item: KitchenMenuItem) => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm flex justify-end"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="86 and stock"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-cream text-ink h-full overflow-y-auto"
          >
            <div className="sticky top-0 bg-ink text-cream px-5 py-4 flex items-center justify-between border-b-4 border-mustard-400">
              <div>
                <h2 className="font-condensed uppercase text-3xl leading-none tracking-wide">86 / Stock</h2>
                <p className="text-xs text-cream/60 mt-1">Changes reach guests&apos; menus straight away</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-cream/10 flex items-center justify-center hover:bg-cream/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="p-4 divide-y divide-ink/10">
              {items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl" aria-hidden>
                      {item.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="font-condensed uppercase text-base leading-tight tracking-wide truncate">
                        {item.name}
                      </div>
                      <div className="font-mono-num text-[10px] uppercase tracking-wider text-ink/55">
                        {item.station.replace("_", " ")} ·{" "}
                        {item.soldOut
                          ? "sold out"
                          : item.stockQuantity === null
                            ? "unlimited"
                            : `${item.stockQuantity} left`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.isAvailable}
                    onClick={() => onToggle(item)}
                    className={`shrink-0 relative w-[86px] h-8 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                      item.isAvailable ? "bg-emerald-400 text-cream" : "bg-tomato text-cream"
                    }`}
                  >
                    {item.isAvailable ? "On menu" : "86'd"}
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
