"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { StaffAccountsPanel } from "@/components/admin/StaffAccountsPanel";
import { MenuAdminCard, type AdminMenuItem } from "@/components/admin/MenuAdminCard";
import { ArcadePrizeCard } from "@/components/admin/ArcadePrizeCard";
import { formatTaka } from "@/lib/money";
import {
  Card,
  CardTitle,
  Notice,
  PageHead,
  PanelLoading,
  Pill,
  StatTile,
  TableTag,
  btn,
  field,
} from "@/components/manage/StaffUI";
import QRCode from "qrcode";
import {
  Activity,
  Copy,
  ExternalLink,
  Eye,
  QrCode,
  ShieldCheck,
  Timer,
  ShieldOff,
  Trophy,
  Utensils,
} from "lucide-react";

interface AdminOverview {
  restaurant: {
    id: string;
    name: string;
    tagline: string;
    rushMode: boolean;
    idleUnlockMinutes: number;
    duelDiscountPercent: number;
    duelDiscountMaxPoisha: number;
  };
  metrics: {
    activeOrdersCount: number;
    /** Bills paid today (Dhaka time), in poisha */
    todayRevenuePoisha: number;
    todayBills: number;
    outOfStockCount: number;
    activeSessionsCount: number;
  };
  tables: Array<{
    id: string;
    tableNumber: string;
    qrSlug: string;
    seats: number;
    zone: string;
    isActive: boolean;
    isBooked: boolean;
    otp: string | null;
    totalOrders: number;
  }>;
  menuItems: AdminMenuItem[];
  todayScores: Array<{
    id: string;
    tableNumber: string;
    guestAlias: string;
    game: string;
    score: number;
  }>;
}

