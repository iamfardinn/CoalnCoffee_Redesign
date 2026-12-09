"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Power, Trash2, UserPlus, Users } from "lucide-react";
import { Card, CardTitle, Notice, Pill, btn, field } from "@/components/manage/StaffUI";

interface StaffRow {
  id: string;
  name: string;
  username: string;
  role: "MANAGER" | "WAITER" | "KITCHEN";
  isActive: boolean;
}

const ROLE_NAME: Record<StaffRow["role"], string> = { MANAGER: "Manager", WAITER: "Waiter", KITCHEN: "Kitchen" };
const ROLE_CHIP: Record<StaffRow["role"], string> = {
  MANAGER: "bg-ink text-cream",
  WAITER: "bg-mustard-400 text-ink",
  KITCHEN: "bg-tomato text-cream",
};

/** Manager-only panel: add staff, switch accounts on/off, reset passwords, delete. */
export function StaffAccountsPanel() {
  const router = useRouter();
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRow["role"]>("WAITER");

  const [resetFor, setResetFor] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/staff", { cache: "no-store" });
    if (res.status === 401) {
      router.replace("/admin/login");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setRows(data.staff);
      setCurrentId(data.currentStaffId);
    } else {
      setError(data.error || "Couldn't load staff accounts.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  const call = async (url: string, init: RequestInit, success: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "That didn't work. Please try again.");
        return false;
      }
      setNotice(success);
      await load();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const addStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await call(
      "/api/admin/staff",
      { method: "POST", body: JSON.stringify({ name, username, password, role }) },
      `Account created for ${name}.`
    );
    if (ok) {
      setName("");
      setUsername("");
      setPassword("");
      setRole("WAITER");
    }
  };

  const submitReset = async (row: StaffRow) => {
    const ok = await call(
      `/api/admin/staff/${row.id}`,
      { method: "PATCH", body: JSON.stringify({ password: resetPassword }) },
      `New password set for ${row.name}.${row.id === currentId ? "" : " They've been signed out."}`
    );
    if (ok) {
      setResetFor(null);
      setResetPassword("");
    }
  };

  return (
    <Card>
      <CardTitle Icon={Users} title="Staff accounts" aside={`${rows.length} account${rows.length === 1 ? "" : "s"}`} />
      <p className="text-sm text-ink/65 leading-relaxed -mt-1 mb-4">
        Waiters open the floor (table codes, confirming and serving orders, closing bills). Kitchen accounts open
        only the kitchen display. Managers can open everything. Switching someone off or resetting their password
        signs them out on every device.
      </p>

      <form onSubmit={addStaff} className="rounded-2xl bg-cream border-2 border-dashed border-ink/20 p-4 mb-4">
        <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/55 mb-3">Add an account</div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <input className={field} placeholder="Full name" aria-label="Full name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          <input
            className={field}
            placeholder="Username"
            aria-label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            spellCheck={false}
            required
            minLength={3}
            maxLength={40}
          />
          <input
            className={field}
            type="password"
            placeholder="Password (8+)"
            aria-label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            required
            minLength={8}
          />
          <select className={field} aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as StaffRow["role"])}>
            <option value="WAITER">Waiter</option>
            <option value="KITCHEN">Kitchen staff</option>
            <option value="MANAGER">Manager</option>
          </select>
          <button type="submit" disabled={busy} className={`${btn.primary} col-span-2 sm:col-span-1`}>
            <UserPlus className="w-4 h-4" /> Add
          </button>
        </div>
      </form>

      <div className="space-y-2 mb-3">
        {error && <Notice tone="error">{error}</Notice>}
        {notice && <Notice tone="ok">{notice}</Notice>}
      </div>

      <ul className="divide-y divide-ink/10">
        {rows.map((row) => {
          const isSelf = row.id === currentId;
          return (
            <li key={row.id} className="py-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-10 h-10 rounded-xl font-condensed text-lg flex items-center justify-center shrink-0 ${
                      row.isActive ? "bg-ink text-mustard-400" : "bg-ink/10 text-ink/40"
                    }`}
                    aria-hidden
                  >
                    {row.name.trim().charAt(0).toUpperCase() || "?"}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">
                      {row.name} {isSelf && <span className="font-mono-num text-[10px] uppercase text-ink/45">(you)</span>}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="font-mono-num text-[11px] text-ink/55">@{row.username}</span>
                      <Pill className={ROLE_CHIP[row.role]}>{ROLE_NAME[row.role]}</Pill>
                      {!row.isActive && <Pill className="bg-rose-400/15 text-rose-400">Off</Pill>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetFor(resetFor === row.id ? null : row.id);
                      setResetPassword("");
                    }}
                    className={btn.ghost}
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Password
                  </button>
                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          call(
                            `/api/admin/staff/${row.id}`,
                            { method: "PATCH", body: JSON.stringify({ isActive: !row.isActive }) },
                            row.isActive ? `${row.name} is switched off.` : `${row.name} can sign in again.`
                          )
                        }
                        role="switch"
                        aria-checked={row.isActive}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors ${
                          row.isActive ? "bg-emerald-400 text-cream" : "bg-ink/10 text-ink/60"
                        }`}
                      >
                        <Power className="w-3 h-3" /> {row.isActive ? "Active" : "Off"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Delete ${row.name}'s account? This can't be undone.`)) return;
                          void call(`/api/admin/staff/${row.id}`, { method: "DELETE" }, `${row.name}'s account was deleted.`);
                        }}
                        className={btn.danger}
                        aria-label={`Delete ${row.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              {resetFor === row.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitReset(row);
                  }}
                  className="flex gap-2 pl-[52px]"
                >
                  <input
                    type="password"
                    className={`${field} flex-1`}
                    placeholder="New password (8+ characters)"
                    aria-label={`New password for ${row.name}`}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={8}
                  />
                  <button type="submit" disabled={busy} className={btn.primary}>
                    Save
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
