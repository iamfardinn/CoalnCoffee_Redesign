"use client";

import { useState } from "react";
import { Swords, Tv } from "lucide-react";
import { Card, CardTitle, Notice, btn, field } from "@/components/manage/StaffUI";
import { formatTaka, poishaToTaka } from "@/lib/money";

/** Manager sets the prize for winning a table duel: % off the bill, with a cap. */
export function ArcadePrizeCard({
  percent,
  maxPoisha,
  onSaved,
}: {
  percent: number;
  maxPoisha: number;
  onSaved: () => void;
}) {
  const [pct, setPct] = useState(String(percent));
  const [cap, setCap] = useState(String(poishaToTaka(maxPoisha)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch("/api/admin/arcade-prize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ percent: Number(pct), maxTaka: Number(cap || 0) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Couldn't save (error ${res.status}).`);
        return;
      }
      setOk(
        data.duelDiscountPercent > 0
          ? `Saved: winners get ${data.duelDiscountPercent}% off${data.duelDiscountMaxPoisha > 0 ? `, up to ${formatTaka(data.duelDiscountMaxPoisha)}` : ""}.`
          : "Saved: duels have no prize now."
      );
      onSaved();
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card as="form" onSubmit={save} className="space-y-3">
      <CardTitle Icon={Swords} title="Arcade duel prize" />
      <p className="text-sm text-ink/65 leading-relaxed -mt-1">
        Tables can challenge each other to a 90-second Rickshaw Rush duel. The winning table gets this discount
        when the waiter closes its bill (one prize per bill). Set 0% to switch the prize off.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55">Discount %</span>
          <input
            type="number"
            min={0}
            max={30}
            value={pct}
            onChange={(e) => setPct(e.target.value)}
            className={`${field} font-mono-num w-24 mt-1.5 block`}
          />
        </label>
        <label className="block">
          <span className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55">Most off one bill (৳)</span>
          <input
            type="number"
            min={0}
            max={5000}
            step={10}
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            className={`${field} font-mono-num w-32 mt-1.5 block`}
          />
        </label>
        <button type="submit" disabled={saving} className={btn.primary}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      <p className="text-xs text-ink/50">
        0 in the second box means no cap. The prize changes how much guests pay: check it with your accounts before
        you switch it on.
      </p>
      <a href="/tv" target="_blank" rel="noreferrer" className={`${btn.outline} w-fit`}>
        <Tv className="w-4 h-4" /> Open the café TV screen
      </a>
      {error && <Notice tone="error">{error}</Notice>}
      {ok && <Notice tone="ok">{ok}</Notice>}
    </Card>
  );
}
