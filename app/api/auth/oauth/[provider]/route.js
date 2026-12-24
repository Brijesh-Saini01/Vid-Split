import { NextResponse } from "next/server";
import {
  buildProviderAuthUrl,
  createOAuthState,
  getOAuthConfig,
  getRequestOrigin,
  getSafeMobileRedirect,
  getSafeNextPath,
  OAUTH_STATE_COOKIE,
} from "../../../../../lib/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const provider = String(params?.provider || "").toLowerCase();
  const origin = getRequestOrigin(request);
  const { searchParams } = new URL(request.url);
  const nextPath = getSafeNextPath(searchParams.get("next"), "/dashboard");
  const mobileRedirect = getSafeMobileRedirect(searchParams.get("mobileRedirect"));

  const cfg = getOAuthConfig(provider);
  if (!cfg) {
    return NextResponse.redirect(new URL("/login?error=Unsupported+sign-in+provider.", origin));
  }

  if (!cfg.configured) {
    const setupMessage = `${cfg.label} sign-in requires ${cfg.clientIdKeys[0]} and ${cfg.clientSecretKeys[0]} in .env.local.`;
    if (mobileRedirect) {
      const target = `${mobileRedirect}${mobileRedirect.includes("?") ? "&" : "?"}error=${encodeURIComponent(setupMessage)}`;
      return NextResponse.redirect(target);
    }

    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("oauthSetup", provider);
    loginUrl.searchParams.set("error", setupMessage);
    if (nextPath !== "/dashboard") loginUrl.searchParams.set("next", nextPath);
    return NextResponse.redirect(loginUrl);
  }

  try {
    const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;
    const { nonce, stateToken } = createOAuthState({ provider, nextPath, mobileRedirect });
    const authUrl = buildProviderAuthUrl(provider, { redirectUri, state: stateToken });

    const response = NextResponse.redirect(authUrl);
    response.cookies.set(OAUTH_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      path: "/",
      maxAge: 60 * 10,
    });
    return response;
  } catch (err) {
    const message = err?.message || `Could not start ${cfg.label} sign-in.`;
    if (mobileRedirect) {
      const target = `${mobileRedirect}${mobileRedirect.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`;
      return NextResponse.redirect(target);
    }
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set("error", message);
    return NextResponse.redirect(loginUrl);
  }
}