export function AdminDashboardClient() {
  const router = useRouter();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [idleMinutes, setIdleMinutes] = useState("10");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);


  const loadData = useCallback(async () => {
    const res = await fetch("/api/admin/overview");
    if (res.status === 401 || res.status === 403) {
      router.replace("/admin/login");
      return;
    }
    if (!res.ok) return;
    const json: AdminOverview = await res.json();
    setData(json);
    setIdleMinutes(String(json.restaurant.idleUnlockMinutes));

    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const generated: Record<string, string> = {};
    for (const t of json.tables) {
      try {
        generated[t.qrSlug] = await QRCode.toDataURL(`${origin}/t/${t.qrSlug}`, {
          width: 200,
          margin: 1,
          color: { dark: "#090b10", light: "#ffffff" },
        });
      } catch {
        // ignore
      }
    }
    setQrImages(generated);
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsError(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idleUnlockMinutes: Number(idleMinutes) }),
      });
      if (!res.ok) {
        setSettingsError("Pick a number of minutes between 3 and 60.");
        return;
      }
      await loadData();
    } finally {
      setSavingSettings(false);
    }
  };

  if (!data) {
    return <PanelLoading label="Loading the admin panel" />;
  }

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Manager console"
        title="Admin"
        subtitle="Tables and their codes, QR codes, the menu and stock, and who can sign in."
      >
        <Link href="/admin/guest-preview" className={btn.outline}>
          <Eye className="w-4 h-4" /> Guest preview
        </Link>
      </PageHead>

      {/* Jump links */}
      <nav className="flex gap-2 overflow-x-auto no-scrollbar -mt-2" aria-label="Admin sections">
        {[
          ["#tables", "Tables & QR"],
          ["#menu-admin", "Menu & stock"],
          ["#staff", "Staff"],
          ["#settings", "Settings"],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="shrink-0 px-3 py-1.5 rounded-full bg-ink/[0.06] text-[11px] font-bold uppercase tracking-wider text-ink/70 hover:bg-ink hover:text-cream transition-colors"
          >
            {label}
          </a>
        ))}
      </nav>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Open orders" value={data.metrics.activeOrdersCount} Icon={Activity} tone={data.metrics.activeOrdersCount > 0 ? "mustard" : "ink"} />
        <StatTile label="Guests signed in" value={data.metrics.activeSessionsCount} Icon={ShieldCheck} />
        <StatTile label="Paid today" value={formatTaka(data.metrics.todayRevenuePoisha)} Icon={Utensils} />
        <StatTile label="86'd items" value={data.metrics.outOfStockCount} Icon={ShieldOff} tone={data.metrics.outOfStockCount > 0 ? "tomato" : "ink"} />
      </div>

      {/* Tables & QR codes */}
      <Card id="tables" className="scroll-mt-24">
        <CardTitle Icon={QrCode} title="Tables & QR codes" aside="Print each table's QR; the code is what the waiter reads out" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {data.tables.map((t) => (
            <div key={t.id} className="rounded-2xl bg-cream border-2 border-ink/10 p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <TableTag size="lg">{t.tableNumber}</TableTag>
                <Pill className={t.isBooked ? "bg-tomato text-cream" : "bg-emerald-400/15 text-emerald-400"}>
                  {t.isBooked ? "Booked" : "Free"}
                </Pill>
              </div>
              <div className="flex items-center justify-between font-mono-num text-[10px] uppercase tracking-wider text-ink/55">
                <span>
                  {t.zone} · {t.seats} seats
                </span>
              </div>

              {qrImages[t.qrSlug] ? (
                <div className="bg-white p-2 rounded-xl w-fit mx-auto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrImages[t.qrSlug]} alt={`QR code for table ${t.tableNumber}`} className="w-28 h-28" />
                </div>
              ) : (
                <div className="w-32 h-32 mx-auto rounded-xl bg-ink/5" />
              )}

              {t.otp && (
                <div className="rounded-xl bg-ink text-cream px-3 py-2 flex items-center justify-between">
                  <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-cream/55">Code</span>
                  <span className="font-mono-num font-bold text-xl tracking-[0.25em] text-mustard-400">{t.otp}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <Link href={`/t/${t.qrSlug}`} className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-ink hover:text-tomato">
                  Open <ExternalLink className="w-3 h-3" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`${window.location.origin}/t/${t.qrSlug}`);
                    setCopiedSlug(t.qrSlug);
                    setTimeout(() => setCopiedSlug(null), 1500);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-ink/60 hover:text-ink"
                >
                  <Copy className="w-3 h-3" /> {copiedSlug === t.qrSlug ? "Copied" : "Copy link"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <MenuAdminCard items={data.menuItems} onChanged={() => void loadData()} />

      <div id="staff" className="scroll-mt-24">
        <StaffAccountsPanel />
      </div>

      {/* Settings + arcade */}
      <div id="settings" className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card as="form" onSubmit={saveSettings} className="space-y-3">
          <CardTitle Icon={Timer} title="Table codes" />
          <p className="text-sm text-ink/65 leading-relaxed -mt-1">
            Every table has a 4-digit code that waiters give to guests. Guests enter it with their first order,
            which books the table. Closing the bill gives the table a new code.
          </p>
          <label className="block">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55">
              New code for a quiet free table after (minutes)
            </span>
            <div className="mt-1.5 flex gap-2">
              <input
                type="number"
                min={3}
                max={60}
                value={idleMinutes}
                onChange={(e) => setIdleMinutes(e.target.value)}
                className={`${field} font-mono-num w-28`}
              />
              <button type="submit" disabled={savingSettings} className={btn.primary}>
                {savingSettings ? "Saving…" : "Save"}
              </button>
            </div>
            <span className="block mt-1.5 text-xs text-ink/50">
              If guests get a code but leave without ordering, it stops working after this long. 5–10 minutes suits most days.
            </span>
          </label>
          {settingsError && <Notice tone="error">{settingsError}</Notice>}
        </Card>

        <ArcadePrizeCard
          key={`${data.restaurant.duelDiscountPercent}-${data.restaurant.duelDiscountMaxPoisha}`}
          percent={data.restaurant.duelDiscountPercent}
          maxPoisha={data.restaurant.duelDiscountMaxPoisha}
          onSaved={() => void loadData()}
        />

        <Card className="lg:col-span-2">
          <CardTitle Icon={Trophy} title="Arcade leaders" aside="Today" />
          {data.todayScores.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink/50">No scores yet today.</p>
          ) : (
            <ol className="space-y-1.5 max-h-56 overflow-y-auto">
              {data.todayScores.map((s, i) => (
                <li key={s.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-cream text-sm">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full font-mono-num text-[11px] font-bold flex items-center justify-center ${
                        i === 0 ? "bg-mustard-400 text-ink" : "bg-ink/10 text-ink/60"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span className="font-mono-num font-bold truncate">{s.guestAlias}</span>
                    <span className="font-mono-num text-[10px] uppercase text-ink/50">
                      {s.tableNumber} · {s.game}
                    </span>
                  </span>
                  <span className="font-condensed text-xl text-tomato">{s.score}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
