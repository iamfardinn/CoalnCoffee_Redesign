import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { HomeOrderingClient } from "@/components/home/HomeOrderingClient";

// Customer portal: the public café front door. Staff use the separate /waiter, /kitchen and /admin panels.
// Guests can fill a basket here, then pick their table to send the order.
async function CustomerPortalContent() {
  const restaurant = await prisma.restaurant.findFirst();
  const [menuItems, tables] = restaurant
    ? await Promise.all([
        prisma.menuItem.findMany({
          where: { restaurantId: restaurant.id, isAvailable: true },
          orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
        }),
        prisma.table.findMany({
          where: { restaurantId: restaurant.id, isActive: true },
          orderBy: { tableNumber: "asc" },
          select: { tableNumber: true, qrSlug: true, zone: true, seats: true },
        }),
      ])
    : [[], []];

  return (
    <HomeOrderingClient
      restaurantName={restaurant?.name || "Coal & Coffee"}
      tagline={restaurant?.tagline || "Craft Bistro & Retro Arcade"}
      tables={tables}
      menu={menuItems.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        category: m.category,
        price: m.price,
        imageUrl: m.imageUrl,
        emoji: m.emoji,
        prepType: m.prepType,
        basePrepMinutes: m.basePrepMinutes,
        station: m.station,
        isAvailable: m.isAvailable,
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
