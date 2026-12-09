import { NextResponse } from "next/server";
import { endStaffSession } from "@/lib/staffAuth";

export async function POST() {
  const response = NextResponse.json({ signedOut: true });
  await endStaffSession(response);
  return response;
}
