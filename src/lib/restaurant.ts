import { prisma } from "./prisma";

/**
 * The café this server runs. The app serves one restaurant; every staff
 * request uses the staff member's own restaurantId instead of this, and guest
 * requests use their table's. This is only for public pages with no table yet
 * (home page, leaderboard), and always picks the same row.
 */
export function getDefaultRestaurant() {
  return prisma.restaurant.findFirst({ orderBy: { id: "asc" } });
}
