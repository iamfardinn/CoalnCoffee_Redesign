import type { Metadata } from "next";
import { PanelLoginPage } from "@/components/manage/PanelLoginPage";

export const metadata: Metadata = { title: "Kitchen sign-in" };

export default function KitchenLoginPage() {
  return <PanelLoginPage panel="kitchen" />;
}
