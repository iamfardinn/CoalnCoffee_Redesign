"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ChefHat, ConciergeBell, KeyRound, LogIn, ShieldCheck, type LucideIcon } from "lucide-react";
import { Eyebrow, Wordmark } from "@/components/brand/Brand";
import { STAFF_PANELS, type StaffPanelKey } from "@/lib/staffPanels";

const inputClass =
  "mt-1.5 w-full px-4 py-3 rounded-xl bg-cream border-2 border-ink/10 text-sm text-ink placeholder:text-ink/35 focus:outline-none focus:border-ink";

const PANEL_LOOK: Record<StaffPanelKey, { Icon: LucideIcon; chip: string; title: string; who: string }> = {
  waiter: {
    Icon: ConciergeBell,
    chip: "bg-mustard-400 text-ink",
    title: "Waiter sign-in",
    who: "For waiters (and managers covering the floor).",
  },
  kitchen: {
    Icon: ChefHat,
    chip: "bg-tomato text-cream",
    title: "Kitchen sign-in",
    who: "For kitchen staff (and managers covering the pass).",
  },
  admin: {
    Icon: ShieldCheck,
    chip: "bg-cream text-ink",
    title: "Admin sign-in",
    who: "Managers only.",
  },
};

export function StaffLoginClient({
  panel,
  mode,
  setupNeedsToken = false,
  restaurantName,
  signedInAs,
}: {
  panel: StaffPanelKey;
  /** setup: no accounts yet (admin panel only); closed: no accounts yet, and setup isn't possible here */
  mode: "login" | "setup" | "closed";
  /** The server has a SETUP_TOKEN: the first manager must type it in */
  setupNeedsToken?: boolean;
  restaurantName: string;
  /** Someone is signed in on this device with a role this panel doesn't take */
  signedInAs?: { name: string; roleLabel: string } | null;
}) {
  const router = useRouter();
  const info = STAFF_PANELS[panel];
  const look = PANEL_LOOK[panel];
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSetup = mode === "setup";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isSetup && password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(isSetup ? "/api/staff/setup" : "/api/staff/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isSetup ? { name, username, password, setupToken: setupToken || undefined } : { username, password, panel }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.");
        if (res.status === 409) router.refresh(); // setup already done: show the sign-in form
        return;
      }
      router.replace(info.path);
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-ink text-cream bg-[radial-gradient(ellipse_at_70%_20%,rgba(244,178,35,0.18),transparent_55%)]"><div className="min-h-screen w-full max-w-md mx-auto px-4 sm:px-6 py-5 sm:py-8 flex flex-col">
      <header className="flex items-center gap-3">
        <Wordmark name={restaurantName} className="text-cream! text-xl" ampClassName="text-mustard-400" />
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${look.chip}`}
        >
          <look.Icon className="w-3.5 h-3.5" /> {info.name}
        </span>
      </header>

      <motion.main
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex-1 flex flex-col justify-center py-10 space-y-6"
      >
        <div className="space-y-2">
          <Eyebrow>{isSetup ? "First-time setup" : "Staff only"}</Eyebrow>
          <h1 className="font-condensed uppercase text-5xl sm:text-6xl text-cream leading-[0.92] tracking-tight">
            {isSetup ? "Create the manager account" : look.title}
          </h1>
          <p className="text-sm text-cream/65 leading-relaxed">
            {isSetup
              ? "No staff accounts exist yet. This first account is a manager. Afterwards, add waiter and kitchen accounts from Staff accounts in this admin panel."
              : `${info.blurb} ${look.who}`}
          </p>
        </div>

        {mode === "closed" ? (
          <div className="rounded-[24px] bg-cream text-ink p-6 text-sm leading-relaxed">
            {panel === "admin" ? (
              <>
                No staff accounts exist yet. For safety, the first manager account is made on the server:
                run <code className="font-mono-num text-xs bg-ink/10 px-1.5 py-0.5 rounded">npm run create-manager</code>,
                then sign in here.
              </>
            ) : (
              <>
                No staff accounts have been set up yet. A manager creates the first account, then adds a{" "}
                {panel === "waiter" ? "waiter" : "kitchen"} account for you from the admin panel.
              </>
            )}
          </div>
        ) : (
          <form
            onSubmit={submit}
            className="rounded-[24px] bg-cream text-ink p-6 space-y-4 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)]"
          >
            {signedInAs && (
              <p className="rounded-2xl bg-mustard-400/25 border border-mustard-400 px-4 py-3 text-xs text-ink leading-relaxed">
                This device is signed in as <strong>{signedInAs.name}</strong> ({signedInAs.roleLabel}),
                which can&apos;t open the {info.name.toLowerCase()}. Sign in with a different account.
              </p>
            )}
            {isSetup && setupNeedsToken && (
              <label className="block font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/60">
                Setup token
                <input
                  type="password"
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  autoComplete="off"
                  required
                  className={inputClass}
                />
                <span className="block mt-1 text-[11px] normal-case tracking-normal font-sans text-ink/45">
                  The SETUP_TOKEN value from the server&apos;s environment.
                </span>
              </label>
            )}
            {isSetup && (
              <label className="block font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/60">
                Your name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  required
                  maxLength={60}
                  className={inputClass}
                  placeholder="e.g. Sam Rahman"
                />
              </label>
            )}
            <label className="block font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/60">
              Username
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={40}
                className={inputClass}
                placeholder={isSetup ? "e.g. sam" : ""}
              />
            </label>
            <label className="block font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/60">
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSetup ? "new-password" : "current-password"}
                required
                minLength={isSetup ? 8 : 1}
                className={inputClass}
              />
              {isSetup && (
                <span className="block mt-1 text-[11px] normal-case tracking-normal font-sans text-ink/45">At least 8 characters.</span>
              )}
            </label>
            {isSetup && (
              <label className="block font-mono-num text-[10px] uppercase tracking-[0.2em] text-ink/60">
                Confirm password
                <input
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  required
                  className={inputClass}
                />
              </label>
            )}

            {error && (
              <p role="alert" className="text-sm font-medium text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-4 rounded-full bg-ink text-cream font-condensed uppercase text-lg tracking-wide flex items-center justify-center gap-2 hover:bg-tomato active:scale-[0.98] transition disabled:opacity-60"
            >
              {isSetup ? <ShieldCheck className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
              {busy ? "Please wait..." : isSetup ? "Create account & sign in" : "Sign in"}
            </button>
          </form>
        )}

        {mode === "login" && (
          <p className="text-xs text-cream/50 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" /> Forgot your password? A manager can set a new one in the
            admin panel.
          </p>
        )}
      </motion.main>
    </div>
    </div>
  );
}
