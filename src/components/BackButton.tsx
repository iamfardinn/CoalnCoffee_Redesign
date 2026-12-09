import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/**
 * Consistent "Back" pill used on every page except the customer home.
 * It always goes to the page's logical parent (not browser history), so a guest
 * who arrived by scanning a QR code is never sent off the site.
 */
export function BackButton({
  href,
  label = "Back",
  compact = false,
  className = "",
}: {
  href: string;
  label?: string;
  /** Icon-only round button, for tight headers. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center gap-1.5 shrink-0 rounded-full bg-slate-900 border border-slate-700/80 text-xs font-bold text-slate-200 hover:text-amber-400 hover:border-amber-400/40 active:scale-95 transition ${
        compact ? "w-9 h-9" : "px-3 py-1.5"
      } ${className}`}
    >
      <ArrowLeft className={compact ? "w-4 h-4" : "w-3.5 h-3.5"} />
      {!compact && label}
    </Link>
  );
}
