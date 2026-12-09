"use client";

import { useState } from "react";
import { Plus, Utensils } from "lucide-react";
import { Card, CardTitle, Notice, btn, field } from "@/components/manage/StaffUI";
import { MAX_ITEM_PRICE_TAKA, formatTaka } from "@/lib/money";

export interface AdminMenuItem {
  id: string;
  name: string;
  nameBn: string | null;
  category: string;
  pricePoisha: number;
  emoji: string;
  prepType: string;
  basePrepMinutes: number;
  station: string;
  stockQuantity: number | null;
  isAvailable: boolean;
  soldOut: boolean;
}

type Station = "MAIN_KITCHEN" | "GRILL" | "FRYER" | "BEVERAGE";

async function errorFrom(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => ({}));
  return data.error || `${fallback} (error ${res.status}).`;
}

/** Add dishes, switch them on/off and restock them. Every server error is shown. */
export function MenuAdminCard({ items, onChanged }: { items: AdminMenuItem[]; onChanged: () => void }) {
  const [newName, setNewName] = useState("");
  const [newNameBn, setNewNameBn] = useState("");
  const [newCategory, setNewCategory] = useState("Quick Bites");
  const [newPrice, setNewPrice] = useState("450");
  const [newPrepType, setNewPrepType] = useState<"PRE_COOKED" | "COOK_ON_DEMAND">("COOK_ON_DEMAND");
  const [newPrepMin, setNewPrepMin] = useState("9");
  const [newStation, setNewStation] = useState<Station>("MAIN_KITCHEN");
  const [newStock, setNewStock] = useState("10");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const updateStock = async (item: AdminMenuItem, payload: { isAvailable?: boolean; stockQuantity?: number | null }) => {
    setError(null);
    setSaved(null);
    try {
      const res = await fetch(`/api/admin/menu/${item.id}/stock`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) setError(await errorFrom(res, `Couldn't update ${item.name}`));
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    }
    onChanged();
  };

  const addMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError(null);
    setSaved(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          nameBn: newNameBn || undefined,
          category: newCategory,
          priceTaka: Number(newPrice),
          prepType: newPrepType,
          basePrepMinutes: Number(newPrepMin),
          station: newStation,
          stockQuantity: newStock.trim() === "" ? null : Number(newStock),
        }),
      });
      if (!res.ok) {
        setError(await errorFrom(res, "Couldn't add the dish"));
        return;
      }
      setSaved(`${newName.trim()} was added to the menu.`);
      setNewName("");
      setNewNameBn("");
      onChanged();
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card id="menu-admin" className="scroll-mt-24">
      <CardTitle Icon={Utensils} title="Menu & stock" aside={`${items.length} dishes`} />

      <form onSubmit={addMenuItem} className="rounded-2xl bg-cream border-2 border-dashed border-ink/20 p-4 mb-5 space-y-3">
        <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55">Add a dish</div>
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
            placeholder="বাংলা নাম (optional)"
            value={newNameBn}
            onChange={(e) => setNewNameBn(e.target.value)}
            aria-label="Bangla name (optional)"
            className={`${field} col-span-2 font-bangla`}
          />
          <input
            type="text"
            placeholder="Category"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            aria-label="Category"
            className={field}
          />
          <label className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/50 text-sm" aria-hidden>
              ৳
            </span>
            <input
              type="number"
              step="1"
              min={1}
              max={MAX_ITEM_PRICE_TAKA}
              placeholder="Price"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              aria-label="Price in taka"
              className={`${field} font-mono-num pl-7 w-full`}
            />
          </label>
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
            onChange={(e) => setNewStation(e.target.value as Station)}
            aria-label="Station"
            className={field}
          >
            <option value="MAIN_KITCHEN">Main kitchen</option>
            <option value="GRILL">Grill</option>
            <option value="FRYER">Fryer</option>
            <option value="BEVERAGE">Beverage</option>
          </select>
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
          <button type="submit" disabled={busy} className={`${btn.primary} col-span-2 sm:col-span-1`}>
            <Plus className="w-4 h-4" /> {busy ? "Adding…" : "Add"}
          </button>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {saved && <Notice tone="ok">{saved}</Notice>}
      </form>

      <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 divide-y divide-ink/10 md:divide-y-0">
        {items.map((item) => {
          const onMenu = item.isAvailable && !item.soldOut;
          return (
            <li key={item.id} className="py-3 md:border-b md:border-ink/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`text-2xl ${onMenu ? "" : "grayscale opacity-50"}`} aria-hidden>
                  {item.emoji}
                </span>
                <div className="min-w-0">
                  <div className="font-condensed uppercase text-base leading-tight tracking-wide truncate">{item.name}</div>
                  {item.nameBn && <div className="font-bangla text-xs text-ink/60 truncate">{item.nameBn}</div>}
                  <div className="font-mono-num text-[10px] uppercase tracking-wider text-ink/55">
                    {formatTaka(item.pricePoisha)} · {item.prepType === "PRE_COOKED" ? "ready-made" : "to order"} ·{" "}
                    {item.basePrepMinutes}m{item.soldOut ? " · sold out" : ""}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.stockQuantity !== null && (
                  <button
                    type="button"
                    onClick={() => void updateStock(item, { stockQuantity: (item.stockQuantity ?? 0) + 5 })}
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
                  onClick={() => void updateStock(item, { isAvailable: !item.isAvailable })}
                  className={`w-16 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                    item.isAvailable ? "bg-emerald-400 text-cream" : "bg-tomato text-cream"
                  }`}
                >
                  {item.isAvailable ? "On" : "86'd"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
