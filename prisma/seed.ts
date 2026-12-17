import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_MENU_PHOTOS } from "./menuPhotos";
import { dhakaDayKey } from "../src/lib/time";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();

/** Random, unguessable link id for a table's QR code. */
const newQrSlug = () => crypto.randomBytes(8).toString("base64url");

/** Old demo slugs like "table-1" are easy to guess; the seed replaces them. */
const GUESSABLE_SLUG = /^(table|patio)-\d+$/;

const taka = (amount: number) => Math.round(amount * 100);

/**
 * Test accounts for local development, so every role can sign in straight after
 * a seed. Made only on a local SQLite database outside production: a live
 * server never gets accounts with known passwords. An account that already
 * exists is left alone, so a changed password survives a re-seed.
 */
const DEV_STAFF_PASSWORD = "coffee1234";
const DEV_STAFF = [
  { username: "manager", name: "Test Manager", role: "MANAGER" },
  { username: "waiter", name: "Test Waiter", role: "WAITER" },
  { username: "kitchen", name: "Test Kitchen", role: "KITCHEN" },
] as const;
const isLocalDev = () =>
  process.env.NODE_ENV !== "production" && (process.env.DATABASE_URL ?? "").startsWith("file:");

type SeedItem = {
  name: string;
  nameBn: string;
  description: string;
  category: string;
  priceTaka: number;
  emoji: string;
  tags: string;
  prepType: "PRE_COOKED" | "COOK_ON_DEMAND";
  basePrepMinutes: number;
  station: "MAIN_KITCHEN" | "GRILL" | "FRYER" | "BEVERAGE";
  stockQuantity: number | null;
};

const MENU: SeedItem[] = [
  // Drinks
  { name: "Nitro Cold Brew", nameBn: "নাইট্রো কোল্ড ব্রু", description: "Smooth 18-hour slow-steeped coffee, poured with nitrogen.", category: "Craft Drinks", priceTaka: 320, emoji: "☕", tags: "Instant Pour,Best Seller", prepType: "PRE_COOKED", basePrepMinutes: 2, station: "BEVERAGE", stockQuantity: null },
  { name: "Yuzu Matcha Fizz", nameBn: "ইউজু মাচা ফিজ", description: "Matcha layered over sparkling yuzu tonic.", category: "Craft Drinks", priceTaka: 380, emoji: "🍵", tags: "Refreshing,Signature", prepType: "COOK_ON_DEMAND", basePrepMinutes: 4, station: "BEVERAGE", stockQuantity: 14 },
  { name: "Salted Caramel Shakerato", nameBn: "সল্টেড ক্যারামেল শেকারাতো", description: "Double ristretto shaken hard with sea-salt caramel and oat cream.", category: "Craft Drinks", priceTaka: 350, emoji: "🧊", tags: "Barista Pick", prepType: "COOK_ON_DEMAND", basePrepMinutes: 4, station: "BEVERAGE", stockQuantity: null },
  // Quick bites
  { name: "Butter Croissant", nameBn: "বাটার ক্রোয়াসাঁ", description: "Flaky butter croissant, warmed until crisp.", category: "Quick Bites", priceTaka: 220, emoji: "🥐", tags: "Ready Fast,Warm", prepType: "PRE_COOKED", basePrepMinutes: 2, station: "MAIN_KITCHEN", stockQuantity: 10 },
  { name: "Truffle Parmesan Fries", nameBn: "ট্রাফল পারমেজান ফ্রাইজ", description: "Crispy fries tossed in truffle oil and parmesan.", category: "Quick Bites", priceTaka: 350, emoji: "🍟", tags: "Crispy,Shareable", prepType: "COOK_ON_DEMAND", basePrepMinutes: 6, station: "FRYER", stockQuantity: null },
  { name: "Karaage Popcorn Chicken", nameBn: "কারাগে পপকর্ন চিকেন", description: "Ginger-soy crispy chicken bites with spicy mayo.", category: "Quick Bites", priceTaka: 450, emoji: "🍗", tags: "Crispy,Spicy", prepType: "COOK_ON_DEMAND", basePrepMinutes: 8, station: "FRYER", stockQuantity: 12 },
  // Grill & mains
  { name: "Pixel Smash Burger", nameBn: "পিক্সেল স্ম্যাশ বার্গার", description: "Double smashed beef patty, cheddar, caramelised onion and house sauce on brioche.", category: "Grill & Mains", priceTaka: 690, emoji: "🍔", tags: "Chef Pick,Limited", prepType: "COOK_ON_DEMAND", basePrepMinutes: 12, station: "GRILL", stockQuantity: 8 },
  { name: "Hot Honey Chicken Sando", nameBn: "হট হানি চিকেন স্যান্ডো", description: "Fried chicken thigh, chilli honey glaze, pickled slaw.", category: "Grill & Mains", priceTaka: 590, emoji: "🥪", tags: "Spicy,Crispy", prepType: "COOK_ON_DEMAND", basePrepMinutes: 11, station: "FRYER", stockQuantity: 10 },
  { name: "Miso Glazed Salmon Bowl", nameBn: "মিসো গ্লেজড স্যামন বোল", description: "Seared salmon, rice, edamame, avocado and sesame.", category: "Grill & Mains", priceTaka: 890, emoji: "🥗", tags: "High Protein", prepType: "COOK_ON_DEMAND", basePrepMinutes: 13, station: "MAIN_KITCHEN", stockQuantity: 6 },
  { name: "Wood-Fired Margherita", nameBn: "উড-ফায়ার্ড মার্গারিটা", description: "Tomato, mozzarella, fresh basil and olive oil.", category: "Grill & Mains", priceTaka: 750, emoji: "🍕", tags: "Vegetarian", prepType: "COOK_ON_DEMAND", basePrepMinutes: 10, station: "MAIN_KITCHEN", stockQuantity: null },
  // Desserts
  { name: "Matcha Basque Cheesecake", nameBn: "মাচা বাস্ক চিজকেক", description: "Caramelised crust with a soft matcha cream centre.", category: "Desserts", priceTaka: 420, emoji: "🍰", tags: "Limited Batch,Ready Fast", prepType: "PRE_COOKED", basePrepMinutes: 3, station: "MAIN_KITCHEN", stockQuantity: 4 },
  { name: "Espresso Brownie Sundae", nameBn: "এসপ্রেসো ব্রাউনি সানডে", description: "Dark-chocolate brownie with vanilla ice cream.", category: "Desserts", priceTaka: 390, emoji: "🍨", tags: "Sweet", prepType: "PRE_COOKED", basePrepMinutes: 3, station: "MAIN_KITCHEN", stockQuantity: 9 },
];

