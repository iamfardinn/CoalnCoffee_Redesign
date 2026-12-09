"use client";

import { AlertTriangle, ArrowRight, Clock, KeyRound, ShoppingBag } from "lucide-react";
import type { CartItem } from "@/store/useCartStore";
import { formatTaka } from "@/lib/money";
import { useT } from "@/lib/i18n";
import { Sheet } from "./Sheet";
import { BasketList, BasketTotal } from "./Basket";

export interface CartEstimate {
  minMinutes: number;
  maxMinutes: number;
  totalPoisha: number;
}

/** The basket plus checkout: kitchen note, table code (first order only) and the Place order button. */
export function CheckoutSheet({
  open,
  onClose,
  items,
  totalPoisha,
  estimate,
  notes,
  onNotes,
  needsCode,
  tableNumber,
  otp,
  onOtp,
  otpError,
  orderError,
  placing,
  onIncrement,
  onDecrement,
  onPlace,
}: {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  totalPoisha: number;
  estimate: CartEstimate | null;
  notes: string;
  onNotes: (notes: string) => void;
  needsCode: boolean;
  tableNumber: string;
  otp: string;
  onOtp: (otp: string) => void;
  otpError: string | null;
  orderError: string | null;
  placing: boolean;
  onIncrement: (menuItemId: string) => void;
  onDecrement: (menuItemId: string) => void;
  onPlace: () => void;
}) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t("yourBasket")} Icon={ShoppingBag}>
      {items.length === 0 ? (
        <BasketList items={items} onIncrement={() => {}} onDecrement={onDecrement} />
      ) : (
        <div className="space-y-4">
          <BasketList items={items} onIncrement={onIncrement} onDecrement={onDecrement} />
          <BasketTotal label={t("total")} amountPoisha={totalPoisha} />

          {estimate && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-mustard-400/25 text-sm text-ink">
              <Clock className="w-4 h-4 text-tomato shrink-0" />
              About {estimate.minMinutes}–{estimate.maxMinutes} min once your waiter confirms the table
            </div>
          )}

          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wider text-ink/60">{t("notes")}</span>
            <input
              type="text"
              value={notes}
              maxLength={240}
              onChange={(e) => onNotes(e.target.value)}
              placeholder="e.g. no onions, extra spicy"
              className="mt-1 w-full px-4 py-3 rounded-2xl bg-[#fffaf1] border border-ink/15 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:border-tomato"
            />
          </label>

          {needsCode && (
            <div className="p-4 rounded-2xl bg-ink text-cream space-y-2.5">
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-5 h-5 text-mustard-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-sm">{t("tableCode")}</div>
                  <p className="text-xs text-cream/70 leading-snug">
                    Ask your waiter for Table {tableNumber}&apos;s 4-digit code. Entering it books the table for you.
                  </p>
                </div>
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={otp}
                onChange={(e) => onOtp(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="• • • •"
                aria-label="Table code from your waiter"
                aria-invalid={Boolean(otpError)}
                className="w-full px-4 py-3 rounded-2xl bg-cream text-ink text-center font-mono-num font-bold text-2xl tracking-[0.6em] placeholder:text-ink/30 focus:outline-none"
              />
              {otpError && (
                <p role="alert" className="text-xs font-bold text-mustard-300">
                  {otpError}
                </p>
              )}
            </div>
          )}

          {orderError && (
            <p role="alert" className="flex items-center gap-2 p-3 rounded-2xl bg-tomato/10 text-sm text-tomato-dark">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {orderError}
            </p>
          )}

          <button
            type="button"
            disabled={placing}
            onClick={onPlace}
            className="w-full py-4 rounded-full bg-ink text-cream font-condensed uppercase text-lg tracking-wide flex items-center justify-center gap-2 hover:bg-tomato disabled:opacity-60 transition-colors"
          >
            {placing ? (
              t("sending")
            ) : (
              <>
                {t("placeOrder")} · {formatTaka(totalPoisha)} <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      )}
    </Sheet>
  );
}
