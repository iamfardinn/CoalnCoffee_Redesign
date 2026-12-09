import { PrismaClient } from "@prisma/client";
import { DEFAULT_MENU_PHOTOS } from "./menuPhotos";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Coal & Coffee database...");

  // Upsert restaurant (single venue demo)
  const existing = await prisma.restaurant.findFirst();
  const pinExpiresAt = new Date(Date.now() + 45 * 60 * 1000);

  const restaurant = existing
    ? await prisma.restaurant.update({
        where: { id: existing.id },
        data: {
          name: "Coal & Coffee",
          tagline: "Craft Bistro & Retro Arcade",
          currentVenuePin: existing.currentVenuePin || "4829",
          pinExpiresAt: existing.pinExpiresAt > new Date() ? existing.pinExpiresAt : pinExpiresAt,
        },
      })
    : await prisma.restaurant.create({
        data: {
          name: "Coal & Coffee",
          tagline: "Craft Bistro & Retro Arcade",
          latitude: 23.8103,
          longitude: 90.4125,
          geofenceRadiusMeter: 50,
          currentVenuePin: "4829",
          pinExpiresAt,
          rushMode: false,
          allowedCidrs: "",
        },
      });

  // Tables
  const tableConfigs = [
    { tableNumber: "T1", qrSlug: "table-1", seats: 2, zone: "Window Booth" },
    { tableNumber: "T2", qrSlug: "table-2", seats: 4, zone: "Main Floor" },
    { tableNumber: "T3", qrSlug: "table-3", seats: 4, zone: "Main Floor" },
    { tableNumber: "T4", qrSlug: "table-4", seats: 6, zone: "Arcade Lounge" },
    { tableNumber: "P1", qrSlug: "patio-1", seats: 4, zone: "Garden Patio" },
  ];

  for (const t of tableConfigs) {
    await prisma.table.upsert({
      where: { qrSlug: t.qrSlug },
      update: {
        tableNumber: t.tableNumber,
        seats: t.seats,
        zone: t.zone,
        isActive: true,
      },
      create: {
        restaurantId: restaurant.id,
        tableNumber: t.tableNumber,
        qrSlug: t.qrSlug,
        seats: t.seats,
        zone: t.zone,
        isActive: true,
      },
    });
  }

  // Menu items
  const existingCount = await prisma.menuItem.count({
    where: { restaurantId: restaurant.id },
  });

  if (existingCount === 0) {
    await prisma.menuItem.createMany({
      data: [
        // BEVERAGE (fast PRE_COOKED / quick pour & COOK_ON_DEMAND espresso)
        {
          restaurantId: restaurant.id,
          name: "Nitro Cold Brew",
          description: "Velvety 18-hour Kyoto slow-steeped coffee infused with nitrogen.",
          category: "Craft Drinks",
          price: 5.5,
          emoji: "☕",
          tags: "Instant Pour,Best Seller",
          prepType: "PRE_COOKED",
          basePrepMinutes: 2,
          station: "BEVERAGE",
          stockQuantity: null,
          isAvailable: true,
          sortOrder: 1,
        },
        {
          restaurantId: restaurant.id,
          name: "Yuzu Matcha Fizz",
          description: "Ceremonial Uji matcha layered over sparkling Japanese yuzu tonic.",
          category: "Craft Drinks",
          price: 6.25,
          emoji: "🍵",
          tags: "Refreshing,Signature",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 4,
          station: "BEVERAGE",
          stockQuantity: 14,
          isAvailable: true,
          sortOrder: 2,
        },
        {
          restaurantId: restaurant.id,
          name: "Salted Caramel Shakerato",
          description: "Double ristretto shaken hard with sea-salt caramel & oat cream.",
          category: "Craft Drinks",
          price: 5.75,
          emoji: "🧊",
          tags: "Barista Pick",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 4,
          station: "BEVERAGE",
          stockQuantity: null,
          isAvailable: true,
          sortOrder: 3,
        },

        // QUICK BITES (PRE_COOKED & FRYER)
        {
          restaurantId: restaurant.id,
          name: "Butter Croissant",
          description: "Flaky French-butter viennoiserie warmed to crisp golden layers.",
          category: "Quick Bites",
          price: 4.5,
          emoji: "🥐",
          tags: "Ready Fast,Warm",
          prepType: "PRE_COOKED",
          basePrepMinutes: 2,
          station: "MAIN_KITCHEN",
          stockQuantity: 10,
          isAvailable: true,
          sortOrder: 4,
        },
        {
          restaurantId: restaurant.id,
          name: "Truffle Parmesan Fries",
          description: "Hand-cut crispy shoestring fries tossed in white truffle oil & aged grana.",
          category: "Quick Bites",
          price: 7.5,
          emoji: "🍟",
          tags: "Crispy,Shareable",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 6,
          station: "FRYER",
          stockQuantity: null,
          isAvailable: true,
          sortOrder: 5,
        },
        {
          restaurantId: restaurant.id,
          name: "Karaage Popcorn Chicken",
          description: "Ginger-soy marinated crispy thigh bites with spicy yuzu mayo.",
          category: "Quick Bites",
          price: 9.5,
          emoji: "🍗",
          tags: "Crispy,Spicy",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 8,
          station: "FRYER",
          stockQuantity: 12,
          isAvailable: true,
          sortOrder: 6,
        },

        // GRILL & MAINS (COOK_ON_DEMAND)
        {
          restaurantId: restaurant.id,
          name: "Pixel Smash Burger",
          description: "Double seared wagyu patty, aged cheddar, caramelized onion & pixel sauce on brioche.",
          category: "Grill & Mains",
          price: 14.5,
          emoji: "🍔",
          tags: "Chef Pick,Limited",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 12,
          station: "GRILL",
          stockQuantity: 8,
          isAvailable: true,
          sortOrder: 7,
        },
        {
          restaurantId: restaurant.id,
          name: "Hot Honey Chicken Sando",
          description: "Buttermilk fried chicken thigh, habanero honey glaze, pickled slaw.",
          category: "Grill & Mains",
          price: 13.0,
          emoji: "🥪",
          tags: "Spicy,Crispy",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 11,
          station: "FRYER",
          stockQuantity: 10,
          isAvailable: true,
          sortOrder: 8,
        },
        {
          restaurantId: restaurant.id,
          name: "Miso Glazed Salmon Bowl",
          description: "Pan-seared Atlantic salmon, sushi rice, edamame, avocado & sesame nori.",
          category: "Grill & Mains",
          price: 16.5,
          emoji: "🥗",
          tags: "High Protein",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 13,
          station: "MAIN_KITCHEN",
          stockQuantity: 6,
          isAvailable: true,
          sortOrder: 9,
        },
        {
          restaurantId: restaurant.id,
          name: "Wood-Fired Margherita",
          description: "San Marzano tomato, fior di latte mozzarella, fresh basil & EVOO.",
          category: "Grill & Mains",
          price: 14.0,
          emoji: "🍕",
          tags: "Vegetarian",
          prepType: "COOK_ON_DEMAND",
          basePrepMinutes: 10,
          station: "MAIN_KITCHEN",
          stockQuantity: null,
          isAvailable: true,
          sortOrder: 10,
        },

        // DESSERTS (PRE_COOKED)
        {
          restaurantId: restaurant.id,
          name: "Matcha Basque Cheesecake",
          description: "Caramelized crust with a molten ceremonial matcha cream center.",
          category: "Desserts",
          price: 8.5,
          emoji: "🍰",
          tags: "Limited Batch,Ready Fast",
          prepType: "PRE_COOKED",
          basePrepMinutes: 3,
          station: "MAIN_KITCHEN",
          stockQuantity: 4,
          isAvailable: true,
          sortOrder: 11,
        },
        {
          restaurantId: restaurant.id,
          name: "Espresso Brownie Sundae",
          description: "Fudge dark-chocolate brownie slice topped with vanilla bean gelato.",
          category: "Desserts",
          price: 7.75,
          emoji: "🍨",
          tags: "Sweet",
          prepType: "PRE_COOKED",
          basePrepMinutes: 3,
          station: "MAIN_KITCHEN",
          stockQuantity: 9,
          isAvailable: true,
          sortOrder: 12,
        },
      ],
    });
  }

  // Dish photos for the menu spotlight; never overwrites a photo a manager set
  for (const [name, imageUrl] of Object.entries(DEFAULT_MENU_PHOTOS)) {
    await prisma.menuItem.updateMany({
      where: { restaurantId: restaurant.id, name, imageUrl: null },
      data: { imageUrl },
    });
  }

  // Seed a few daily arcade scores so leaderboard looks alive immediately
  const dayKey = new Date().toISOString().slice(0, 10);
  const scoreCount = await prisma.arcadeScore.count({
    where: { restaurantId: restaurant.id, dayKey },
  });

  if (scoreCount === 0) {
    await prisma.arcadeScore.createMany({
      data: [
        { restaurantId: restaurant.id, tableNumber: "T4", guestAlias: "NEO", game: "snake", score: 240, dayKey },
        { restaurantId: restaurant.id, tableNumber: "T2", guestAlias: "LATTE", game: "snake", score: 170, dayKey },
        { restaurantId: restaurant.id, tableNumber: "T1", guestAlias: "REX", game: "breaker", score: 1450, dayKey },
        { restaurantId: restaurant.id, tableNumber: "P1", guestAlias: "NOVA", game: "breaker", score: 980, dayKey },
        { restaurantId: restaurant.id, tableNumber: "T3", guestAlias: "BIT", game: "invaders", score: 2100, dayKey },
      ],
    });
  }

  console.log("Seed completed! Restaurant:", restaurant.name, "Venue PIN:", restaurant.currentVenuePin);
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