async function main() {
  console.log("Seeding Coal & Coffee database...");

  const existing = await prisma.restaurant.findFirst({ orderBy: { id: "asc" } });
  const restaurant = existing
    ? await prisma.restaurant.update({
        where: { id: existing.id },
        data: { name: "Coal & Coffee", tagline: "Craft Bistro & Retro Arcade" },
      })
    : await prisma.restaurant.create({
        data: { name: "Coal & Coffee", tagline: "Craft Bistro & Retro Arcade", rushMode: false },
      });

  // Tables, each with a random QR link id
  const tableConfigs = [
    { tableNumber: "T1", seats: 2, zone: "Window Booth" },
    { tableNumber: "T2", seats: 4, zone: "Main Floor" },
    { tableNumber: "T3", seats: 4, zone: "Main Floor" },
    { tableNumber: "T4", seats: 6, zone: "Arcade Lounge" },
    { tableNumber: "P1", seats: 4, zone: "Garden Patio" },
  ];
  for (const t of tableConfigs) {
    const found = await prisma.table.findFirst({ where: { restaurantId: restaurant.id, tableNumber: t.tableNumber } });
    if (found) {
      await prisma.table.update({
        where: { id: found.id },
        data: {
          seats: t.seats,
          zone: t.zone,
          isActive: true,
          ...(GUESSABLE_SLUG.test(found.qrSlug) ? { qrSlug: newQrSlug() } : {}),
        },
      });
    } else {
      await prisma.table.create({ data: { restaurantId: restaurant.id, ...t, qrSlug: newQrSlug(), isActive: true } });
    }
  }

  // Menu (prices in poisha); existing items get taka prices and Bangla names by name
  for (const [index, item] of MENU.entries()) {
    const { priceTaka, ...rest } = item;
    const data = { ...rest, pricePoisha: taka(priceTaka), sortOrder: index + 1 };
    const found = await prisma.menuItem.findFirst({ where: { restaurantId: restaurant.id, name: item.name } });
    if (found) {
      await prisma.menuItem.update({ where: { id: found.id }, data: { nameBn: data.nameBn, pricePoisha: data.pricePoisha } });
    } else {
      await prisma.menuItem.create({ data: { restaurantId: restaurant.id, ...data } });
    }
  }

  // Dish photos for the menu spotlight; never overwrites a photo a manager set
  for (const [name, imageUrl] of Object.entries(DEFAULT_MENU_PHOTOS)) {
    await prisma.menuItem.updateMany({ where: { restaurantId: restaurant.id, name, imageUrl: null }, data: { imageUrl } });
  }

  // A few of today's arcade scores (Dhaka date) so the leaderboard isn't empty
  const dayKey = dhakaDayKey();
  const scoreCount = await prisma.arcadeScore.count({ where: { restaurantId: restaurant.id, dayKey } });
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

  const devAccounts: string[] = [];
  if (isLocalDev()) {
    const passwordHash = await hashPassword(DEV_STAFF_PASSWORD);
    for (const staff of DEV_STAFF) {
      const found = await prisma.staffUser.findUnique({ where: { username: staff.username } });
      if (!found) {
        await prisma.staffUser.create({ data: { restaurantId: restaurant.id, ...staff, passwordHash } });
      }
      devAccounts.push(`  ${staff.role.padEnd(8)} ${staff.username}${found ? " (already there, password unchanged)" : ""}`);
    }
  }

  const tables = await prisma.table.findMany({ where: { restaurantId: restaurant.id }, orderBy: { tableNumber: "asc" } });
  console.log(`Seed completed for ${restaurant.name}. Table QR links:`);
  for (const t of tables) console.log(`  ${t.tableNumber}: /t/${t.qrSlug}`);
  if (devAccounts.length) {
    console.log(`Local test accounts (password "${DEV_STAFF_PASSWORD}"):`);
    for (const line of devAccounts) console.log(line);
  }
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
