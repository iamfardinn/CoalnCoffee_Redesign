import type { Metadata } from "next";
import { PanelLoginPage } from "@/components/manage/PanelLoginPage";

export const metadata: Metadata = { title: "Waiter sign-in" };

export default function WaiterLoginPage() {
  return <PanelLoginPage panel="waiter" />;
}
