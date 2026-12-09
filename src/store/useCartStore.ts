"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Lang } from "@/lib/i18n";

export interface CartItem {
  menuItemId: string;
  name: string;
  nameBn?: string | null;
  /** Display only: the server always prices the order from the database */
  pricePoisha: number;
  emoji: string;
  /** Dish photo for the basket; older saved baskets may not have it (the emoji stands in) */
  imageUrl?: string | null;
  prepType: string;
  station: string;
  basePrepMinutes: number;
  quantity: number;
}

interface CartState {
  /** The table this phone last opened from a QR code */
  qrSlug: string | null;
  items: CartItem[];
  notes: string;
  guestAlias: string;
  soundEnabled: boolean;
  lang: Lang;
  setQrSlug: (slug: string) => void;
  addItem: (item: Omit<CartItem, "quantity">) => void;
  decrementItem: (menuItemId: string) => void;
  removeItem: (menuItemId: string) => void;
  clearCart: () => void;
  setNotes: (notes: string) => void;
  setGuestAlias: (alias: string) => void;
  toggleSound: () => void;
  setLang: (lang: Lang) => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      qrSlug: null,
      items: [],
      notes: "",
      guestAlias: "",
      soundEnabled: true,
      lang: "en",

      setQrSlug: (slug) => {
        if (get().qrSlug && get().qrSlug !== slug) {
          set({ qrSlug: slug, items: [], notes: "" });
        } else {
          set({ qrSlug: slug });
        }
      },

      addItem: (item) =>
        set((state) => {
          const existing = state.items.find((i) => i.menuItemId === item.menuItemId);
          if (existing) {
            return {
              items: state.items.map((i) =>
                i.menuItemId === item.menuItemId
                  ? { ...i, imageUrl: i.imageUrl ?? item.imageUrl, quantity: Math.min(20, i.quantity + 1) }
                  : i
              ),
            };
          }
          return { items: [...state.items, { ...item, quantity: 1 }] };
        }),

      decrementItem: (menuItemId) =>
        set((state) => ({
          items: state.items
            .map((i) => (i.menuItemId === menuItemId ? { ...i, quantity: i.quantity - 1 } : i))
            .filter((i) => i.quantity > 0),
        })),

      removeItem: (menuItemId) =>
        set((state) => ({ items: state.items.filter((i) => i.menuItemId !== menuItemId) })),

      clearCart: () => set({ items: [], notes: "" }),
      setNotes: (notes) => set({ notes }),
      setGuestAlias: (guestAlias) => set({ guestAlias }),
      toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
      setLang: (lang) => set({ lang }),
    }),
    {
      name: "cc-cart",
      // v2: prices moved from dollars to poisha. Older saved baskets are emptied
      // rather than shown with wrong prices.
      version: 2,
      migrate: (persisted, version) => {
        const old = (persisted ?? {}) as Partial<CartState>;
        if (version < 2) return { ...old, items: [], notes: "", lang: "en" } as CartState;
        return old as CartState;
      },
    }
  )
);
