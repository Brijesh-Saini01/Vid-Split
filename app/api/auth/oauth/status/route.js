import { NextResponse } from "next/server";
import { getOAuthStatus, getRequestOrigin } from "../../../../../lib/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const origin = getRequestOrigin(request);
  return NextResponse.json(getOAuthStatus(origin), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
