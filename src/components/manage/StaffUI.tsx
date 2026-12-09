/**
 * Shared look for the staff panels (waiter, kitchen, admin), matching the guest
 * site: an espresso top bar with the café wordmark, cream pages, tall condensed
 * headings and monospace numbers.
 */
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChefHat, ConciergeBell, ShieldCheck } from "lucide-react";
import { Wordmark } from "@/components/brand/Brand";
import { SignOutButton } from "@/components/manage/SignOutButton";
import { STAFF_PANELS, panelAllows, roleLabel, type StaffPanelKey } from "@/lib/staffPanels";
import type { StaffRole } from "@/lib/staffAuth";

export const BRAND_NAME = "Coal & Coffee";

const PANEL_ICON: Record<StaffPanelKey, LucideIcon> = {
  waiter: ConciergeBell,
  kitchen: ChefHat,
  admin: ShieldCheck,
};
const PANEL_SHORT: Record<StaffPanelKey, string> = { waiter: "Floor", kitchen: "Kitchen", admin: "Admin" };

/* ---------- Buttons and fields (class strings, so links and buttons share them) ---------- */

const btnBase =
  "inline-flex items-center justify-center gap-1.5 rounded-full font-bold uppercase tracking-wider transition active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed";
export const btn = {
  primary: `${btnBase} bg-ink text-cream hover:bg-tomato px-4 py-2.5 text-[11px]`,
  accent: `${btnBase} bg-tomato text-cream hover:bg-tomato-dark px-4 py-2.5 text-[11px]`,
  mustard: `${btnBase} bg-mustard-400 text-ink hover:bg-mustard-300 px-4 py-2.5 text-[11px]`,
  ready: `${btnBase} bg-emerald-400 text-cream hover:bg-emerald-500 px-4 py-2.5 text-[11px]`,
  outline: `${btnBase} border-2 border-ink text-ink hover:bg-ink hover:text-cream px-4 py-2 text-[11px]`,
  ghost: `${btnBase} text-ink/70 hover:text-ink hover:bg-ink/5 px-3 py-2 text-[11px]`,
  danger: `${btnBase} text-rose-400 hover:bg-rose-400/10 px-3 py-2 text-[11px]`,
};

export const field =
  "w-full px-3.5 py-2.5 rounded-xl bg-cream border-2 border-ink/10 text-sm text-ink placeholder:text-ink/35 focus:outline-none focus:border-ink";

/* ---------- Layout ---------- */

