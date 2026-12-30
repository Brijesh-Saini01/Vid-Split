import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { signToken } from "./auth";
import { connectDB } from "./db";
import User from "../models/User";

export const OAUTH_STATE_COOKIE = "vidsplit_oauth_state";

const PROVIDERS = {
  google: {
    id: "google",
    label: "Google",
    clientIdKeys: ["GOOGLE_CLIENT_ID", "NEXT_PUBLIC_GOOGLE_CLIENT_ID"],
    clientSecretKeys: ["GOOGLE_CLIENT_SECRET"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    userInfoUrl: "https://www.googleapis.com/oauth2/v3/userinfo",
    scope: "openid email profile",
    providerField: "googleId",
  },
  facebook: {
    id: "facebook",
    label: "Facebook",
    clientIdKeys: ["FACEBOOK_APP_ID", "FACEBOOK_CLIENT_ID", "NEXT_PUBLIC_FACEBOOK_APP_ID"],
    clientSecretKeys: ["FACEBOOK_APP_SECRET", "FACEBOOK_CLIENT_SECRET"],
    authUrl: "https://www.facebook.com/v19.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v19.0/oauth/access_token",
    userInfoUrl: "https://graph.facebook.com/me?fields=id,name,email,picture.type(large)",
    scope: "email,public_profile",
    providerField: "facebookId",
  },
};

function readFirstEnv(keys = []) {
  for (const key of keys) {
    const val = (process.env[key] || "").trim();
    if (val) return val;
  }
  return "";
}

export function getOAuthConfig(provider) {
  const meta = PROVIDERS[provider];
  if (!meta) return null;

  const clientId = readFirstEnv(meta.clientIdKeys);
  const clientSecret = readFirstEnv(meta.clientSecretKeys);

  return {
    ...meta,
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

const DEFAULT_APP_URL =
  process.env.VERCEL || process.env.NODE_ENV === "production"
    ? "https://vid-split-psi.vercel.app"
    : "http://localhost:3000";

export function getOAuthStatus(origin = "") {
  const google = getOAuthConfig("google");
  const facebook = getOAuthConfig("facebook");
  const baseOrigin = (origin || process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).replace(/\/+$/, "");

  return {
    google: Boolean(google?.configured),
    facebook: Boolean(facebook?.configured),
    callbackUrls: {
      google: `${baseOrigin}/api/auth/oauth/google/callback`,
      facebook: `${baseOrigin}/api/auth/oauth/facebook/callback`,
    },
    envKeys: {
      google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
      facebook: ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET"],
    },
  };
}

export function getRequestOrigin(request) {
  try {
    const forwardedHost = request.headers.get("x-forwarded-host");
    const host = forwardedHost ? forwardedHost.split(",")[0].trim() : request.headers.get("host");
    const forwardedProto = request.headers.get("x-forwarded-proto");
    const urlObj = new URL(request.url);
    const proto = forwardedProto ? forwardedProto.split(",")[0].trim() : urlObj.protocol.replace(":", "");

    if (host) {
      return `${proto || "http"}://${host}`.replace(/\/+$/, "");
    }
    return urlObj.origin.replace(/\/+$/, "");
  } catch {
    return (process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).replace(/\/+$/, "");
  }
}

export function getSafeNextPath(value, fallback = "/dashboard") {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return fallback;
  }
  return raw;
}

export function getSafeMobileRedirect(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "";
  if (/^(vidsplit:\/\/|exp:\/\/)/i.test(raw)) {
    return raw;
  }
  return "";
}

export function createOAuthState({ provider, nextPath = "/dashboard", mobileRedirect = "" }) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing. Add it to .env.local.");
  }

  const nonce = crypto.randomBytes(24).toString("hex");
  const stateToken = jwt.sign(
    {
      nonce,
      provider,
      nextPath: getSafeNextPath(nextPath),
      mobileRedirect: getSafeMobileRedirect(mobileRedirect),
    },
    process.env.JWT_SECRET,
    { expiresIn: "10m" }
  );

  return { nonce, stateToken };
}

