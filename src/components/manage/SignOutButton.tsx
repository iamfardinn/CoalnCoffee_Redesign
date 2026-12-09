"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { loginPath, type StaffPanelKey } from "@/lib/staffPanels";

/** Ends the staff session and returns to this panel's own sign-in page. */
export function SignOutButton({ panel }: { panel: StaffPanelKey }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await fetch("/api/staff/logout", { method: "POST" });
        } finally {
          router.replace(loginPath(panel));
          router.refresh();
        }
      }}
      aria-label="Sign out"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-cream/25 text-cream text-[11px] font-bold uppercase tracking-wider hover:bg-cream hover:text-ink transition disabled:opacity-60"
    >
      <LogOut className="w-3.5 h-3.5" />
      <span className="hidden sm:inline">{busy ? "Signing out…" : "Sign out"}</span>
    </button>
  );
}
