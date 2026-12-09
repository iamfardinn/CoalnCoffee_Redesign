import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { getDefaultRestaurant } from "@/lib/restaurant";
import { HomeOrderingClient } from "@/components/home/HomeOrderingClient";

// Customer portal: the public café front door. Staff use the separate /waiter, /kitchen and /admin panels.
// Guests can fill a basket here; sending it needs the QR code on their table.
// The table links are never listed here, so nobody can order for a table they aren't at.
async function CustomerPortalContent() {
  const restaurant = await getDefaultRestaurant();
  const menuItems = restaurant
    ? await prisma.menuItem.findMany({
        where: { restaurantId: restaurant.id, isAvailable: true },
        orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
      })
    : [];

  return (
    <HomeOrderingClient
      restaurantName={restaurant?.name || "Coal & Coffee"}
      tagline={restaurant?.tagline || "Craft Bistro & Retro Arcade"}
      menu={menuItems.map((m) => ({
        id: m.id,
        name: m.name,
        nameBn: m.nameBn,
        description: m.description,
        category: m.category,
        pricePoisha: m.pricePoisha,
        imageUrl: m.imageUrl,
        emoji: m.emoji,
        prepType: m.prepType,
        basePrepMinutes: m.basePrepMinutes,
        station: m.station,
        isAvailable: m.isAvailable && !m.soldOut,
        stockQuantity: m.stockQuantity,
      }))}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-400">
          Brewing the menu...
        </div>
      }
    >
      <CustomerPortalContent />
    </Suspense>
  );
}
