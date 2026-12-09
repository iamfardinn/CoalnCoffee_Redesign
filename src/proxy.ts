import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const STAFF_COOKIE_NAME = "cc_staff_session";

/** The three separate staff panels; each has its own sign-in page at <panel>/login. */
const PANELS = ["/waiter", "/kitchen", "/admin"] as const;

/** Old addresses from when all staff tools lived under /manage. */
const MOVED: Record<string, string> = {
  "/manage": "/admin",
  "/manage/login": "/admin/login",
  "/manage/admin": "/admin",
  "/manage/guest-preview": "/admin/guest-preview",
  "/manage/waiter": "/waiter",
  "/manage/kitchen": "/kitchen",
};

/**
 * Optimistic gate for the staff panels: anyone without a staff session cookie
 * is sent to that panel's own sign-in page. This is only a fast first check;
 * every panel page and staff API verifies the session and role on the server
 * (see src/lib/staffAuth.ts).
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/manage" || pathname.startsWith("/manage/")) {
    return NextResponse.redirect(new URL(MOVED[pathname] ?? "/admin", request.url));
  }

  const panel = PANELS.find((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!panel || pathname === `${panel}/login`) return NextResponse.next();

  if (!request.cookies.has(STAFF_COOKIE_NAME)) {
    return NextResponse.redirect(new URL(`${panel}/login`, request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/manage",
    "/manage/:path*",
    "/waiter",
    "/waiter/:path*",
    "/kitchen",
    "/kitchen/:path*",
    "/admin",
    "/admin/:path*",
  ],
};
