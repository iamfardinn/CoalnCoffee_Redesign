import type { Metadata } from "next";
import { PanelLoginPage } from "@/components/manage/PanelLoginPage";

export const metadata: Metadata = { title: "Admin sign-in" };

export default function AdminLoginPage() {
  return <PanelLoginPage panel="admin" />;
}
