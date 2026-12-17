import type { Metadata } from "next";
import { CafeTvClient } from "@/components/arcade/CafeTvClient";

export const metadata: Metadata = {
  title: "Arcade TV | Coal & Coffee",
  robots: { index: false, follow: false },
};

/** Full-screen board for the café's wall TV: live table duels and tonight's ranking. */
export default function CafeTvPage() {
  return <CafeTvClient />;
}
