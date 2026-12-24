import { NextResponse } from "next/server";
import { clearAuthCookie } from "../../../../lib/auth";

export async function POST(request) {
  const response = NextResponse.json({ message: "Logged out successfully" });
  clearAuthCookie(response, request);
  return response;
}
