import type { Metadata } from "next";

// Kitchen panel: staff-only, kept out of search results.
export const metadata: Metadata = {
  title: {
    default: "Kitchen panel | Coal & Coffee",
    template: "%s · Kitchen panel | Coal & Coffee",
  },
  robots: { index: false, follow: false },
};

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return children;
}