import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { clearAuthCookie, handleAuthError } from "../../../../lib/auth";
import { connectDB } from "../../../../lib/db";
import { checkRateLimit, getClientIp } from "../../../../lib/rateLimit";
import { validateResetPassword } from "../../../../lib/validators";
import User from "../../../../models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_REQUESTS = 10;

const INVALID_TOKEN_MESSAGE =
  "This password reset link is invalid or has expired. Please request a new one.";

const SUCCESS_MESSAGE =
  "Your password has been changed successfully. You can now log in using your new password.";

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function jsonNoStore(payload, status = 200, extraHeaders = {}) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function POST(request) {
  const clientIp = getClientIp(request);
  const ipLimit = checkRateLimit({
    namespace: "reset-password:ip",
    key: clientIp,
    windowMs: RATE_LIMIT_WINDOW_MS,
    maxRequests: IP_MAX_REQUESTS,
  });

  if (!ipLimit.allowed) {
    return jsonNoStore(
      {
        success: false,
        message: `Too many password reset attempts. Please try again in ${Math.ceil(ipLimit.retryAfterSeconds / 60)} minute(s).`,
      },
      429,
      { "Retry-After": String(ipLimit.retryAfterSeconds) }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ success: false, message: "Invalid JSON request body." }, 400);
  }

  const { error, value } = validateResetPassword(body);
  if (error) {
    return jsonNoStore({ success: false, message: error }, 400);
  }

  try {
    const tokenHash = sha256(value.token);
    await connectDB();

    const matchingUser = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    }).select("+resetPasswordToken +resetPasswordExpires");

    if (!matchingUser) {
      return jsonNoStore({ success: false, message: INVALID_TOKEN_MESSAGE }, 400);
    }

    // Use the exact same bcrypt hashing method and cost factor (12) as registration.
    const passwordHash = await bcrypt.hash(value.password, 12);

    // Atomic conditional update prevents token reuse and race conditions,
    // clears reset fields, and increments tokenVersion to invalidate existing JWTs.
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: matchingUser._id,
        resetPasswordToken: tokenHash,
        resetPasswordExpires: { $gt: new Date() },
      },
      {
        $set: { passwordHash },
        $unset: {
          resetPasswordToken: 1,
          resetPasswordExpires: 1,
        },
        $inc: { tokenVersion: 1 },
      },
      { new: true }
    );

    if (!updatedUser) {
      return jsonNoStore({ success: false, message: INVALID_TOKEN_MESSAGE }, 400);
    }

    const response = jsonNoStore({
      success: true,
      message: SUCCESS_MESSAGE,
    });
    clearAuthCookie(response, request);
    return response;
  } catch (err) {
    return handleAuthError(err, "Could not reset password. Please try again.");
  }
}
