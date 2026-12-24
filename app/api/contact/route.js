import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { connectDB } from "../../../lib/db";
import { hasHeaderControlChars, validateContact } from "../../../lib/validators";
import ContactMessage from "../../../models/ContactMessage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;

const PLACEHOLDER_VALUES = new Set(["YOUR_GMAIL_APP_PASSWORD", "YOUR_GMAIL_ADDRESS"]);
const EMAIL_FORMAT_REGEX = /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/;

const globalRateStore = globalThis;
if (!globalRateStore.__vidsplitContactRateLimit) {
  globalRateStore.__vidsplitContactRateLimit = new Map();
}

function getClientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(clientKey) {
  const store = globalRateStore.__vidsplitContactRateLimit;
  const now = Date.now();

  if (store.size > 500) {
    for (const [key, timestamps] of store.entries()) {
      const active = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
      if (active.length === 0) store.delete(key);
      else store.set(key, active);
    }
  }

  const recent = (store.get(clientKey) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((RATE_LIMIT_WINDOW_MS - (now - recent[0])) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  store.set(clientKey, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isConfiguredValue(value) {
  const trimmed = String(value || "").trim();
  return Boolean(trimmed) && !PLACEHOLDER_VALUES.has(trimmed);
}

function getGmailConfig() {
  const user = (process.env.GMAIL_USER || "").trim();
  const appPassword = (process.env.GMAIL_APP_PASSWORD || "").trim();
  const recipientEmail = (process.env.CONTACT_EMAIL || "").trim();

  const missing = [];
  if (!isConfiguredValue(user) || !EMAIL_FORMAT_REGEX.test(user)) {
    missing.push("GMAIL_USER");
  }
  if (!isConfiguredValue(appPassword)) {
    missing.push("GMAIL_APP_PASSWORD");
  }
  if (!isConfiguredValue(recipientEmail) || !EMAIL_FORMAT_REGEX.test(recipientEmail)) {
    missing.push("CONTACT_EMAIL");
  }

  return {
    configured: missing.length === 0,
    missing,
    user,
    appPassword,
    recipientEmail,
  };
}

export async function POST(request) {
  const clientIp = getClientIp(request);
  const limit = checkRateLimit(clientIp);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: `Too many contact requests. Please wait ${limit.retryAfterSeconds} seconds before trying again.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (typeof body?.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json(
      { success: false, message: "Invalid contact submission." },
      { status: 400 }
    );
  }

  const { error, value } = validateContact(body);
  if (error) {
    return NextResponse.json({ success: false, message: error }, { status: 400 });
  }

  const gmail = getGmailConfig();
  if (!gmail.configured) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Gmail SMTP is not configured yet. Set valid GMAIL_USER, GMAIL_APP_PASSWORD, and CONTACT_EMAIL in .env.local.",
      },
      { status: 503 }
    );
  }

  const safeSubject = value.subject.replace(/[\r\n\0]+/g, " ").trim();
  if (
    hasHeaderControlChars(value.name) ||
    hasHeaderControlChars(value.email) ||
    hasHeaderControlChars(safeSubject)
  ) {
    return NextResponse.json(
      { success: false, message: "Invalid header characters in submission." },
      { status: 400 }
    );
  }

  const emailSubject = `VidSplit Contact Form - ${safeSubject}`;
  const escapedName = escapeHtml(value.name);
  const escapedEmail = escapeHtml(value.email);
  const escapedSubject = escapeHtml(safeSubject);
  const escapedMessage = escapeHtml(value.message).replace(/\r?\n/g, "<br />");
  const escapedPhone = value.phone ? escapeHtml(value.phone) : "";

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="margin: 0 0 16px; color: #0f172a; font-size: 20px;">New VidSplit Contact Message</h2>
      <p style="margin: 6px 0;"><strong>Name:</strong> ${escapedName}</p>
      <p style="margin: 6px 0;"><strong>Email:</strong> ${escapedEmail}</p>
      ${escapedPhone ? `<p style="margin: 6px 0;"><strong>Phone:</strong> ${escapedPhone}</p>` : ""}
      <p style="margin: 6px 0;"><strong>Subject:</strong> ${escapedSubject}</p>
      <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
      <p style="margin: 0 0 8px;"><strong>Message:</strong></p>
      <div style="padding: 14px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; color: #1e293b;">${escapedMessage}</div>
    </div>
  `.trim();

  const text = [
    `Name: ${value.name}`,
    `Email: ${value.email}`,
    ...(value.phone ? [`Phone: ${value.phone}`] : []),
    `Subject: ${safeSubject}`,
    "",
    "Message:",
    value.message,
  ].join("\n");

  try {
    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: gmail.user,
        pass: gmail.appPassword,
      },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });

    const info = await transporter.sendMail({
      from: {
        name: "VidSplit Contact",
        address: gmail.user,
      },
      to: gmail.recipientEmail,
      replyTo: value.email,
      subject: emailSubject,
      text,
      html,
    });

    const acceptedList = Array.isArray(info?.accepted) ? info.accepted : [];
    if (!info?.messageId || acceptedList.length === 0) {
      console.error("[VidSplit Contact] Gmail SMTP rejected recipient:", info?.response || "");
      return NextResponse.json(
        {
          success: false,
          message: "Gmail SMTP did not accept the message for delivery.",
        },
        { status: 502 }
      );
    }

    let contactId = null;
    try {
      await connectDB();
      const saved = await ContactMessage.create(value);
      contactId = saved?._id || null;
    } catch (dbErr) {
      console.error("[VidSplit Contact] DB save warning:", dbErr?.message || dbErr);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Your message has been sent to VidSplit support.",
        messageId: info.messageId,
        contactId,
      },
      { status: 201 }
    );
  } catch (err) {
    const errCode = err?.code || "";
    const errMsg = String(err?.message || "SMTP delivery failed.");
    console.error("[VidSplit Contact] Gmail SMTP error:", errCode, errMsg);

    const isAuthError = err?.responseCode === 535 || errCode === "EAUTH";
    const status = isAuthError
      ? 502
      : errCode === "ETIMEDOUT" || errCode === "ECONNECTION"
        ? 504
        : 502;

    return NextResponse.json(
      {
        success: false,
        message: isAuthError
          ? "Could not authenticate with Gmail SMTP. Check GMAIL_USER and GMAIL_APP_PASSWORD in .env.local."
          : "Could not deliver your message via Gmail SMTP right now. Please try again later.",
      },
      { status }
    );
  }
}
