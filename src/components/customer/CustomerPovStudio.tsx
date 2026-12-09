"use client";

import { useState } from "react";
import Link from "next/link";
import { BackButton } from "@/components/BackButton";
import { motion } from "framer-motion";
import {
  BellRing,
  ExternalLink,
  Gamepad2,
  KeyRound,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Utensils,
} from "lucide-react";

interface TableOption {
  id: string;
  tableNumber: string;
  qrSlug: string;
  zone: string;
}

export function CustomerPovStudio({ tables }: { tables: TableOption[] }) {
  const [selectedSlug, setSelectedSlug] = useState(tables[0]?.qrSlug || "table-1");
  const [iframeReloadKey, setIframeReloadKey] = useState(0);

  const features = [
    {
      icon: Smartphone,
      title: "1. Name & number",
      desc: "Scanning the table QR first asks for the guest's name and phone number, then opens the café homepage.",
      color: "text-emerald-300",
    },
    {
      icon: Utensils,
      title: "2. Order from the homepage",
      desc: "The menu on the homepage gets Add buttons and a basket. Stock and ETAs update live.",
      color: "text-orange-300",
    },
    {
      icon: KeyRound,
      title: "3. Table code books the table",
      desc: "At checkout the guest enters the 4-digit table code from a waiter. Only waiters and managers can see it.",
      color: "text-amber-300",
    },
    {
      icon: ShieldCheck,
      title: "4. Waiter confirms",
      desc: "The order waits on the Waiter Floor until a waiter confirms the guest is at the table. Then the kitchen sees it.",
      color: "text-cyan-300",
    },
    {
      icon: Gamepad2,
      title: "5. Live progress & arcade",
      desc: "A progress button follows each order: sent, confirmed, cooking, ready, served. Games while they wait.",
      color: "text-pink-300",
    },
    {
      icon: BellRing,
      title: "6. Bill closed",
      desc: "When the waiter closes the bill, the guest's phone signs out and the table gets a new code.",
      color: "text-emerald-300",
    },
  ];
  return (
    <div className="min-h-screen max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Pure Customer Panel Header */}
      <header className="rounded-3xl bg-slate-900/90 border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackButton href="/admin" label="Back to admin" compact />
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display font-bold text-lg sm:text-xl text-white">
                Guest Experience Preview
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[10px] font-bold uppercase">
                Manager Tool
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Pick a table to see exactly what seated guests see: ordering, live ETAs &amp; retro arcade.
            </p>
          </div>
        </div>

        <Link
          href={`/t/${selectedSlug}`}
          className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow hover:bg-amber-300 transition"
        >
          <ExternalLink className="w-3.5 h-3.5" /> Open Fullscreen Mobile View
        </Link>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Phone Viewport */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div className="w-full max-w-[404px] mb-3 flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-900/90 border border-white/10">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <QrCode className="w-4 h-4 text-amber-400 shrink-0 mr-1" />
              {tables.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedSlug(t.qrSlug);
                    setIframeReloadKey((k) => k + 1);
                  }}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    selectedSlug === t.qrSlug
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-800 text-slate-300 hover:text-white"
                  }`}
                >
                  {t.tableNumber}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setIframeReloadKey((k) => k + 1)}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white shrink-0"
              title="Reload Table Session"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative w-full max-w-[404px] rounded-[44px] bg-[#3d2016] p-3 border-[4px] border-[#5e4033] shadow-[0_25px_70px_rgba(74,28,12,0.35)]"
          >
            <div className="mx-auto w-28 h-5 rounded-full bg-slate-900 border border-white/5 mb-2 flex items-center justify-center">
              <div className="w-10 h-1.5 rounded-full bg-slate-700" />
            </div>

            <div className="rounded-[32px] overflow-hidden bg-[#f6ede2] border border-white/10 h-[720px]">
              <iframe
                key={`${selectedSlug}-${iframeReloadKey}`}
                src={`/t/${selectedSlug}`}
                title="Customer Mobile Ordering View"
                className="w-full h-full border-0"
              />
            </div>
          </motion.div>
        </div>

        {/* Customer-Only Walkthrough */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-3xl bg-slate-900/85 border border-white/10 p-5">
            <h2 className="font-display font-bold text-base text-white mb-1">
              Customer Journey &amp; Features
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              This view is strictly isolated to the guest experience. Staff and kitchen controls live in their own separate Kitchen and Admin panels.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {features.map((f) => (
                <div
                  key={f.title}
                  className="rounded-2xl bg-slate-950/80 border border-white/10 p-3.5"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <f.icon className={`w-4 h-4 ${f.color}`} />
                    <h3 className="font-display font-bold text-xs text-white">
                      {f.title}
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