/** Espresso top bar + page width. Server component; the sign-out button is a client island. */
export function StaffShell({
  staff,
  panel,
  children,
}: {
  staff: { name: string; role: StaffRole };
  panel: StaffPanelKey;
  children: React.ReactNode;
}) {
  const panels = (Object.keys(STAFF_PANELS) as StaffPanelKey[]).filter((p) => panelAllows(p, staff.role));
  return (
    <div className="staff-ui min-h-screen w-full bg-cream text-ink">
      <header className="sticky top-0 z-40 bg-ink text-cream border-b-4 border-mustard-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
          <Wordmark name={BRAND_NAME} className="text-cream! text-xl shrink-0" ampClassName="text-mustard-400" />

          {panels.length > 1 && (
            <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Staff panels">
              {panels.map((p) => {
                const Icon = PANEL_ICON[p];
                const active = p === panel;
                return (
                  <Link
                    key={p}
                    href={STAFF_PANELS[p].path}
                    aria-current={active ? "page" : undefined}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider transition-colors ${
                      active ? "bg-mustard-400 text-ink" : "text-cream/70 hover:text-cream hover:bg-cream/10"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {PANEL_SHORT[p]}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-3 shrink-0">
            <span className="hidden sm:flex flex-col items-end leading-tight">
              <span className="text-xs font-bold">{staff.name}</span>
              <span className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-mustard-400">
                {roleLabel(staff.role)}
              </span>
            </span>
            <SignOutButton panel={panel} />
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">{children}</main>
    </div>
  );
}

/** Big condensed page title with an eyebrow, a line of help, and actions on the right. */
export function PageHead({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow?: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="flex items-center gap-2 font-mono-num text-[11px] uppercase tracking-[0.2em] text-ink/55">
            {eyebrow}
          </div>
        )}
        <h1 className="font-condensed uppercase text-5xl sm:text-6xl leading-[0.92] tracking-tight text-ink mt-1">
          {title}
        </h1>
        {subtitle && <p className="mt-2 text-sm text-ink/60 max-w-xl">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** A cream card. */
export function Card({
  children,
  className = "",
  as: Tag = "section",
  id,
  onSubmit,
}: {
  children: React.ReactNode;
  className?: string;
  as?: "section" | "div" | "form";
  id?: string;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  const cls = `rounded-[24px] bg-[#fffaf1] border border-ink/10 shadow-[0_22px_40px_-32px_rgba(29,19,15,0.6)] p-5 sm:p-6 ${className}`;
  if (Tag === "form") {
    return (
      <form id={id} onSubmit={onSubmit} className={cls}>
        {children}
      </form>
    );
  }
  return (
    <Tag id={id} className={cls}>
      {children}
    </Tag>
  );
}

/** Card heading: an ink icon tile, condensed title, optional count and right-hand slot. */
export function CardTitle({
  Icon,
  title,
  count,
  aside,
}: {
  Icon: LucideIcon;
  title: string;
  count?: number;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <h2 className="flex items-center gap-2.5 font-condensed uppercase text-2xl leading-none tracking-wide text-ink">
        <span className="w-9 h-9 rounded-xl bg-ink text-mustard-400 flex items-center justify-center shrink-0">
          <Icon className="w-4.5 h-4.5" />
        </span>
        {title}
        {typeof count === "number" && count > 0 && (
          <span className="min-w-6 h-6 px-1.5 rounded-full bg-tomato text-cream font-mono-num text-xs flex items-center justify-center">
            {count}
          </span>
        )}
      </h2>
      {aside && <div className="text-xs text-ink/60">{aside}</div>}
    </div>
  );
}

/** A big number with a label, for the top of a panel. */
export function StatTile({
  label,
  value,
  Icon,
  tone = "ink",
}: {
  label: string;
  value: React.ReactNode;
  Icon?: LucideIcon;
  tone?: "ink" | "tomato" | "mustard" | "ready";
}) {
  const tones = {
    ink: "bg-[#fffaf1] text-ink border-ink/10",
    tomato: "bg-tomato text-cream border-tomato",
    mustard: "bg-mustard-400 text-ink border-mustard-400",
    ready: "bg-emerald-400 text-cream border-emerald-400",
  } as const;
  return (
    <div className={`rounded-[20px] border px-4 py-3.5 flex items-center justify-between gap-3 ${tones[tone]}`}>
      <div>
        <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] opacity-70">{label}</div>
        <div className="font-condensed text-4xl leading-none mt-1">{value}</div>
      </div>
      {Icon && <Icon className="w-6 h-6 opacity-60" />}
    </div>
  );
}

/** Green dot that pulses while the live order stream is connected. */
export function LivePill({ live }: { live: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] ${
        live ? "bg-emerald-400/15 text-emerald-400" : "bg-ink/10 text-ink/50"
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${live ? "bg-emerald-400 animate-pulse" : "bg-ink/40"}`} />
      {live ? "Live" : "Syncing"}
    </span>
  );
}

/** "T1"-style table tag. */
export function TableTag({ children, size = "md" }: { children: React.ReactNode; size?: "md" | "lg" }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg bg-ink text-cream font-condensed tracking-wide ${
        size === "lg" ? "px-2.5 py-1 text-2xl leading-none" : "px-2 py-0.5 text-base leading-tight"
      }`}
    >
      {children}
    </span>
  );
}

/** Order progress colours, shared by every panel. */
export const ORDER_TONE: Record<string, { label: string; chip: string; stripe: string }> = {
  PENDING: { label: "New · confirm", chip: "bg-mustard-400 text-ink", stripe: "bg-mustard-400" },
  CONFIRMED: { label: "New", chip: "bg-mustard-400 text-ink", stripe: "bg-mustard-400" },
  PREPARING: { label: "Cooking", chip: "bg-tomato text-cream", stripe: "bg-tomato" },
  READY: { label: "Ready", chip: "bg-emerald-400 text-cream", stripe: "bg-emerald-400" },
  SERVED: { label: "Served", chip: "bg-ink/10 text-ink/60", stripe: "bg-ink/20" },
  CANCELLED: { label: "Cancelled", chip: "bg-rose-400/15 text-rose-400", stripe: "bg-rose-400" },
};

/** Small pill with a status colour. */
export function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${className}`}
    >
      {children}
    </span>
  );
}

/** Notice line for errors and successes. */
export function Notice({ tone, children }: { tone: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-2xl px-4 py-3 text-sm font-medium ${
        tone === "error" ? "bg-rose-400/10 text-rose-400 border border-rose-400/30" : "bg-emerald-400/10 text-emerald-400 border border-emerald-400/30"
      }`}
    >
      {children}
    </p>
  );
}

/** Loading state used while a panel's data arrives. */
export function PanelLoading({ label }: { label: string }) {
  return (
    <div className="py-24 flex flex-col items-center gap-4 text-ink/60">
      <span className="w-10 h-10 rounded-full border-4 border-mustard-400 border-t-transparent animate-spin" />
      <span className="font-mono-num text-[11px] uppercase tracking-[0.2em]">{label}</span>
    </div>
  );
}
