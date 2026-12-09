import type { Metadata, Viewport } from "next";
import { Anton, Hind_Siliguri, Plus_Jakarta_Sans, JetBrains_Mono, Silkscreen } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";

const jakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["500", "700"],
});

// Tall condensed type for every heading (and the menu's product grid)
const anton = Anton({
  variable: "--font-anton",
  subsets: ["latin"],
  weight: "400",
});

// Blocky pixel type for the arcade section only
const silkscreen = Silkscreen({
  variable: "--font-silkscreen",
  subsets: ["latin"],
  weight: ["400", "700"],
});

// Bangla text (dish names, guest screens in বাংলা)
const hindSiliguri = Hind_Siliguri({
  variable: "--font-bangla",
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Coal & Coffee | QR Table Ordering, Live ETA & Retro Arcade",
  description:
    "Scan your table QR, order with your waiter's table code, follow your food live, and play retro arcade games while it cooks.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Coal & Coffee",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#1d130f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${jakartaSans.variable} ${jetbrainsMono.variable} ${silkscreen.variable} ${hindSiliguri.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-cafe-mesh text-slate-100 flex flex-col selection:bg-amber-400/25 selection:text-amber-100">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
