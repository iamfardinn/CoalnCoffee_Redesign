"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, type LucideIcon } from "lucide-react";

/** Bottom sheet (a centred dialog on wide screens) used for the basket and order lists. */
export function Sheet({
  open,
  onClose,
  title,
  Icon,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  Icon: LucideIcon;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm flex items-end sm:items-center justify-center"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] bg-cream p-5 sm:p-6 text-ink"
          >
            <div className="mx-auto -mt-1 mb-3 h-1.5 w-10 rounded-full bg-ink/15 sm:hidden" aria-hidden />
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-condensed uppercase text-3xl leading-none tracking-wide flex items-center gap-2.5">
                <Icon className="w-5 h-5 text-tomato" /> {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-ink/10 flex items-center justify-center hover:bg-ink/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
