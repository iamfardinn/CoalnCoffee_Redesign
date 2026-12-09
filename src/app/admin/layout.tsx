import type { Metadata } from "next";

// Admin panel: staff-only, kept out of search results.
export const metadata: Metadata = {
  title: {
    default: "Admin panel | Coal & Coffee",
    template: "%s · Admin panel | Coal & Coffee",
  },
  robots: { index: false, follow: false },
};

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return children;
}