"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Phone, User } from "lucide-react";
import { Wordmark } from "@/components/brand/Brand";

export interface GuestProfile {
  guestName: string;
  guestPhone: string;
}

const GUEST_KEY = "bb_guest_v1";

/** 7–15 digits, optionally starting with +, spaces and dashes allowed (same rule as the server). */
export function isValidPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^\+?[0-9\s-]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

/** The name and number this phone gave last time, if any. */
export function readSavedGuest(): GuestProfile | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(GUEST_KEY) || "null");
    const guestName = typeof saved?.guestName === "string" ? saved.guestName.trim() : "";
    const guestPhone = typeof saved?.guestPhone === "string" ? saved.guestPhone.trim() : "";
    if (!guestName || !isValidPhone(guestPhone)) return null;
    return { guestName, guestPhone };
  } catch {
    return null;
  }
}

export function saveGuest(profile: GuestProfile) {
  try {
    window.localStorage.setItem(GUEST_KEY, JSON.stringify(profile));
  } catch {
    // private mode: just don't remember
  }
}

export function GuestShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-svh bg-ink flex flex-col items-center justify-center p-6 text-center bg-[radial-gradient(ellipse_at_70%_40%,rgba(227,120,30,0.28),transparent_60%)]">
      {children}
    </div>
  );
}

/** "Welcome! Who's ordering?": the first screen a guest sees. */
export function GuestDetails({
  restaurantName,
  tableNumber,
  onSubmit,
}: {
  restaurantName: string;
  /** Shown as a chip when the guest came in through a table QR */
  tableNumber?: string;
  onSubmit: (profile: GuestProfile) => Promise<{ ok: boolean; error?: string; field?: string }>;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Returning guest on this phone: fill in what they used last time
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = JSON.parse(window.localStorage.getItem(GUEST_KEY) || "null");
        if (saved?.guestName) setName(String(saved.guestName));
        if (saved?.guestPhone) setPhone(String(saved.guestPhone));
      } catch {
        // nothing saved
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const guestName = name.trim().replace(/\s+/g, " ");
    if (!guestName) return setError({ message: "Please tell us your name.", field: "name" });
    if (!isValidPhone(phone)) {
      return setError({ message: "Please enter a valid phone number (7 to 15 digits).", field: "phone" });
    }
    setError(null);
    setBusy(true);
    const profile = { guestName, guestPhone: phone.trim() };
    const result = await onSubmit(profile);
    setBusy(false);
    if (result.ok) saveGuest(profile);
    else setError({ message: result.error || "Something went wrong. Please try again.", field: result.field });
  };

  return (
    <GuestShell>
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="w-full max-w-sm text-left space-y-6"
        noValidate
      >
        <div className="space-y-3">
          <Wordmark name={restaurantName} className="text-cream! text-3xl" ampClassName="text-mustard-400" />
          {tableNumber && (
            <span className="inline-flex px-3 py-1 rounded-full bg-tomato text-cream text-xs font-bold uppercase tracking-wider">
              Table {tableNumber}
            </span>
          )}
          <h1 className="font-display font-bold text-4xl text-cream leading-tight">
            Welcome! Who&apos;s ordering?
          </h1>
          <p className="text-sm text-cream/70">
            So your waiter knows who&apos;s who, and can call you if something&apos;s up.
          </p>
        </div>

        <label className="block">
          <span className="text-xs font-bold uppercase tracking-wider text-mustard-400">Your name</span>
          <span className="mt-1.5 flex items-center gap-2 px-4 rounded-full bg-cream focus-within:ring-2 focus-within:ring-cream/35">
            <User className="w-4 h-4 text-ink/50" aria-hidden />
            <input
              type="text"
              autoComplete="given-name"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={error?.field === "name"}
              placeholder="e.g. Sara"
              className="flex-1 py-3.5 bg-transparent text-ink placeholder:text-ink/40 focus:outline-none"
            />
          </span>
        </label>

        <label className="block">
          <span className="text-xs font-bold uppercase tracking-wider text-mustard-400">Phone number</span>
          <span className="mt-1.5 flex items-center gap-2 px-4 rounded-full bg-cream focus-within:ring-2 focus-within:ring-cream/35">
            <Phone className="w-4 h-4 text-ink/50" aria-hidden />
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={24}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-invalid={error?.field === "phone"}
              placeholder="e.g. 01712 345678"
              className="flex-1 py-3.5 bg-transparent text-ink placeholder:text-ink/40 focus:outline-none"
            />
          </span>
        </label>

        {error && (
          <p role="alert" className="text-sm font-bold text-mustard-300">
            {error.message}
          </p>
        )}

        <motion.button
          type="submit"
          disabled={busy}
          whileTap={{ scale: 0.97 }}
          className="w-full py-4 rounded-full bg-tomato text-cream font-bold uppercase tracking-wider text-sm flex items-center justify-center gap-2 hover:bg-tomato-dark disabled:opacity-60 transition-colors shadow-[0_14px_30px_-10px_rgba(214,47,36,0.8)]"
        >
          {busy ? "Opening the menu…" : (
            <>
              See the menu <ArrowRight className="w-4 h-4" />
            </>
          )}
        </motion.button>
      </motion.form>
    </GuestShell>
  );
}
