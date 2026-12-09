/** Shared café brand pieces used by both the customer and management portals. */

/** "Coal & Coffee" → "COAL" + "&" + "COFFEE", with the ampersand in the accent colour. */
export function Wordmark({
  name,
  className = "",
  ampClassName = "text-amber-400",
}: {
  name: string;
  className?: string;
  ampClassName?: string;
}) {
  const [left, ...rest] = name.split("&");
  const right = rest.join("&");
  return (
    <span className={`font-display text-2xl font-bold text-white ${className}`}>
      {right ? (
        <>
          {left.trim()}
          <span className={`${ampClassName} mx-1`}>&amp;</span>
          {right.trim()}
        </>
      ) : (
        name
      )}
    </span>
  );
}

export function Bean({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 28" className={className} aria-hidden>
      <ellipse cx="10" cy="14" rx="9" ry="13" fill="#5a2210" />
      <path d="M10 2 C6 9, 14 18, 10 26" stroke="#2a140b" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Small section label with a coffee-bean bullet, e.g. "• ALL DAY MENU". */
export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-400">
      <span className="bean-dot" /> {children}
    </div>
  );
}

/** Iced latte illustration for the customer hero. */
export function IcedLatte() {
  return (
    <svg viewBox="0 0 220 300" className="w-full h-full drop-shadow-[0_30px_40px_rgba(74,28,12,0.28)]" aria-hidden>
      <defs>
        <linearGradient id="coffee" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3dcc0" />
          <stop offset="0.35" stopColor="#d9a26c" />
          <stop offset="0.7" stopColor="#a8622f" />
          <stop offset="1" stopColor="#7a3d17" />
        </linearGradient>
        <linearGradient id="glass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.25" stopColor="#fff" stopOpacity="0.08" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.3" />
        </linearGradient>
      </defs>
      <path d="M40 58 Q110 0 180 58 Z" fill="#fff" fillOpacity="0.55" stroke="#e2d1bf" strokeWidth="2" />
      <rect x="30" y="56" width="160" height="12" rx="6" fill="#fffaf4" stroke="#e2d1bf" strokeWidth="2" />
      <rect x="118" y="2" width="12" height="80" rx="4" fill="#b0360f" transform="rotate(12 124 40)" />
      <path d="M38 70 L182 70 L166 288 Q110 298 54 288 Z" fill="url(#coffee)" />
      <path d="M38 70 L182 70 L166 288 Q110 298 54 288 Z" fill="url(#glass)" />
      <path d="M50 120 C90 100, 120 150, 175 118" stroke="#f6ede2" strokeOpacity="0.7" strokeWidth="6" fill="none" strokeLinecap="round" />
      <path d="M55 170 C100 190, 130 140, 170 172" stroke="#f6ede2" strokeOpacity="0.35" strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="62" y="84" width="34" height="30" rx="7" fill="#fff" fillOpacity="0.35" transform="rotate(-12 79 99)" />
      <rect x="118" y="90" width="32" height="28" rx="7" fill="#fff" fillOpacity="0.3" transform="rotate(14 134 104)" />
      <circle cx="110" cy="215" r="24" fill="none" stroke="#fffaf4" strokeWidth="4" />
      <path d="M110 194 C100 208, 120 222, 110 236" stroke="#fffaf4" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
