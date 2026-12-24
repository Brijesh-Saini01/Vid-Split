import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { setAuthCookie } from "../../../../../../lib/auth";
import {
  exchangeOAuthCode,
  findOrCreateOAuthUser,
  getOAuthConfig,
  getRequestOrigin,
  OAUTH_STATE_COOKIE,
  verifyOAuthState,
} from "../../../../../../lib/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clearStateCookie(response, origin) {
  response.cookies.set(OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 0,
  });
}

function redirectWithError({ origin, mobileRedirect, nextPath, message }) {
  if (mobileRedirect) {
    const sep = mobileRedirect.includes("?") ? "&" : "?";
    const res = NextResponse.redirect(`${mobileRedirect}${sep}error=${encodeURIComponent(message)}`);
    clearStateCookie(res, origin);
    return res;
  }

  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("error", message);
  if (nextPath && nextPath !== "/dashboard") {
    loginUrl.searchParams.set("next", nextPath);
  }
  const res = NextResponse.redirect(loginUrl);
  clearStateCookie(res, origin);
  return res;
}

export async function GET(request, { params }) {
  const provider = String(params?.provider || "").toLowerCase();
  const origin = getRequestOrigin(request);
  const cfg = getOAuthConfig(provider);
  const { searchParams } = new URL(request.url);

  if (!cfg) {
    return redirectWithError({ origin, message: "Unsupported sign-in provider." });
  }

  const stateToken = searchParams.get("state") || "";
  const cookieNonce = cookies().get(OAUTH_STATE_COOKIE)?.value || "";
  let nextPath = "/dashboard";
  let mobileRedirect = "";

  try {
    const verified = verifyOAuthState({
      stateToken,
      expectedCookieNonce: cookieNonce,
      expectedProvider: provider,
    });
    nextPath = verified.nextPath;
    mobileRedirect = verified.mobileRedirect;
  } catch (err) {
    return redirectWithError({
      origin,
      message: err?.message || "Invalid OAuth state. Please try signing in again.",
    });
  }

  const oauthError = searchParams.get("error");
  if (oauthError) {
    const description = searchParams.get("error_description") || `${cfg.label} sign-in was cancelled.`;
    return redirectWithError({
      origin,
      mobileRedirect,
      nextPath,
      message: description,
    });
  }

  const code = searchParams.get("code");
  if (!code) {
    return redirectWithError({
      origin,
      mobileRedirect,
      nextPath,
      message: `Missing authorization code from ${cfg.label}.`,
    });
  }

  try {
    const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;
    const profile = await exchangeOAuthCode(provider, { code, redirectUri });
    const { token } = await findOrCreateOAuthUser({
      provider,
      ...profile,
    });

    if (mobileRedirect) {
      const sep = mobileRedirect.includes("?") ? "&" : "?";
      const mobileRes = NextResponse.redirect(
        `${mobileRedirect}${sep}token=${encodeURIComponent(token)}`
      );
      clearStateCookie(mobileRes, origin);
      return mobileRes;
    }

    const response = NextResponse.redirect(new URL(nextPath, origin));
    setAuthCookie(response, token, request);
    clearStateCookie(response, origin);
    return response;
  } catch (err) {
    return redirectWithError({
      origin,
      mobileRedirect,
      nextPath,
      message: err?.message || `${cfg.label} sign-in failed.`,
    });
  }
}
