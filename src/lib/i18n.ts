"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useCartStore } from "@/store/useCartStore";

/**
 * Guest-facing words in English and Bangla. Staff screens stay in English.
 * Add a key here, then use `const t = useT(); t("key")` in a guest component.
 */
export type Lang = "en" | "bn";

const DICT = {
  menu: { en: "Menu", bn: "মেনু" },
  addToBasket: { en: "Add", bn: "যোগ করুন" },
  soldOut: { en: "Sold out", bn: "শেষ হয়ে গেছে" },
  yourBasket: { en: "Your basket", bn: "আপনার ঝুড়ি" },
  viewBasket: { en: "View basket", bn: "ঝুড়ি দেখুন" },
  subtotal: { en: "Subtotal", bn: "সাবটোটাল" },
  total: { en: "Total", bn: "মোট" },
  placeOrder: { en: "Place order", bn: "অর্ডার দিন" },
  sending: { en: "Sending…", bn: "পাঠানো হচ্ছে…" },
  tableCode: { en: "Table code", bn: "টেবিল কোড" },
  tableCodeHelp: {
    en: "Ask your waiter for the 4-digit table code.",
    bn: "ওয়েটারের কাছ থেকে ৪ সংখ্যার টেবিল কোড নিন।",
  },
  notes: { en: "Notes for the kitchen", bn: "রান্নাঘরের জন্য নোট" },
  yourOrders: { en: "Your orders", bn: "আপনার অর্ডার" },
  readyIn: { en: "Ready in about", bn: "প্রস্তুত হতে প্রায়" },
  minutes: { en: "min", bn: "মিনিট" },
  scanToOrder: {
    en: "Scan the QR code on your table to send your order.",
    bn: "অর্ডার পাঠাতে আপনার টেবিলের QR কোড স্ক্যান করুন।",
  },
  backToTable: { en: "Back to your table", bn: "আপনার টেবিলে ফিরে যান" },
  table: { en: "Table", bn: "টেবিল" },
  networkProblem: {
    en: "Couldn't reach the café. Check your connection and try again.",
    bn: "ক্যাফের সাথে যোগাযোগ হচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।",
  },
  language: { en: "বাংলা", bn: "English" },
} as const;

export type DictKey = keyof typeof DICT;

export function translate(lang: Lang, key: DictKey): string {
  return DICT[key][lang];
}

const noopSubscribe = () => () => {};

/**
 * The guest's chosen language (saved on the phone). The server and the first
 * browser render always use English, so the HTML matches; the saved choice
 * takes over right after.
 */
export function useLang(): Lang {
  const lang = useCartStore((s) => s.lang);
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return hydrated ? lang : "en";
}

export function useT() {
  const lang = useLang();
  // Stable between renders (changes only with the language), so it is safe in effect deps
  return useCallback((key: DictKey) => translate(lang, key), [lang]);
}

/** Small button that switches the guest screens between English and বাংলা. */
export function useLangToggle() {
  const lang = useLang();
  const setLang = useCartStore((s) => s.setLang);
  return { lang, label: translate(lang, "language"), toggle: () => setLang(lang === "en" ? "bn" : "en") };
}

/** The dish name in the guest's language, falling back to English. */
export function dishName(item: { name: string; nameBn?: string | null }, lang: Lang): string {
  return lang === "bn" && item.nameBn ? item.nameBn : item.name;
}