export function verifyOAuthState({ stateToken, expectedCookieNonce, expectedProvider }) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing.");
  }
  if (!stateToken || !expectedCookieNonce) {
    throw new Error("Missing OAuth security state. Please retry sign-in.");
  }

  const payload = jwt.verify(stateToken, process.env.JWT_SECRET);
  if (
    !payload ||
    payload.provider !== expectedProvider ||
    payload.nonce !== expectedCookieNonce
  ) {
    throw new Error("Invalid OAuth security state. Please retry sign-in.");
  }

  return {
    nextPath: getSafeNextPath(payload.nextPath),
    mobileRedirect: getSafeMobileRedirect(payload.mobileRedirect),
  };
}

export function buildProviderAuthUrl(provider, { redirectUri, state }) {
  const cfg = getOAuthConfig(provider);
  if (!cfg || !cfg.configured) {
    throw new Error(`${cfg?.label || provider} sign-in credentials are not set.`);
  }

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: cfg.scope,
    state,
  });

  if (provider === "google") {
    params.set("access_type", "offline");
    params.set("prompt", "select_account");
  }

  return `${cfg.authUrl}?${params.toString()}`;
}

export async function exchangeOAuthCode(provider, { code, redirectUri }) {
  const cfg = getOAuthConfig(provider);
  if (!cfg || !cfg.configured) {
    throw new Error(`${cfg?.label || provider} sign-in credentials are not set.`);
  }

  let tokenData;
  if (provider === "google") {
    const tokenRes = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || "Google token exchange failed.");
    }

    const userRes = await fetch(cfg.userInfoUrl, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await userRes.json().catch(() => ({}));
    if (!userRes.ok || !profile.sub) {
      throw new Error("Could not fetch your Google profile.");
    }

    return {
      providerId: String(profile.sub),
      name: String(profile.name || profile.email || "Google User").trim(),
      email: String(profile.email || "").trim().toLowerCase(),
      avatar: String(profile.picture || "").trim(),
    };
  }

  if (provider === "facebook") {
    const tokenParams = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      code,
    });
    const tokenRes = await fetch(`${cfg.tokenUrl}?${tokenParams.toString()}`);
    tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || "Facebook token exchange failed.");
    }

    const userRes = await fetch(
      `${cfg.userInfoUrl}&access_token=${encodeURIComponent(tokenData.access_token)}`
    );
    const profile = await userRes.json().catch(() => ({}));
    if (!userRes.ok || !profile.id) {
      throw new Error(profile.error?.message || "Could not fetch your Facebook profile.");
    }

    return {
      providerId: String(profile.id),
      name: String(profile.name || "Facebook User").trim(),
      email: String(profile.email || `fb-${profile.id}@facebook.vidsplit.local`)
        .trim()
        .toLowerCase(),
      avatar: String(profile.picture?.data?.url || "").trim(),
    };
  }

  throw new Error(`Unsupported OAuth provider: ${provider}`);
}

export async function findOrCreateOAuthUser({ provider, providerId, name, email, avatar }) {
  const cfg = PROVIDERS[provider];
  if (!cfg) throw new Error("Unsupported OAuth provider.");
  if (!providerId) throw new Error("Missing provider user ID.");

  const normalizedEmail = (email || `${provider}-${providerId}@${provider}.vidsplit.local`)
    .trim()
    .toLowerCase();

  await connectDB();

  let user = await User.findOne({ [cfg.providerField]: providerId }).select("+tokenVersion");
  if (!user) {
    user = await User.findOne({ email: normalizedEmail }).select("+tokenVersion");
  }

  if (user) {
    user[cfg.providerField] = providerId;
    if (!user.authProvider) {
      user.authProvider = provider;
    }
    if (!user.name && name) {
      user.name = name;
    }
    if (!user.avatar && avatar) {
      user.avatar = avatar;
    }
    await user.save();
  } else {
    user = await User.create({
      name: name || `${cfg.label} User`,
      email: normalizedEmail,
      authProvider: provider,
      [cfg.providerField]: providerId,
      avatar: avatar || "",
      settings: {
        defaultClipDuration: 30,
      },
    });
  }

  const token = signToken(user);
  return { user, token };
}
