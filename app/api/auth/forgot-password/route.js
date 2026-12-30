import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { handleAuthError } from "../../../../lib/auth";
import { connectDB } from "../../../../lib/db";
import {
  getGmailConfig,
  getResetAppBaseUrl,
  sanitizeSmtpErrorMessage,
  sendPasswordResetEmail,
} from "../../../../lib/mail";
import { checkRateLimit, getClientIp } from "../../../../lib/rateLimit";
import { validateForgotPassword } from "../../../../lib/validators";
import User from "../../../../models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GENERIC_SUCCESS_MESSAGE =
  "If an account exists with this email address, you will receive a password reset link shortly.";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_REQUESTS = 5;
const EMAIL_MAX_REQUESTS = 3;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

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
    namespace: "forgot-password:ip",
    key: clientIp,
    windowMs: RATE_LIMIT_WINDOW_MS,
    maxRequests: IP_MAX_REQUESTS,
  });

  if (!ipLimit.allowed) {
    return jsonNoStore(
      {
        success: false,
        message: `Too many password reset requests. Please try again in ${Math.ceil(ipLimit.retryAfterSeconds / 60)} minute(s).`,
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

  const { error, value } = validateForgotPassword(body);
  if (error) {
    return jsonNoStore({ success: false, message: error }, 400);
  }

  const emailLimit = checkRateLimit({
    namespace: "forgot-password:email",
    key: sha256(value.email),
    windowMs: RATE_LIMIT_WINDOW_MS,
    maxRequests: EMAIL_MAX_REQUESTS,
  });

  if (!emailLimit.allowed) {
    return jsonNoStore(
      {
        success: false,
        message: `Too many password reset requests for this email. Please try again in ${Math.ceil(emailLimit.retryAfterSeconds / 60)} minute(s).`,
      },
      429,
      { "Retry-After": String(emailLimit.retryAfterSeconds) }
    );
  }

  // Check SMTP configuration before querying users so failures never leak account existence.
  const gmail = getGmailConfig({ requireContactRecipient: false });
  if (!gmail.configured) {
    return jsonNoStore(
      {
        success: false,
        message: "Password reset email service is temporarily unavailable. Please try again later.",
      },
      503
    );
  }

  try {
    await connectDB();
    const user = await User.findOne({ email: value.email });

    if (!user) {
      // Perform a dummy hash so unknown-account requests do not short-circuit trivially.
      sha256(crypto.randomBytes(32).toString("hex"));
      return jsonNoStore({
        success: true,
        message: GENERIC_SUCCESS_MESSAGE,
      });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await User.findOneAndUpdate(
      { _id: user._id },
      {
        $set: {
          resetPasswordToken: tokenHash,
          resetPasswordExpires: expiresAt,
        },
      },
      { new: true }
    );

    const baseUrl = getResetAppBaseUrl();
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    try {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
      });
    } catch (mailErr) {
      // Clear unused token so failed email deliveries do not leave active reset tokens behind.
      try {
        await User.findOneAndUpdate(
          { _id: user._id, resetPasswordToken: tokenHash },
          {
            $unset: {
              resetPasswordToken: 1,
              resetPasswordExpires: 1,
            },
          }
        );
      } catch (cleanupErr) {
        console.error(
          "[VidSplit Auth] Failed to clear unused reset token:",
          cleanupErr?.name || "Error"
        );
      }

      console.error(
        "[VidSplit Auth] Password reset email delivery failed:",
        mailErr?.code || "",
        mailErr?.responseCode || "",
        sanitizeSmtpErrorMessage(mailErr)
      );
    }

    // Always return the same generic response to prevent account enumeration.
    return jsonNoStore({
      success: true,
      message: GENERIC_SUCCESS_MESSAGE,
    });
  } catch (err) {
    return handleAuthError(err, "Could not process password reset request.");
  }
}
