"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CartItem {
  menuItemId: string;
  name: string;
  price: number;
  emoji: string;
  /** Dish photo for the basket; older saved baskets may not have it (the emoji stands in) */
  imageUrl?: string | null;
  prepType: string;
  station: string;
  basePrepMinutes: number;
  quantity: number;
}

interface CartState {
  qrSlug: string | null;
  items: CartItem[];
  notes: string;
  guestAlias: string;
  soundEnabled: boolean;
  setQrSlug: (slug: string) => void;
  addItem: (item: Omit<CartItem, "quantity">) => void;
  decrementItem: (menuItemId: string) => void;
  removeItem: (menuItemId: string) => void;
  clearCart: () => void;
  setNotes: (notes: string) => void;
  setGuestAlias: (alias: string) => void;
  toggleSound: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      qrSlug: null,
      items: [],
      notes: "",
      guestAlias: "",
      soundEnabled: true,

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
            .map((i) =>
              i.menuItemId === menuItemId ? { ...i, quantity: i.quantity - 1 } : i
            )
            .filter((i) => i.quantity > 0),
        })),

      removeItem: (menuItemId) =>
        set((state) => ({
          items: state.items.filter((i) => i.menuItemId !== menuItemId),
        })),

      clearCart: () => set({ items: [], notes: "" }),
      setNotes: (notes) => set({ notes }),
      setGuestAlias: (guestAlias) => set({ guestAlias }),
      toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
    }),
    {
      name: "byte-brew-cart-v1",
    }
  )
);

export function getOrCreateDeviceHash(): string {
  if (typeof window === "undefined") return "ssr-device";
  const key = "bb_device_hash_v1";
  let hash = window.localStorage.getItem(key);
  if (!hash) {
    const raw =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    hash = `dev_${raw.replace(/[^a-zA-Z0-9]/g, "").slice(0, 24)}`;
    window.localStorage.setItem(key, hash);
  }
  return hash;
}
