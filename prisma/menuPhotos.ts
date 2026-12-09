/**
 * Default dish photos (Unsplash, free to use) for the seeded menu, by item name.
 * The homepage menu spotlight shows them; a manager can replace any item's imageUrl.
 */
const unsplash = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=900&q=80&auto=format&fit=crop`;

export const DEFAULT_MENU_PHOTOS: Record<string, string> = {
  "Nitro Cold Brew": unsplash("1461023058943-07fcbe16d735"),
  "Yuzu Matcha Fizz": unsplash("1515823064-d6e0c04616a7"),
  "Salted Caramel Shakerato": unsplash("1517701604599-bb29b565090c"),
  "Butter Croissant": unsplash("1555507036-ab1f4038808a"),
  "Truffle Parmesan Fries": unsplash("1573080496219-bb080dd4f877"),
  "Karaage Popcorn Chicken": unsplash("1562967914-608f82629710"),
  "Pixel Smash Burger": unsplash("1568901346375-23c9450c58cd"),
  "Hot Honey Chicken Sando": unsplash("1606755962773-d324e0a13086"),
  "Miso Glazed Salmon Bowl": unsplash("1546069901-ba9599a7e63c"),
  "Wood-Fired Margherita": unsplash("1574071318508-1cdbab80d002"),
  "Matcha Basque Cheesecake": unsplash("1533134242443-d4fd215305ad"),
  "Espresso Brownie Sundae": unsplash("1563805042-7684c019e1cb"),
};
