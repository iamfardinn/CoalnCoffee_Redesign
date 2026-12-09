import type { Metadata } from "next";

// Waiter panel: staff-only, kept out of search results.
export const metadata: Metadata = {
  title: {
    default: "Waiter panel | Coal & Coffee",
    template: "%s · Waiter panel | Coal & Coffee",
  },
  robots: { index: false, follow: false },
};

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return children;
}