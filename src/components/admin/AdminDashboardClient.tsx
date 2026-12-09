"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { StaffAccountsPanel } from "@/components/admin/StaffAccountsPanel";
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
  Plus,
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
  };
  metrics: {
    activeOrdersCount: number;
    totalRevenue: number;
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
  menuItems: Array<{
    id: string;
    name: string;
    category: string;
    price: number;
    emoji: string;
    prepType: string;
    basePrepMinutes: number;
    station: string;
    stockQuantity: number | null;
    isAvailable: boolean;
  }>;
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

  // Add menu item form
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("Quick Bites");
  const [newPrice, setNewPrice] = useState("8.50");
  const [newPrepType, setNewPrepType] = useState<"PRE_COOKED" | "COOK_ON_DEMAND">("COOK_ON_DEMAND");
  const [newPrepMin, setNewPrepMin] = useState("9");
  const [newStation, setNewStation] = useState<"MAIN_KITCHEN" | "GRILL" | "FRYER" | "BEVERAGE">("MAIN_KITCHEN");
  const [newStock, setNewStock] = useState("10");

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

  const updateStock = async (
    itemId: string,
    payload: { isAvailable?: boolean; stockQuantity?: number | null }
  ) => {
    await fetch(`/api/admin/menu/${itemId}/stock`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    loadData();
  };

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

  const addMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await fetch("/api/admin/menu", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newName,
        category: newCategory,
        price: Number(newPrice),
        prepType: newPrepType,
        basePrepMinutes: Number(newPrepMin),
        station: newStation,
        stockQuantity: newStock.trim() === "" ? null : Number(newStock),
      }),
    });
    setNewName("");
    loadData();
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
        <StatTile label="Recent revenue" value={`$${data.metrics.totalRevenue.toFixed(2)}`} Icon={Utensils} />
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

      {/* Menu & stock */}
      <Card id="menu-admin" className="scroll-mt-24">
        <CardTitle Icon={Utensils} title="Menu & stock" aside={`${data.menuItems.length} dishes`} />

        <form onSubmit={addMenuItem} className="rounded-2xl bg-cream border-2 border-dashed border-ink/20 p-4 mb-5">
          <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55 mb-3">Add a dish</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            <input
              type="text"
              placeholder="Dish name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
              aria-label="Dish name"
              className={`${field} col-span-2`}
            />
            <input
              type="text"
              placeholder="Category"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              aria-label="Category"
              className={field}
            />
            <input
              type="number"
              step="0.25"
              placeholder="Price"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              aria-label="Price"
              className={`${field} font-mono-num`}
            />
            <select
              value={newPrepType}
              onChange={(e) => setNewPrepType(e.target.value as "PRE_COOKED" | "COOK_ON_DEMAND")}
              aria-label="How it's made"
              className={field}
            >
              <option value="COOK_ON_DEMAND">Cooked to order</option>
              <option value="PRE_COOKED">Ready-made</option>
            </select>
            <select
              value={newStation}
              onChange={(e) => setNewStation(e.target.value as "MAIN_KITCHEN" | "GRILL" | "FRYER" | "BEVERAGE")}
              aria-label="Station"
              className={field}
            >
              <option value="MAIN_KITCHEN">Main kitchen</option>
              <option value="GRILL">Grill</option>
              <option value="FRYER">Fryer</option>
              <option value="BEVERAGE">Beverage</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                placeholder="Min"
                value={newPrepMin}
                onChange={(e) => setNewPrepMin(e.target.value)}
                aria-label="Prep minutes"
                title="Prep minutes"
                className={`${field} font-mono-num px-2`}
              />
              <input
                type="number"
                placeholder="Stock"
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                aria-label="Stock (blank for unlimited)"
                title="Leave blank for unlimited"
                className={`${field} font-mono-num px-2`}
              />
            </div>
            <button type="submit" className={`${btn.primary} col-span-2 sm:col-span-1`}>
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>
        </form>

        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 divide-y divide-ink/10 md:divide-y-0">
          {data.menuItems.map((item) => (
            <li key={item.id} className="py-3 md:border-b md:border-ink/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`text-2xl ${item.isAvailable ? "" : "grayscale opacity-50"}`} aria-hidden>
                  {item.emoji}
                </span>
                <div className="min-w-0">
                  <div className="font-condensed uppercase text-base leading-tight tracking-wide truncate">{item.name}</div>
                  <div className="font-mono-num text-[10px] uppercase tracking-wider text-ink/55">
                    ${item.price.toFixed(2)} · {item.prepType === "PRE_COOKED" ? "ready-made" : "to order"} ·{" "}
                    {item.basePrepMinutes}m
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.stockQuantity !== null && (
                  <button
                    type="button"
                    onClick={() => updateStock(item.id, { stockQuantity: (item.stockQuantity ?? 0) + 5 })}
                    title="Restock +5"
                    className="px-2 py-1 rounded-lg bg-ink/[0.06] font-mono-num text-[10px] font-bold hover:bg-ink hover:text-cream transition-colors"
                  >
                    {item.stockQuantity} <span className="opacity-60">+5</span>
                  </button>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.isAvailable}
                  onClick={() => updateStock(item.id, { isAvailable: !item.isAvailable })}
                  className={`w-16 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                    item.isAvailable ? "bg-emerald-400 text-cream" : "bg-tomato text-cream"
                  }`}
                >
                  {item.isAvailable ? "On" : "86'd"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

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

        <Card>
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
