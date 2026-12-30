import jwt from "jsonwebtoken";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { connectDB } from "./db";
import User from "../models/User";

const COOKIE_NAME = "vidsplit_token";

export function signToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing. Add it to .env.local.");
  }

  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      tv: user.tokenVersion || 0,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function shouldUseSecureCookie(request) {
  if (request) {
    const forwardedProto = request.headers.get("x-forwarded-proto");
    if (forwardedProto) return forwardedProto.split(",")[0].trim() === "https";
    try {
      return new URL(request.url).protocol === "https:";
    } catch {
      // Fall back to configured app URL when request URL cannot be parsed.
    }
  }

  return (process.env.NEXT_PUBLIC_APP_URL || "").startsWith("https://");
}

export function setAuthCookie(response, token, request) {
  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(request),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearAuthCookie(response, request) {
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(request),
    path: "/",
    maxAge: 0,
  });
}

function extractBearerToken() {
  try {
    const authHeader = headers().get("authorization") || "";
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    return match ? match[1].trim() : "";
  } catch {
    return "";
  }
}

export async function getCurrentUser() {
  const token = extractBearerToken() || cookies().get(COOKIE_NAME)?.value;
  if (!token || !process.env.JWT_SECRET) return null;

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    await connectDB();
    const user = await User.findById(payload.sub).select("-passwordHash +tokenVersion");
    if (!user) return null;
    if ((Number(payload.tv) || 0) !== (Number(user.tokenVersion) || 0)) {
      return null;
    }
    return user;
  } catch {
    return null;
  }
}

export function handleAuthError(err, fallbackMessage) {
  if (err?.code === 11000) {
    return NextResponse.json({ message: "Email is already registered" }, { status: 409 });
  }

  if (err?.name === "ValidationError" || err?.name === "CastError") {
    return NextResponse.json({ message: err.message || "Invalid input" }, { status: 400 });
  }

  const msg = err?.message || "";
  const isDbConnectionError =
    err?.name === "MongooseServerSelectionError" ||
    msg.includes("MONGODB_URI") ||
    msg.includes("querySrv") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ETIMEDOUT");

  if (isDbConnectionError) {
    return NextResponse.json(
      {
        message: "Database connection failed. Check MONGODB_URI in .env.local and ensure MongoDB is reachable.",
        detail: msg,
      },
      { status: 503 }
    );
  }

  return NextResponse.json({ message: fallbackMessage, detail: msg }, { status: 500 });
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    return {
      error: NextResponse.json({ message: "Authentication required" }, { status: 401 }),
      user: null,
    };
  }
  return { error: null, user };
}
