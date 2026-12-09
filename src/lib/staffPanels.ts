import type { StaffRole } from "./staffAuth";

/**
 * The three separate staff panels. Each has its own address and sign-in page,
 * and only accepts the roles listed here. There is no shared hub between them.
 */
export const STAFF_PANELS = {
  waiter: {
    key: "waiter",
    path: "/waiter",
    name: "Waiter panel",
    roles: ["WAITER", "MANAGER"],
    blurb: "Table codes, new orders to confirm, food to serve and bills to close.",
  },
  kitchen: {
    key: "kitchen",
    path: "/kitchen",
    name: "Kitchen panel",
    roles: ["KITCHEN", "MANAGER"],
    blurb: "Orders confirmed by a waiter, ready to cook.",
  },
  admin: {
    key: "admin",
    path: "/admin",
    name: "Admin panel",
    roles: ["MANAGER"],
    blurb: "Menu and stock, tables and QR codes, table-code settings and staff accounts.",
  },
} as const satisfies Record<
  string,
  { key: string; path: string; name: string; roles: readonly StaffRole[]; blurb: string }
>;

export type StaffPanelKey = keyof typeof STAFF_PANELS;
export type StaffPanel = (typeof STAFF_PANELS)[StaffPanelKey];

export function isStaffPanelKey(value: unknown): value is StaffPanelKey {
  return typeof value === "string" && value in STAFF_PANELS;
}

export function panelAllows(panel: StaffPanelKey, role: StaffRole): boolean {
  return (STAFF_PANELS[panel].roles as readonly StaffRole[]).includes(role);
}

export function loginPath(panel: StaffPanelKey): string {
  return `${STAFF_PANELS[panel].path}/login`;
}

export function roleLabel(role: StaffRole): string {
  return role === "MANAGER" ? "Manager" : role === "WAITER" ? "Waiter" : "Kitchen";
}

/** Which panel a role belongs on, for "wrong panel" hints. */
export function homePanelFor(role: StaffRole): StaffPanelKey {
  return role === "MANAGER" ? "admin" : role === "WAITER" ? "waiter" : "kitchen";
}
